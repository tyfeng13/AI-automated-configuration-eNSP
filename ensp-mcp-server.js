#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import * as net from 'net';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const TEMPLATES_DIR = join(__dirname, 'templates');
const EXPORT_DIR = join(__dirname, 'exports');
const sessions = {}, sessionInfo = {};
const deviceLocks = new Map();

async function withDeviceLock(port, task) {
  const previous = deviceLocks.get(port) || Promise.resolve();
  let release;
  const current = new Promise(resolve => { release = resolve; });
  deviceLocks.set(port, current);
  await previous;
  try { return await task(); }
  finally {
    release();
    if (deviceLocks.get(port) === current) deviceLocks.delete(port);
  }
}

async function mapWithConcurrency(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
const USER = process.env.ENSP_USERNAME || '', PASS = process.env.ENSP_PASSWORD || '';
const TIMEOUT = 12000, SCAN_TIMEOUT = 3000;

// ───── Error Registry ─────
const ERR_FATAL = /(?:Unrecognized command|Incomplete command|Too many parameters|does not exist|is invalid)/i;
const ERR_RECOVERABLE = /(?:already exist|读取超时|Please choose YES or NO)/i;
const YN_RE = /[\[\(][yYnN]\/[yYnN][\]\)]/i;
function classifyError(out) {
  if (ERR_FATAL.test(out)) return 'fatal';
  if (ERR_RECOVERABLE.test(out)) return 'recoverable';
  return null;
}
function ipToOption43Hex(ipWithMask) {
  const ip = ipWithMask.split('/')[0];
  const hex = ip.split('.').map(o => (+o).toString(16).padStart(2, '0')).join('').toUpperCase();
  return `0104${hex}`;
}

function cidrToIpMask(cidr) {
  const [ip, bits] = cidr.split('/');
  if (!bits) return `${ip} 255.255.255.0`;
  const maskBin = '1'.repeat(+bits) + '0'.repeat(32 - (+bits));
  const mask = [0, 8, 16, 24].map(i => parseInt(maskBin.slice(i, i + 8), 2)).join('.');
  return `${ip} ${mask}`;
}

// ───── Telnet ─────
class Telnet {
  constructor(port) {
    this.port = port;
    this.sock = new net.Socket();
    this.buf = '';
    this._waiting = false;
    this._onData = null;
    this._timer = null;
    // 匹配 : <AC6005>  [AC6005]  或包含 [Y/N] 的行（含 ANSI 转义前缀）
    this.promptRe = /(?:?\[*\d*[A-Za-z]*[<\[][\s\S]*?[>\]])$|[\[\(][yYnN]\/[yYnN][\]\)]/mi;
    this.moreRe = /---- More ----/;
    this.sock.on('data', d => {
      this.buf += d.toString();
      if (this._waiting && this._onData) this._onData();
    });
  }
  async connect() {
    return new Promise((res, rej) => {
      this.sock.connect(this.port, '127.0.0.1', () => res());
      this.sock.once('error', rej);
      setTimeout(() => rej(new Error('连接超时')), SCAN_TIMEOUT);
    });
  }
  async write(data) { return new Promise(res => this.sock.write(data + '\r\n', res)); }
  async read(timeout = TIMEOUT) {
    // 如果缓冲中已有完整提示符，直接返回
    if (!this.moreRe.test(this.buf) && this.promptRe.test(this.buf)) return this._flush();
    this._waiting = true;
    return new Promise((res, rej) => {
      const start = Date.now();
      let resolved = false;
      const done = (val, err) => {
        if (resolved) return;
        resolved = true;
        this._waiting = false;
        this._onData = null;
        if (this._timer) clearTimeout(this._timer);
        this._timer = null;
        err ? rej(val) : res(val);
      };
      const check = () => {
        if (resolved) return;
        if (Date.now() - start > timeout) return done(new Error('读取超时'), true);
        if (this.moreRe.test(this.buf)) {
          // 分页输出：移除 More 行保留已有内容，发送空格继续
          this.buf = this.buf.replace(/^.*---- More ----.*\n?/m, '');
          this.sock.write(' '); return;
        }
        if (this.promptRe.test(this.buf)) return done(this._flush(), false);
      };
      this._onData = check;
      this._timer = setTimeout(() => done(new Error('读取超时'), true), timeout);
      check();
    });
  }
  _flush() { const o = this.buf; this.buf = ''; return o.trim(); }
  close() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    this._waiting = false;
    this._onData = null;
    this.sock.destroy();
  }
}

// ───── 会话管理 ─────
async function recoverPrompt(t, port) {
  // 清除缓冲区，尝试将设备恢复到可响应的提示符状态
  t.buf = '';
  try {
    // 先发空行，触发设备响应
    await t.write('');
    await new Promise(r => setTimeout(r, 400));
    let out = '';
    try { out = await t.read(3000); } catch {}
    // 如果有 Y/N 提示等待应答，发 'n'（安全退出）
    if (YN_RE.test(out)) {
      await t.write('n');
      await new Promise(r => setTimeout(r, 400));
      try { out = await t.read(3000); } catch {}
    }
    // 再次发空命令获取新提示符
    t.buf = '';
    await t.write('');
    await new Promise(r => setTimeout(r, 500));
    out = '';
    try { out = await t.read(5000); } catch {}
    const prompts = [...out.matchAll(/[<\[][\w\-\s]+[>\]]/g)];
    if (prompts.length > 0 && sessionInfo[port]) {
      sessionInfo[port].prompt = prompts[prompts.length - 1][0];
      return true;
    }
    // 如果未获取到有效提示符，尝试退出当前视图
    if (sessionInfo[port]?.prompt?.startsWith('[')) {
      await t.write('return');
      await new Promise(r => setTimeout(r, 300));
      try { await t.read(2000); } catch {}
      t.buf = '';
      await t.write('');
      await new Promise(r => setTimeout(r, 300));
      try {
        out = await t.read(3000);
        const m = out.match(/[<\[].+?[>\]]/);
        if (m && sessionInfo[port]) { sessionInfo[port].prompt = m[0]; return true; }
      } catch {}
    }
    return false;
  } catch { return false; }
}

async function safeExec(port, cb) {
  return withDeviceLock(port, async () => {
    const t = sessions[port];
    if (!t) return { content: [{ type: 'text', text: '设备未连接，请先调用 connect_device' }], isError: true };
    try { return await cb(t); }
    catch (e) {
      const msg = e.message || '';
      try {
        const ok = await recoverPrompt(t, port);
        if (ok) {
          return { content: [{ type: 'text', text: `⚠️ 操作异常: ${msg}，已自动恢复连接。当前提示符: ${sessionInfo[port]?.prompt || '?'}` }], isError: true };
        }
      } catch (recoverErr) { /* 恢复失败，只能断开 */ }
      delete sessions[port]; delete sessionInfo[port]; t.close();
      return { content: [{ type: 'text', text: `设备 ${port} 连接异常且无法自动恢复: ${msg}，请重新连接。` }], isError: true };
    }
  });
}
async function login(t) {
  await new Promise(r => setTimeout(r, 500));
  let d = '';
  try { d = await t.read(3000); } catch {
    await t.write(''); await new Promise(r => setTimeout(r, 500)); d = await t.read(3000);
  }
  if (/username|login/i.test(d)) {
    await t.write(USER); await new Promise(r => setTimeout(r, 500)); d = await t.read();
    if (/password/i.test(d)) {
      await t.write(PASS); await new Promise(r => setTimeout(r, 500)); d = await t.read();
    }
  } else if (!t.promptRe.test(d)) {
    await t.write(''); await new Promise(r => setTimeout(r, 500)); d = await t.read();
  }
  const m = d.match(/[<\[].+?[>\]]/);
  return m ? m[0] : d.split('\n').pop()?.trim() || 'Unknown';
}

// ───── 公共命令执行 ─────
// 统一入口：发送命令列表，自动进入/退出系统视图，自动应答 [Y/N]
async function runCommands(t, cmds, port) {
  // 1. 探测当前提示符
  await t.write(''); await new Promise(r => setTimeout(r, 300));
  let prompt = '';
  try { prompt = await t.read(5000); } catch { prompt = sessionInfo[port]?.prompt || ''; }
  const promptMatch = prompt.match(/[<\[][^>\[\]]+[>\]]/g);
  const inSys = promptMatch ? promptMatch[promptMatch.length - 1].startsWith('[') : false;

  // 2. 进入系统视图（如需要）
  if (!inSys) { await t.write('system-view'); await new Promise(r => setTimeout(r, 300)); await t.read(); }

  // 3. 过滤掉用户命令中的 system-view（防止重复）
  const filtered = cmds.filter(c => c.trim().toLowerCase() !== 'system-view');
  const interactive = ['save', 'reset', 'upgrade'];
  const normal = filtered.filter(c => !interactive.includes(c.toLowerCase().trim().split(' ')[0]));
  const special = filtered.filter(c => interactive.includes(c.toLowerCase().trim().split(' ')[0]));

  let output = '';

  // 4. 逐条执行普通命令（带错误分类：可恢复错误自动跳过，致命错误终止）
  for (let i = 0; i < normal.length; i++) {
    const cmd = normal[i];
    let cmdOutput = '';
    let attempts = 0;
    const MAX_ATTEMPTS = 2;
    while (attempts <= MAX_ATTEMPTS) {
      if (attempts > 0) { await recoverPrompt(t, port); await new Promise(r => setTimeout(r, 300)); }
      await t.write(cmd); await new Promise(r => setTimeout(r, 600));
      try { cmdOutput = await t.read(); break; } catch (e) {
        attempts++; if (attempts > MAX_ATTEMPTS) throw e;
      }
    }
    if (i === 0) output = cmdOutput; else output += '\n' + cmdOutput;
    // 应答 [Y/N]（安全密码警告、国家码变更等）
    if (YN_RE.test(cmdOutput)) {
      const yn = await answerConfirm(t);
      output += '\n' + yn;
    }
    // 错误分类：可恢复错误（如 already exists）→ 仅警告，继续执行
    const errType = classifyError(cmdOutput);
    if (errType === 'recoverable') {
      output += '\n[警告] 检测到非致命错误，已自动跳过，继续执行后续命令';
    } else if (errType === 'fatal' || hasRealError(cmdOutput)) {
      if (!inSys) { await t.write('return'); await new Promise(r => setTimeout(r, 200)); await t.read(); }
      return { ok: false, output };
    }
  }

  // 5. 执行交互式命令（save/reset/upgrade）
  const extra = [];
  for (const cmd of special) {
    await t.write(cmd); await new Promise(r => setTimeout(r, 300));
    let o = '';
    const steps = cmd.toLowerCase().startsWith('save') ? ['Y', '', 'Y'] : ['Y', ''];
    try {
      for (let s = 0; s < steps.length; s++) {
        const d = await t.read(8000); o += d;
        if (t.promptRe.test(d) && !YN_RE.test(d)) break;
        if (s < steps.length) { await t.write(steps[s]); await new Promise(r => setTimeout(r, 200)); }
      }
      try { o += await t.read(3000); } catch {}
    } catch (err) { o += `\n交互异常: ${err.message}`; }
    extra.push(`> ${cmd}\n${o}`);
  }

  // 6. 退出系统视图，刷新提示符
  if (!inSys) { await t.write('return'); await new Promise(r => setTimeout(r, 300)); await t.read(); }
  try {
    await t.write(''); await new Promise(r => setTimeout(r, 300));
    const lat = await t.read(3000);
    const m = lat.match(/[<\[].+?[>\]]/);
    if (m) sessionInfo[port].prompt = m[0];
  } catch {}

  return { ok: true, output, extra };
}

// 应答 [Y/N] 提示（含二次确认）
async function answerConfirm(t, timeouts = [5000, 5000]) {
  let result = '';
  for (const to of timeouts) {
    await t.write('Y'); await new Promise(r => setTimeout(r, 400));
    const extra = await t.read(to);
    result += '\n' + extra;
    if (!YN_RE.test(extra)) break;
  }
  return result.trim();
}

// 真正的命令错误 vs 无害的提示（如 "Please choose YES or NO first"、"already exists"）
function hasRealError(output) {
  const pseudoErrors = /please\s+choose\s+['"]?yes['"]?\s+or\s+['"]?no['"]?/i;
  const lines = output.split('\n');
  for (const line of lines) {
    if (!ERR_RECOVERABLE.test(line) && /Error:/i.test(line) && !pseudoErrors.test(line)) return true;
  }
  return false;
}

// ───── 工具函数 ─────
function normalizeMac(mac) {
  if (!mac) return mac;
  const clean = mac.replace(/[-:]/g, '').toLowerCase();
  if (clean.length !== 12) return mac;
  return `${clean.slice(0,4)}-${clean.slice(4,8)}-${clean.slice(8,12)}`;
}

function errHint(out) {
  const rules = [
    [/Unrecognized command/i, '命令无法识别，请检查格式或设备版本'],
    [/Incomplete command/i, '命令不完整，请检查参数'],
    [/The interface does not exist/i, '接口不存在，请检查接口名称'],
    [/The VLAN does not exist/i, 'VLAN 不存在，请先创建该 VLAN'],
    [/The IP address is invalid/i, 'IP 地址格式不正确'],
  ];
  for (const [re, hint] of rules) if (re.test(out)) return hint;
  return null;
}
function warnHint(out) {
  if (/Warning:/i.test(out)) return '命令执行有警告，可能影响后续配置';
  return null;
}

async function waitAp(t, id, to = 60) {
  const st = Date.now();
  while (Date.now() - st < to * 1000) {
    await t.write('display ap all'); await new Promise(r => setTimeout(r, 500));
    const out = await t.read(3000);
    const m = out.match(new RegExp(`${id}\\s+\\S+\\s+\\S+\\s+\\S+\\s+\\S+\\s+\\S+\\s+(\\S+)`));
    if (m && m[1].toLowerCase().startsWith('nor')) return { on: true, out };
    await new Promise(r => setTimeout(r, 3000));
  }
  await t.write('display ap all'); await new Promise(r => setTimeout(r, 500));
  return { on: false, out: await t.read(3000) };
}

// 配置AP所连交换机端口（设置Native VLAN为管理VLAN）
async function ensureApSwitchPort(switchPort, interfaceName, mgmtVlan) {
  return safeExec(switchPort, async t => {
    const cmds = [
      `interface ${interfaceName}`,
      'port link-type trunk',
      `port trunk allow-pass vlan ${mgmtVlan}`,
      `port trunk pvid vlan ${mgmtVlan}`,
      'quit'
    ];
    return await runCommands(t, cmds, switchPort);
  });
}

// 配置AP所连交换机端口并返回人类可读的消息（不含 safeExec 调用，避免死锁）
async function configApSwitchPortMsg(switchPort, interfaceName, mgmtVlan) {
  if (!switchPort || !interfaceName) return '';
  const swRes = await ensureApSwitchPort(switchPort, interfaceName, mgmtVlan);
  if (swRes && swRes.isError) {
    return `\n⚠️ 无法连接交换机 ${switchPort}: ${swRes.content?.[0]?.text || '设备未连接'}`;
  } else if (swRes && swRes.ok === false) {
    return `\n⚠️ 交换机${switchPort}端口${interfaceName}配置失败:\n${swRes.output}`;
  }
  return `\n✅ 交换机${switchPort}端口${interfaceName}已配置 (native VLAN ${mgmtVlan})`;
}

// ───── 模板系统 ─────
const tpls = {};
// 从 frontmatter parameters 中提取 default 值，供 validateTmpl 自动注入
const tplDefaults = {};
try {
  for (const f of readdirSync(TEMPLATES_DIR).filter(f => f.endsWith('.md'))) {
    const c = readFileSync(join(TEMPLATES_DIR, f), 'utf-8').replace(/\r\n/g, '\n');
    const m = c.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) { console.error(`跳过非模板文件: ${f}`); continue; }
    tpls[f.replace('.md', '')] = m[2].trim().split('\n').filter(l => l.trim());
    // 解析 frontmatter 参数默认值
    const defaults = {};
    let inParams = false;
    for (const line of m[1].split('\n')) {
      const trimmed = line.trim();
      if (trimmed === 'parameters:') { inParams = true; continue; }
      if (inParams) {
        // 新参数行（缩进的 key: 开头），记录参数名并提取 default
        const pMatch = trimmed.match(/^(\w+):\s*\{/);
        if (pMatch) {
          const dMatch = trimmed.match(/\bdefault:\s*(.+?)\s*[,}]/);
          if (dMatch) {
            let val = dMatch[1];
            // 去掉引号
            if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
            // 类型转换
            if (val === 'true') val = true;
            else if (val === 'false') val = false;
            else if (/^\d+$/.test(val)) val = parseInt(val, 10);
            defaults[pMatch[1]] = val;
          }
        } else if (trimmed && !trimmed.startsWith('{') && !trimmed.startsWith('}')) {
          // 非缩进或非参数行 → 退出 parameters 块
          if (!trimmed.startsWith('description:') && !trimmed.startsWith('enum:') && !trimmed.startsWith('type:'))
            inParams = false;
        }
      }
    }
    tplDefaults[f.replace('.md', '')] = defaults;
  }
} catch (e) { console.error('模板加载失败:', e.message); }

function render(cmds, p) {
  const result = [];
  // blockStack: 跟踪嵌套条件块，每个元素 { skipping: boolean }
  // 当栈中任一元素 skipping=true 时，跳过该行输出
  const blockStack = [];
  function isSkipping() { for (const b of blockStack) if (b.skipping) return true; return false; }

  for (let line of cmds) {
    if (/^\s*#/.test(line)) continue;
    line = line.replace(/\{\{confirm\}\}/g, '');

    // {{else}} — 切换当前层的 skipping 状态
    if (/^\{\{else\}\}\s*$/.test(line)) {
      if (blockStack.length > 0) blockStack[blockStack.length - 1].skipping = !blockStack[blockStack.length - 1].skipping;
      continue;
    }
    // {{/if}} 或 {{/eq}} — 弹出当前层
    if (/^\{\{\/(?:if|eq)\}\}\s*$/.test(line)) {
      blockStack.pop();
      continue;
    }
    if (isSkipping()) continue;

    // {{#if key}}...{{/if}} — 单行模式
    const fullIf = line.match(/^\{\{#if\s+(\w+)\}\}(.*)\{\{\/if\}\}$/);
    if (fullIf) {
      if (p[fullIf[1]]) result.push(fullIf[2].replace(/\{\{(\w+)\}\}/g, (_, k) => p[k] ?? ''));
      continue;
    }
    // {{#if key}} rest — 块开始
    const simpleIf = line.match(/^\{\{#if\s+(\w+)\}\}(.*)/);
    if (simpleIf) {
      blockStack.push({ skipping: !p[simpleIf[1]] });
      if (p[simpleIf[1]] && simpleIf[2]) result.push(simpleIf[2].replace(/\{\{(\w+)\}\}/g, (_, k) => p[k] ?? ''));
      continue;
    }
    // {{#eq key "value"}} rest — eq块开始（含单行模式 {{#eq}}...{{/eq}}）
    const eqMatch = line.match(/^\{\{#eq\s+(\w+)\s+"([^"]*)"\}\}(.*)/);
    if (eqMatch) {
      const inline = /\{\{\/(?:if|eq)\}\}\s*$/.test(eqMatch[3]); // 单行模式：同行闭合
      const cond = p[eqMatch[1]] == eqMatch[2];
      if (!inline) blockStack.push({ skipping: !cond });
      if (cond) {
        const content = eqMatch[3].replace(/\{\{\/(?:if|eq)\}\}\s*$/, '');
        if (content) result.push(content.replace(/\{\{(\w+)\}\}/g, (_, k) => p[k] ?? ''));
      }
      continue;
    }
    // 默认：参数替换
    result.push(line.replace(/\{\{(\w+)\}\}/g, (_, k) => {
      if (p[k] === undefined) throw new Error(`缺少参数: ${k}`);
      return p[k];
    }));
  }
  return result.filter(l => l.trim() !== '');
}

function validateTmpl(cmds, p, ex = []) {
  const re = /\{\{(\w+)\}\}/g;
  const skip = ['confirm', ...ex];
  const miss = [];
  const blockStack = [];
  function isSkipping() { for (const b of blockStack) if (b.skipping) return true; return false; }

  for (const line of cmds) {
    // {{else}}
    if (/^\{\{else\}\}\s*$/.test(line)) {
      if (blockStack.length > 0) blockStack[blockStack.length - 1].skipping = !blockStack[blockStack.length - 1].skipping;
      continue;
    }
    // {{/if}} 或 {{/eq}}
    if (/^\{\{\/(?:if|eq)\}\}\s*$/.test(line)) {
      blockStack.pop();
      continue;
    }
    if (isSkipping()) continue;

    // {{#eq key "value"}} — eq块开始（含单行模式 {{#eq}}...{{/eq}}）
    const eqStart = line.match(/^\{\{#eq\s+(\w+)\s+"([^"]*)"\}\}/);
    if (eqStart) {
      if (/\{\{\/(?:if|eq)\}\}\s*$/.test(line)) continue; // 单行模式由 render 处理
      blockStack.push({ skipping: p[eqStart[1]] != eqStart[2] });
      continue;
    }
    // {{#if key}} — 检测条件，单行模式直接跳过
    const ifMatch = line.match(/^\{\{#if\s+(\w+)\}\}(.*)/);
    if (ifMatch) {
      if (/\{\{\/if\}\}$/.test(line)) continue; // 单行模式由 render 处理
      blockStack.push({ skipping: !p[ifMatch[1]] });
      continue;
    }
    // 参数验证
    re.lastIndex = 0; let m;
    while ((m = re.exec(line)) !== null) {
      if (skip.includes(m[1])) continue;
      if (p[m[1]] === undefined || p[m[1]] === null) miss.push(m[1]);
    }
  }
  if (miss.length) throw new Error(`缺少必填参数: ${miss.join(', ')}`);
}

async function fromTemplate(port, tpl, params, okMsg) {
  const cmds = tpls[tpl];
  if (!cmds) return { content: [{ type: 'text', text: `模板 ${tpl} 未找到` }], isError: true };
  // 自动注入 frontmatter 中的 default 值（用户未显式传递时）
  const merged = { ...(tplDefaults[tpl] || {}), ...params };
  try { validateTmpl(cmds, merged); } catch (e) { return { content: [{ type: 'text', text: `参数错误: ${e.message}` }], isError: true }; }
  return safeExec(port, async t => {
    const rc = render(cmds, merged);
    if (rc.length === 0) return { content: [{ type: 'text', text: okMsg }] };
    const res = await runCommands(t, rc, port);
    const hint = errHint(res.output);
    if (hint) return { content: [{ type: 'text', text: `❌ ${hint}\n\n${okMsg}\n--- 原始输出 ---\n${res.output}` }], isError: true };
    const warn = warnHint(res.output);
    const prefix = warn ? `⚠️ ${warn}\n\n` : '';
    return { content: [{ type: 'text', text: `${prefix}${okMsg}\n\n${res.output}` }] };
  });
}

// ───── 启动 ─────
if (!existsSync(EXPORT_DIR)) mkdirSync(EXPORT_DIR, { recursive: true });

const tools = [
  { name: 'discover_devices', description: '扫描本地Telnet端口，发现eNSP在线设备', inputSchema: { type: 'object', properties: { port_range: { type: 'string', default: '2000-2100' } } } },
  { name: 'connect_device', description: '连接到指定端口的设备并保持会话', inputSchema: { type: 'object', properties: { port: { type: 'number' }, username: { type: 'string' }, password: { type: 'string' } }, required: ['port'] } },
  { name: 'send_command', description: '向已连接设备发送一条命令并返回输出', inputSchema: { type: 'object', properties: { port: { type: 'number' }, command: { type: 'string' } }, required: ['port', 'command'] } },
  { name: 'configure_device', description: '批量下发配置命令（自动识别系统视图，支持交互命令如 save）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, commands: { type: 'array', items: { type: 'string' } }, verify: { type: 'string' } }, required: ['port', 'commands'] } },
  { name: 'disconnect_device', description: '断开与指定设备的连接', inputSchema: { type: 'object', properties: { port: { type: 'number' } }, required: ['port'] } },
  { name: 'list_connected_devices', description: '列出当前所有已连接的设备及其提示符', inputSchema: { type: 'object', properties: {} } },
  { name: 'configure_ac_network', description: '一键配置AC基础网络（VLAN、VLANIF IP、DHCP、CAPWAP源接口）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, mgmt_vlan: { type: 'number', default: 100 }, mgmt_ip: { type: 'string', default: '10.23.100.1/24', description: '管理IP（CIDR格式），如 10.23.100.1/24' }, service_vlan: { type: 'number', default: 101 }, service_ip: { type: 'string', default: '10.23.101.1/24', description: '业务IP（CIDR格式），如 10.23.101.1/24' }, uplink_interface: { type: 'string', default: 'GigabitEthernet 0/0/1' } }, required: ['port'] } },
  { name: 'configure_ac_wlan', description: '一键配置AC无线业务（SSID、安全、VAP绑定）并可选添加AP上线', inputSchema: { type: 'object', properties: { port: { type: 'number' }, ssid: { type: 'string' }, password: { type: 'string' }, service_vlan: { type: 'number' }, ap_group: { type: 'string', default: 'default' }, auth_mode: { type: 'string', enum: ['no-auth', 'mac-auth', 'sn-auth'], default: 'no-auth' }, ap_id: { type: 'number' }, ap_mac: { type: 'string' }, ap_sn: { type: 'string' }, ap_name: { type: 'string' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'ssid', 'password', 'service_vlan'] } },
  { name: 'add_ap', description: '向AC添加AP（支持MAC/SN认证,可等待上线）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, ap_id: { type: 'number' }, ap_mac: { type: 'string' }, ap_sn: { type: 'string' }, ap_name: { type: 'string' }, ap_group: { type: 'string', default: 'default' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'ap_id'] } },
  { name: 'show_ap_status', description: '查看所有AP的在线状态（执行 display ap all）', inputSchema: { type: 'object', properties: { port: { type: 'number' } }, required: ['port'] } },
  { name: 'configure_from_template', description: '通用模板配置工具。根据模板名称和参数执行配置', inputSchema: { type: 'object', properties: { port: { type: 'number' }, template: { type: 'string' }, params: { type: 'object' } }, required: ['port', 'template', 'params'] } },
  { name: 'auto_add_ap', description: '自动扫描未认证AP并批量添加至AC,支持等待上线', inputSchema: { type: 'object', properties: { port: { type: 'number' }, ap_group: { type: 'string', default: 'default' }, start_ap_id: { type: 'number' }, ap_name_prefix: { type: 'string' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'start_ap_id'] } },
  { name: 'show_config', description: '快捷查看设备配置。预设类型: current（当前配置）、this（当前视图）、ip（IP接口）、vlan（VLAN）、route（路由表）、ospf（OSPF状态）、stp（生成树状态）、vrrp（VRRP状态）、arp（ARP表）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, type: { type: 'string', description: '预设类型，如 current、this、ip、vlan、route、ospf、stp、vrrp、arp', default: 'current' }, command: { type: 'string', description: '自定义 display 命令（指定后 type 失效），如 "display interface brief"' } }, required: ['port'] } },
  { name: 'reset_device', description: '清除设备配置（reset saved-configuration）并可选重启', inputSchema: { type: 'object', properties: { port: { type: 'number' }, reboot: { type: 'boolean', description: '是否在清除后重启设备', default: true } }, required: ['port'] } },
  { name: 'export_config', description: '将设备当前配置导出到本地文件', inputSchema: { type: 'object', properties: { port: { type: 'number' }, filepath: { type: 'string', description: '保存路径，默认 ./exports/config_<port>.txt' } }, required: ['port'] } },
  { name: 'batch_configure', description: '对多个已连接设备依次执行同一模板配置', inputSchema: { type: 'object', properties: { ports: { type: 'array', items: { type: 'number' }, description: '设备端口号列表' }, template: { type: 'string' }, params: { type: 'object' } }, required: ['ports', 'template', 'params'] } },
];

const PRESET_COMMANDS = {
  current: 'display current-configuration', this: 'display this', ip: 'display ip interface brief',
  vlan: 'display vlan', route: 'display ip routing-table', ospf: 'display ospf brief',
  stp: 'display stp brief', vrrp: 'display vrrp brief', arp: 'display arp'
};

// ───── MCP 服务 ─────
const server = new Server({ name: 'ensp-mcp-server', version: '8.5.0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  switch (name) {
    case 'discover_devices': {
      const [s, e] = (args.port_range || '2000-2100').split('-').map(Number);
      const ports = Array.from({ length: e - s + 1 }, (_, i) => s + i);
      const found = await mapWithConcurrency(ports, 10, async p => {
        const t = new Telnet(p);
        try {
          await t.connect(); await t.write(''); await new Promise(r => setTimeout(r, 500));
          const out = await t.read(SCAN_TIMEOUT); const m = out.match(/[<\[].+?[>\]]/);
          const host = m ? m[0].replace(/[<\[>\] ]/g, '') : 'Unknown';
          return { port: p, hostname: host, raw_prompt: m ? m[0] : '', type: host.toUpperCase().startsWith('R') ? 'router' : 'switch' };
        } catch { return null; }
        finally { t.close(); }
      });
      const devs = found.filter(Boolean);
      return { content: [{ type: 'text', text: JSON.stringify(devs, null, 2) }] };
    }
    case 'connect_device': {
      const p = args.port; return withDeviceLock(p, async () => {
        try {
          if (sessions[p]) return { content: [{ type: 'text', text: `设备 ${p} 已连接，提示符: ${sessionInfo[p].prompt}` }] };
          const t = new Telnet(p); await t.connect();
          const pr = await login(t);
          sessions[p] = t; sessionInfo[p] = { prompt: pr };
          return { content: [{ type: 'text', text: `成功连接到设备 :${p}，提示符: ${pr}` }] };
        } catch (e) { return { content: [{ type: 'text', text: `连接失败: ${e.message}` }], isError: true }; }
      });
    }
    case 'send_command': return safeExec(args.port, async t => {
      await t.write(args.command); await new Promise(r => setTimeout(r, 300));
      let out = await t.read();
      if (YN_RE.test(out)) { await t.write('Y'); await new Promise(r => setTimeout(r, 400)); try { out += '\n' + await t.read(5000); } catch {} }
      const lines = out.split('\n');
      if (lines.length > 0 && lines[0].trim() === args.command.trim()) lines.shift();
      try { await t.write(''); await new Promise(r => setTimeout(r, 300)); const lat = await t.read(3000); const m = lat.match(/[<\[].+?[>\]]/); if (m) sessionInfo[args.port].prompt = m[0]; } catch {}
      return { content: [{ type: 'text', text: lines.join('\n').trim() }] };
    });
    case 'configure_device': return safeExec(args.port, async t => {
      const res = await runCommands(t, args.commands, args.port);
      if (!res.ok) {
        return { content: [{ type: 'text', text: `配置失败，设备返回错误：\n${res.output}` }], isError: true };
      }
      let full = res.extra.length ? res.extra.join('\n') : res.output;
      if (args.verify) {
        await t.write(args.verify); await new Promise(r => setTimeout(r, 300));
        try { full += '\n\n--- 验证 ---\n' + await t.read(); } catch {}
      }
      return { content: [{ type: 'text', text: full || '配置完成' }] };
    });
    case 'disconnect_device': {
      const p = args.port; return withDeviceLock(p, async () => {
        if (sessions[p]) { sessions[p].close(); delete sessions[p]; delete sessionInfo[p]; return { content: [{ type: 'text', text: `已断开设备 ${p}` }] }; }
        return { content: [{ type: 'text', text: `设备 ${p} 未连接` }] };
      });
    }
    case 'list_connected_devices': {
      return withDeviceLock('__list__', async () => {
        const inf = Object.keys(sessions).map(p => `端口 ${p}: ${sessionInfo[p]?.prompt || '?'} (connected)`);
        return { content: [{ type: 'text', text: inf.length ? inf.join('\n') : '没有连接设备' }] };
      });
    }
    case 'configure_ac_network':
      return fromTemplate(args.port, 'ac_network', {
        mgmt_vlan: args.mgmt_vlan ?? 100, mgmt_ip: cidrToIpMask(args.mgmt_ip ?? '10.23.100.1/24'),
        service_vlan: args.service_vlan ?? 101, service_ip: cidrToIpMask(args.service_ip ?? '10.23.101.1/24'),
        uplink_interface: args.uplink_interface ?? 'GigabitEthernet 0/0/1',
        option43: ipToOption43Hex(args.mgmt_ip ?? '10.23.100.1/24')
      }, 'AC 基础网络配置完成');
    case 'configure_ac_wlan': {
      if (!args.ssid || !args.password || !args.service_vlan) {
        const missing = ['ssid', 'password', 'service_vlan'].filter(k => !args[k]);
        return { content: [{ type: 'text', text: `参数错误: 缺少必填参数: ${missing.join(', ')}` }], isError: true };
      }
      const params = { ssid: args.ssid, password: args.password, service_vlan: args.service_vlan, auth_mode: args.auth_mode ?? 'no-auth', ap_group: args.ap_group ?? 'default' };
      const cmds = tpls['ac_wlan'];
      if (!cmds) return { content: [{ type: 'text', text: '模板 ac_wlan 未找到' }], isError: true };
      try { validateTmpl(cmds, params); } catch (e) { return { content: [{ type: 'text', text: `参数错误: ${e.message}` }], isError: true }; }
      const ap_mac = normalizeMac(args.ap_mac);
      const ap_sn = args.ap_sn;
      const ap_id = args.ap_id;
      const ap_switch_msg = (ap_mac || ap_sn) && args.ap_switch_port && args.ap_switch_interface
        ? await configApSwitchPortMsg(args.ap_switch_port, args.ap_switch_interface, args.ap_mgmt_vlan ?? 100)
        : '';
      return safeExec(args.port, async t => {
        const rc = render(cmds, params);
        const res = await runCommands(t, rc, args.port);
        let out = res.output;
        if (ap_mac || ap_sn) {
          if (!ap_id) return { content: [{ type: 'text', text: '添加 AP 需要提供 ap_id 参数' }], isError: true };
          out += ap_switch_msg;
          const addCmd = `ap-id ${ap_id}${ap_mac ? ` ap-mac ${ap_mac}` : ` ap-sn ${ap_sn}`}`;
          const addCmds = ['wlan', addCmd, ...(args.ap_name ? [`ap-name ${args.ap_name}`] : []), `ap-group ${params.ap_group}`, 'quit', 'quit'];
          const addRes = await runCommands(t, addCmds, args.port);
          out += '\n' + addRes.output;
          if (args.wait_online) {
            const apRes = await waitAp(t, ap_id, args.timeout || 60);
            out += `\n--- AP 状态检查 ---\n${apRes.out}`;
            return { content: [{ type: 'text', text: `AC无线业务配置及AP添加完成。\n${out}` }], isError: !apRes.on };
          }
        }
        const hint = errHint(out);
        if (hint) return { content: [{ type: 'text', text: `❌ ${hint}\n\nAC无线业务配置完成\n--- 原始输出 ---\n${out}` }], isError: true };
        const warn = warnHint(out);
        const prefixWarn = warn ? `⚠️ ${warn}\n\n` : '';
        return { content: [{ type: 'text', text: `${prefixWarn}AC无线业务配置完成。\n\n${out}` }] };
      });
    }
    case 'add_ap': {
      const { ap_id, ap_mac: rawMac, ap_sn, ap_name, ap_group = 'default', wait_online = false, timeout = 60, ap_mgmt_vlan = 100, ap_switch_port, ap_switch_interface } = args;
      const ap_mac = normalizeMac(rawMac);
      if (!ap_mac && !ap_sn) return { content: [{ type: 'text', text: '必须提供 ap_mac 或 ap_sn' }], isError: true };
      const apSwitchMsg = ap_switch_port && ap_switch_interface
        ? await configApSwitchPortMsg(ap_switch_port, ap_switch_interface, ap_mgmt_vlan)
        : '';
      return safeExec(args.port, async t => {
        const cmd = `ap-id ${ap_id}` + (ap_mac ? ` ap-mac ${ap_mac}` : ` ap-sn ${ap_sn}`);
        const cmds = ['wlan', cmd, ...(ap_name ? [`ap-name ${ap_name}`] : []), `ap-group ${ap_group}`, 'quit', 'quit'];
        const res = await runCommands(t, cmds, args.port);
        let msg = `AP ${ap_id} 添加成功。`;
        let extraOut = apSwitchMsg;
        let apRes = null;
        if (wait_online) {
          apRes = await waitAp(t, ap_id, timeout);
          msg = apRes.on ? `AP ${ap_id} 已成功上线！` : `AP ${ap_id} 已添加，但在 ${timeout} 秒内未上线。`;
          extraOut += `\n--- AP 状态检查 ---\n${apRes.out}`;
        }
        return { content: [{ type: 'text', text: `${msg}\n--- 添加输出 ---\n${res.output}${extraOut}` }], isError: wait_online ? !apRes.on : false };
      });
    }
    case 'show_ap_status': return safeExec(args.port, async t => {
      await t.write('display ap all'); await new Promise(r => setTimeout(r, 300));
      const out = await t.read();
      const total = (out.match(/Total:\s*(\d+)/) || [])[1] || '?';
      const normal = (out.match(/normal/gi) || []).length;
      return { content: [{ type: 'text', text: `--- AP 状态列表 ---\n${out}\n统计: 共 ${total} 个 AP，${normal} 个在线 (normal)` }] };
    });
    case 'configure_from_template': {
      const { port, template, params } = args;
      if (!params || typeof params !== 'object' || !Object.keys(params).length)
        return { content: [{ type: 'text', text: '参数错误: params 必须是非空对象' }], isError: true };
      return fromTemplate(port, template, params, `模板 ${template} 执行完成`);
    }
    case 'auto_add_ap': {
      const { port, ap_group = 'default', start_ap_id, ap_name_prefix, wait_online = false, timeout = 60, ap_mgmt_vlan = 100, ap_switch_port, ap_switch_interface } = args;
      if (start_ap_id === undefined) return { content: [{ type: 'text', text: '缺少参数 start_ap_id' }], isError: true };
      const apSwitchMsg = ap_switch_port && ap_switch_interface
        ? await configApSwitchPortMsg(ap_switch_port, ap_switch_interface, ap_mgmt_vlan)
        : '';
      return safeExec(port, async t => {
        await t.write('display unauthorized-ap record'); await new Promise(r => setTimeout(r, 500));
        const out = await t.read();
        const macs = [...out.matchAll(/([0-9a-fA-F]{2}[-:]){5}[0-9a-fA-F]{2}|([0-9a-fA-F]{4}-){2}[0-9a-fA-F]{4}/g)].map(m => normalizeMac(m[0]));
        if (macs.length === 0) return { content: [{ type: 'text', text: '未发现未认证的AP。' }] };
        const results = [];
        let id = start_ap_id;
        for (const mac of macs) {
          const apId = id++;
          const apName = ap_name_prefix ? `${ap_name_prefix}${apId}` : null;
          const cmds = ['wlan', `ap-id ${apId} ap-mac ${mac}`, ...(apName ? [`ap-name ${apName}`] : []), `ap-group ${ap_group}`, 'quit', 'quit'];
          const res = await runCommands(t, cmds, port);
          let status = `AP ${apId} (${mac}) 添加成功。`;
          if (wait_online) {
            const apRes = await waitAp(t, apId, timeout);
            status = apRes.on ? `AP ${apId} (${mac}) 已成功上线！` : `AP ${apId} (${mac}) 已添加，但在 ${timeout} 秒内未上线。`;
          }
          results.push({ apId, mac, status });
        }
        return { content: [{ type: 'text', text: `批量添加AP完成。共 ${results.length} 个AP。\n\n${apSwitchMsg}\n${results.map(r => r.status).join('\n')}` }] };
      });
    }
    case 'show_config': {
      const cmd = args.command || PRESET_COMMANDS[args.type] || PRESET_COMMANDS.current;
      return safeExec(args.port, async t => {
        await t.write(cmd); await new Promise(r => setTimeout(r, 300));
        const out = await t.read();
        const lines = out.split('\n');
        if (lines[0]?.trim() === cmd.trim()) lines.shift();
        return { content: [{ type: 'text', text: lines.join('\n').trim() }] };
      });
    }
    case 'reset_device': {
      const { reboot = true } = args;
      return safeExec(args.port, async t => {
        await t.write('return'); await new Promise(r => setTimeout(r, 200));
        try { await t.read(1000); } catch {}
        await t.write('reset saved-configuration'); await new Promise(r => setTimeout(r, 500));
        let out = await t.read(5000);
        if (YN_RE.test(out)) {
          out += '\n' + await answerConfirm(t, [3000]);
        }
        if (reboot) {
          await t.write('reboot'); await new Promise(r => setTimeout(r, 500));
          let rebOut = await t.read(5000);
          if (YN_RE.test(rebOut)) {
            rebOut += '\n' + await answerConfirm(t, [3000]);
          }
          out += '\n' + rebOut;
          delete sessions[args.port]; delete sessionInfo[args.port]; t.close();
        }
        return { content: [{ type: 'text', text: `设备 ${args.port} 配置已清除${reboot ? '并重启' : ''}。\n\n${out}` }] };
      });
    }
    case 'export_config': {
      const fp = args.filepath || join(EXPORT_DIR, `config_${args.port}.txt`);
      return safeExec(args.port, async t => {
        await t.write('display current-configuration'); await new Promise(r => setTimeout(r, 500));
        const out = await t.read(10000);
        writeFileSync(fp, out, 'utf-8');
        return { content: [{ type: 'text', text: `配置已保存到: ${fp}\n文件大小: ${Buffer.byteLength(out, 'utf-8')} 字节` }] };
      });
    }
    case 'batch_configure': {
      const { ports, template, params } = args;
      if (!ports?.length) return { content: [{ type: 'text', text: 'ports 不能为空' }], isError: true };
      const results = [];
      for (const port of ports) {
        if (!sessions[port]) { results.push(`端口 ${port}: 未连接，跳过`); continue; }
        try {
          const res = await fromTemplate(port, template, params, `端口 ${port} 配置完成`);
          results.push(`端口 ${port}: 成功\n${res.content[0].text}`);
        } catch (e) { results.push(`端口 ${port}: 失败 - ${e.message}`); }
      }
      return { content: [{ type: 'text', text: `批量配置完成。\n\n${results.join('\n\n')}` }] };
    }
    default: throw new Error(`未知工具: ${name}`);
  }
});

const transport = new StdioServerTransport();
server.connect(transport).catch(console.error);
