#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import * as net from 'net';
import { readFileSync, readdirSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname, resolve, sep } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const TEMPLATES_DIR = join(__dirname, 'templates');
const EXPORT_DIR = join(__dirname, 'exports');
const LOG_DIR = join(__dirname, 'logs');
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
// 幂等性/无害提示：命令重复下发时设备会报 already exist，不应视为失败
const ERR_RECOVERABLE = /(?:already exist|Please choose YES or NO)/i;
// 注意：读取超时不再归入可恢复错误。超时意味着设备状态未知，
// 由 runCommands 的重试机制与 safeExec 的 recoverPrompt 处理，不在此降级为警告。
const YN_RE = /[\[\(][yYnN]\/[yYnN][\]\)]/i;
// 统一的命令输出判定，返回 'fatal' | 'recoverable' | null。
// 合并原先 classifyError 与 hasRealError 两套并行标准，避免同一输出被判定不一致。
const ERR_PSEUDO = /please\s+choose\s+['"]?yes['"]?\s+or\s+['"]?no['"]?/i;
function classifyCommandOutput(out) {
  if (!out) return null;
  let fatal = false;
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    // 幂等性提示优先级高于致命判定：如 "Error: The VLAN already exists." 应视为可恢复
    if (ERR_RECOVERABLE.test(line) || ERR_PSEUDO.test(line)) continue;
    if (ERR_FATAL.test(line) || /Error:/i.test(line)) fatal = true;
  }
  if (fatal) return 'fatal';
  if (ERR_RECOVERABLE.test(out)) return 'recoverable';
  return null;
}
// 生成 DHCP Option 43 中 sub-option 1（AC 的 IP 地址）的 hex 值。
// 注意：sub-option 的类型(01)与长度(04)由 CLI 的 `sub-option 1` 关键字表达，
// hex 串中**不应**再包含这两个字节。
// 真机实测（AC6005 V200R007C10SPC300）：
//   正确：dhcp server option 43 sub-option 1 hex 0a176401
//   错误：dhcp server option 43 hex 01040a176401  -> Error: Parse IP address failed.
function ipToOption43Hex(ipWithMask) {
  const ip = String(ipWithMask ?? '').trim().split(/[\/\s]/)[0];
  if (!IPV4_RE.test(ip)) throw new Error(`IP 地址格式不正确，无法生成 Option 43: ${JSON.stringify(ipWithMask)}`);
  return ip.split('.').map(o => (+o).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

// 将 CIDR（如 10.0.0.1/24）或 "IP 掩码"（如 10.0.0.1 255.255.255.0）统一转换为设备可用的 "IP 掩码" 形式。
// 非法输入一律抛出可读错误，绝不静默返回残缺结果——这会直接导致设备收到非法 CLI 命令。
function cidrToIpMask(cidr) {
  if (typeof cidr !== 'string' || !cidr.trim()) throw new Error('IP 地址不能为空');
  const s = cidr.trim();

  // 形式一：已给出点分掩码
  const parts = s.split(/\s+/);
  if (parts.length === 2) {
    if (!IPV4_RE.test(parts[0])) throw new Error(`IP 地址格式不正确: ${parts[0]}`);
    if (!IPV4_RE.test(parts[1])) throw new Error(`子网掩码格式不正确: ${parts[1]}`);
    return `${parts[0]} ${parts[1]}`;
  }
  if (parts.length > 2) throw new Error(`IP 参数格式不正确（含多余空格）: ${JSON.stringify(cidr)}`);

  // 形式二：CIDR
  const [ip, bitsStr] = s.split('/');
  if (!IPV4_RE.test(ip)) throw new Error(`IP 地址格式不正确: ${ip}`);
  if (bitsStr === undefined) throw new Error(`缺少掩码位，请使用 CIDR 格式，例如 ${ip}/24`);
  if (!/^\d{1,2}$/.test(bitsStr)) throw new Error(`掩码位格式不正确: ${bitsStr}`);
  const bits = Number(bitsStr);
  if (bits > 32) throw new Error(`掩码位必须在 0-32 之间，收到 ${bits}`);
  const maskBin = '1'.repeat(bits) + '0'.repeat(32 - bits);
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
      let settled = false;
      // 连接成功后必须清理定时器，否则每次扫描都会留下悬挂定时器
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.sock.destroy();
        rej(new Error(`连接超时: ${this.port}`));
      }, SCAN_TIMEOUT);
      const onError = e => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        rej(e);
      };
      this.sock.once('error', onError);
      this.sock.connect(this.port, '127.0.0.1', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.sock.removeListener('error', onError);
        res();
      });
    });
  }
  // 发送前清空残留缓冲：避免上一条命令遗留的提示符被 read() 的快速路径误判为本条命令的响应。
  //
  // 行结束符使用单个 CR。真机实测（AC6005 V200R007C10SPC300）：eNSP 的 Telnet 服务会把
  // "\r\n" 解释为两次输入，每条命令后多出一个空回车——
  //   普通命令：只是多显示一个提示符，无害；
  //   [Y/N] 确认提示处：空回车被当作无效输入，设备报
  //   "Error: Please choose 'YES' or 'NO' first before pressing 'Enter'."。
  // 对比实测（统计同一条命令输出中提示符出现次数）："\r\n" 2 次，"\r" 1 次，"\n" 1 次。
  async write(data) {
    this.buf = '';
    return new Promise(res => this.sock.write(data + '\r', res));
  }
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
          return { content: [{ type: 'text', text: `[警告] 操作异常: ${msg}，已自动恢复连接。当前提示符: ${sessionInfo[port]?.prompt || '?'}` }], isError: true };
        }
      } catch (recoverErr) { /* 恢复失败，只能断开 */ }
      delete sessions[port]; delete sessionInfo[port]; t.close();
      return { content: [{ type: 'text', text: `设备 ${port} 连接异常且无法自动恢复: ${msg}，请重新连接。` }], isError: true };
    }
  });
}
async function login(t, username = USER, password = PASS) {
  await new Promise(r => setTimeout(r, 500));
  let d = '';
  try { d = await t.read(3000); } catch {
    await t.write(''); await new Promise(r => setTimeout(r, 500)); d = await t.read(3000);
  }
  if (/username|login:/i.test(d)) {
    if (!username) throw new Error('设备要求认证，但未提供用户名（请设置环境变量 ENSP_USERNAME 或传入 username 参数）');
    await t.write(username); await new Promise(r => setTimeout(r, 500)); d = await t.read();
    if (/password/i.test(d)) {
      await t.write(password); await new Promise(r => setTimeout(r, 500)); d = await t.read();
    }
  } else if (!t.promptRe.test(d)) {
    await t.write(''); await new Promise(r => setTimeout(r, 500)); d = await t.read();
  }
  // 认证失败检测：避免把设备的错误提示当作"提示符"返回，导致后续操作全部失败却看不出原因
  if (/authentication fail|login failed|invalid password|access denied|too many users|username or password/i.test(d)) {
    const last = d.split('\n').map(l => l.trim()).filter(Boolean).pop() || '用户名或密码错误';
    throw new Error(`认证失败: ${last}`);
  }
  const m = d.match(/[<\[][^<>\[\]]+[>\]]/);
  if (m) return m[0];
  const tail = d.split('\n').map(l => l.trim()).filter(Boolean).pop() || '';
  if (/error|invalid|fail|denied|unrecognized|timeout/i.test(tail)) {
    throw new Error(`登录后未取得有效提示符，设备返回: ${tail.slice(0, 160)}`);
  }
  return tail || 'Unknown';
}

// ───── 公共命令执行 ─────
// 统一入口：发送命令列表，自动进入/退出系统视图，自动应答 [Y/N]
// 用户视图下执行的运维类命令：不应被强制切换到系统视图
const USER_VIEW_CMDS = new Set([
  'display', 'save', 'reset', 'reboot', 'ping', 'tracert', 'dir', 'more',
  'terminal', 'quit', 'return', 'undo', 'startup', 'ftp', 'tftp'
]);
function cmdHead(cmd) { return cmd.trim().toLowerCase().split(/\s+/)[0]; }

async function runCommands(t, cmds, port) {
  const filtered = cmds.filter(c => c.trim().toLowerCase() !== 'system-view');
  if (filtered.length === 0) return { ok: true, output: '', extra: [] };

  // 1. 探测当前提示符，判断是否已在系统视图
  await t.write(''); await new Promise(r => setTimeout(r, 300));
  let prompt = '';
  try { prompt = await t.read(5000); } catch { prompt = sessionInfo[port]?.prompt || ''; }
  const promptMatch = prompt.match(/[<\[][^>\[\]]+[>\]]/g);
  const inSys = promptMatch ? promptMatch[promptMatch.length - 1].startsWith('[') : false;

  // 2. 判断是否需要系统视图：整批均为运维类命令时留在用户视图
  //    （原实现无条件进入 system-view，导致 save / display 等命令的执行视图不正确）
  const needSys = !filtered.every(c => USER_VIEW_CMDS.has(cmdHead(c)));
  if (needSys && !inSys) { await t.write('system-view'); await new Promise(r => setTimeout(r, 300)); await t.read(); }

  const interactive = ['save', 'reset', 'upgrade', 'reboot'];
  const normal = filtered.filter(c => !interactive.includes(cmdHead(c)));
  const special = filtered.filter(c => interactive.includes(cmdHead(c)));

  let output = '';

  // 3. 逐条执行普通命令（可恢复错误仅警告，致命错误立即终止并返回 ok:false）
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
    if (YN_RE.test(cmdOutput)) output += '\n' + await answerConfirm(t);
    // 统一的错误判定（原 classifyError + hasRealError 双标准已合并）
    const errType = classifyCommandOutput(cmdOutput);
    if (errType === 'recoverable') {
      output += '\n[警告] 检测到幂等性提示（如已存在），已跳过并继续执行后续命令';
    } else if (errType === 'fatal') {
      if (needSys && !inSys) { await t.write('return'); await new Promise(r => setTimeout(r, 200)); await t.read(); }
      return { ok: false, output };
    }
  }

  // 4. 执行交互式命令：按提示逐步应答，直到提示符回归
  //    （原实现把 save 的交互序列写死为 ['Y','','Y']，换个 VRP 版本就会失败）
  const extra = [];
  for (const cmd of special) {
    await t.write(cmd);
    let o = '';
    try {
      for (let step = 0; step < 6; step++) {
        let d = '';
        try { d = await t.read(8000); } catch (e) { o += `\n[警告] 交互等待超时: ${e.message}`; break; }
        o += '\n' + d;
        // 设备询问文件名（save 场景），回车使用默认文件名
        if (/enter the file name|\[vrpcfg\.zip\]/i.test(d)) {
          await t.write(''); await new Promise(r => setTimeout(r, 300)); continue;
        }
        if (!YN_RE.test(d)) break;   // 无待确认提示 → 交互结束
        await t.write('Y'); await new Promise(r => setTimeout(r, 300));
      }
      try { o += '\n' + await t.read(3000); } catch {}
    } catch (err) { o += `\n交互异常: ${err.message}`; }
    extra.push(`> ${cmd}${o}`);
  }

  // 5. 退出系统视图，刷新提示符
  if (needSys && !inSys) { await t.write('return'); await new Promise(r => setTimeout(r, 300)); await t.read(); }
  try {
    await t.write(''); await new Promise(r => setTimeout(r, 300));
    const lat = await t.read(3000);
    const m = lat.match(/[<\[][^>\[\]]+[>\]]/);
    if (m) sessionInfo[port].prompt = m[0];
  } catch {}

  return { ok: true, output, extra };
}

// 应答 [Y/N] 提示（含二次确认）
// 应答 [Y/N] 提示（含二次确认）。调用前应已确认输出中存在 Y/N 提示。
async function answerConfirm(t, timeouts = [5000, 5000], answer = 'Y') {
  let result = '';
  for (const to of timeouts) {
    await t.write(answer); await new Promise(r => setTimeout(r, 400));
    let extra = '';
    try { extra = await t.read(to); }
    catch (e) { result += `\n[警告] 确认应答等待超时: ${e.message}`; break; }
    result += '\n' + extra;
    // 设备询问文件名时直接回车，否则会一直等待输入直到超时
    if (/enter the file name|\[vrpcfg\.zip\]/i.test(extra)) {
      await t.write(''); await new Promise(r => setTimeout(r, 300)); continue;
    }
    if (!YN_RE.test(extra)) break;
  }
  return result.trim();
}

// ───── 审计日志 ─────
// 仅记录会产生设备副作用的工具调用，供事后追溯“配置为什么没生效”。
// 写日志失败不得影响主流程。
const AUDIT_TOOLS = new Set([
  'configure_device', 'configure_from_template', 'configure_ac_network', 'configure_ac_wlan',
  'add_ap', 'auto_add_ap', 'batch_configure', 'reset_device', 'send_command'
]);
function appendAuditLog(tool, args, result, elapsedMs) {
  try {
    if (!AUDIT_TOOLS.has(tool)) return;
    mkdirSync(LOG_DIR, { recursive: true });
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const text = (result?.content || []).map(c => c.text || '').join('\n');
    const entry = [
      `[${now.toISOString()}] tool=${tool} port=${args?.port ?? '-'} elapsed=${elapsedMs}ms isError=${!!result?.isError}`,
      `  args: ${JSON.stringify(args ?? {}).slice(0, 2000)}`,
      `  result: ${text.slice(0, 2000).replace(/\n/g, '\n  ')}`,
      ''
    ].join('\n');
    appendFileSync(join(LOG_DIR, `ops-${day}.log`), entry, 'utf-8');
  } catch (e) {
    console.error('[审计日志] 写入失败:', e.message);
  }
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

// AP 状态词表，仅作为表格解析失败时的退化路径。
// 注意状态词难以穷举：真机实测已见 nor(截断的 normal) 与 idle，
// 另有 fault / unauth / ver-mismatch / country-mismatch / type-mismatch 等。
const AP_STATE_RE = /\b(nor(?:mal)?|idle|fault|faulty|ver-mismatch|country-mismatch|type-mismatch|conf(?:ig)?|unauth(?:orized)?|down|up)\b/i;

// 解析 display ap all 的表格，返回记录数组。
//
// 采用「按表头列位置切片」而非全文关键词匹配：
//   - 真机表头为 `ID  MAC  Name  Group  IP  Type  State  STA  Uptime`，State 是第 7 列；
//   - 关键词匹配在 Name / Group 列恰好含状态词时会误判；
//   - 状态词表无法穷举（实测出现 idle）。
// 表头与数据行左对齐，列宽由最宽单元格决定，因此按字符位置切片是可靠的。
function parseApTable(out) {
  if (!out) return null;
  const lines = out.split('\n');
  let headerIdx = -1, header = '';
  for (let i = 0; i < lines.length; i++) {
    if (/\bID\b/.test(lines[i]) && /\bState\b/i.test(lines[i])) { headerIdx = i; header = lines[i]; break; }
  }
  if (headerIdx < 0) return null;

  const cols = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(header)) !== null) cols.push({ name: m[0].toLowerCase(), start: m.index });
  if (!cols.some(c => c.name === 'state')) return null;

  const rows = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t || /^-+$/.test(t)) continue;
    if (/^Total\b/i.test(t)) break;
    if (!/^\d+(\s|$)/.test(t)) continue;      // 数据行以 AP ID 开头
    const rec = {};
    for (let c = 0; c < cols.length; c++) {
      const end = c + 1 < cols.length ? cols[c + 1].start : line.length;
      rec[cols[c].name] = line.slice(cols[c].start, end).trim();
    }
    rows.push(rec);
  }
  return rows;
}

// 解析指定 AP 的状态。waitAp 与 show_ap_status 共用，避免判定标准不一致。
function parseApState(out, id) {
  const rows = parseApTable(out);
  if (rows) {
    const row = rows.find(r => r.id === String(id));
    if (!row) return null;
    const st = (row.state || '').toLowerCase();
    return st || null;
  }
  // 退化路径：表格结构无法识别时，按行首 ID 定位再做关键词匹配
  if (!out) return null;
  for (const line of out.split('\n')) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] !== String(id) || cols.length < 3) continue;
    const m = line.match(AP_STATE_RE);
    return m ? m[1].toLowerCase() : null;
  }
  return null;
}
function isApOnline(state) { return !!state && state.startsWith('nor'); }

async function waitAp(t, id, to = 60) {
  const st = Date.now();
  let out = '';
  while (Date.now() - st < to * 1000) {
    await t.write('display ap all'); await new Promise(r => setTimeout(r, 500));
    out = await t.read(3000);
    if (isApOnline(parseApState(out, id))) return { on: true, out };
    await new Promise(r => setTimeout(r, 3000));
  }
  await t.write('display ap all'); await new Promise(r => setTimeout(r, 500));
  try { out = await t.read(3000); } catch {}
  return { on: false, out };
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
    return `\n[警告] 无法连接交换机 ${switchPort}: ${swRes.content?.[0]?.text || '设备未连接'}`;
  } else if (swRes && swRes.ok === false) {
    return `\n[警告] 交换机${switchPort}端口${interfaceName}配置失败:\n${swRes.output}`;
  }
  return `\n[完成] 交换机${switchPort}端口${interfaceName}已配置 (native VLAN ${mgmtVlan})`;
}

// 在 AC 上添加单个 AP 的公共流程，供 add_ap / configure_ac_wlan / auto_add_ap 复用。
// 原实现在三处各自重复了一遍添加逻辑，这里统一收口。
async function addApCore(t, port, { apId, mac, sn, name, group = 'default', waitOnline = false, timeout = 60 }) {
  const label = `AP ${apId}${mac ? ` (${mac})` : sn ? ` (sn:${sn})` : ''}`;

  // 第一步：尝试创建。
  // 真机实测（AC6005 V200R007C10）：
  //   - 创建成功会**自动进入** [AC-wlan-ap-<id>] 视图；
  //   - AP 已存在时报 "AP already exists"（幂等性，属可恢复），且**不会进入**该视图。
  // 原实现把创建与配置拼在同一个命令列表里，第二种情况下后续命令会落在 wlan 视图下，
  // 报 "Unrecognized command"（致命）而中断。
  const createCmd = `ap-id ${apId}` + (mac ? ` ap-mac ${mac}` : ` ap-sn ${sn}`);
  const createRes = await runCommands(t, ['wlan', createCmd], port);
  if (!createRes.ok) {
    return { ok: false, status: `${label} 创建失败`, output: createRes.output, apRes: null };
  }

  // 第二步：进入该 AP 视图并应用配置。
  // 必须重新走 `wlan` → `ap-id <id>` 完整路径：
  // runCommands 结束时会发送 return 把会话退回用户视图，
  // 视图状态无法跨调用保持，因此不能依赖第一步是否已进入过 AP 视图。
  const cfgCmds = [
    'wlan',
    `ap-id ${apId}`,
    ...(name ? [`ap-name ${name}`] : []),
    `ap-group ${group}`,
    'quit', 'quit'
  ];
  const cfgRes = await runCommands(t, cfgCmds, port);
  const output = `${createRes.output}\n${cfgRes.output}`;
  if (!cfgRes.ok) {
    return { ok: false, status: `${label} 配置失败`, output, apRes: null };
  }
  if (!waitOnline) {
    return { ok: true, status: `${label} 添加命令已下发`, output, apRes: null };
  }
  const apRes = await waitAp(t, apId, timeout);
  return {
    ok: apRes.on,
    status: apRes.on ? `${label} 已成功上线` : `${label} 已添加，但 ${timeout} 秒内未上线`,
    output,
    apRes
  };
}

// ───── 模板系统 ─────
const tpls = {};
const tplDefaults = {};
const tplLoadErrors = [];

// 从单行内联 YAML 参数行中提取 default 值。
// 引号包裹的值整体取出，避免被非贪婪匹配截断（原实现遇到含逗号的默认值会取到残缺值）。
function parseParamLine(line) {
  const keyMatch = line.match(/^(\w+):\s*\{/);
  if (!keyMatch) return null;
  const m = line.match(/\bdefault:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^,}]+)/);
  if (!m) return { key: keyMatch[1], value: undefined };
  let val = m[1].trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1);
  }
  if (val === 'true') val = true;
  else if (val === 'false') val = false;
  else if (/^-?\d+$/.test(val)) val = parseInt(val, 10);
  return { key: keyMatch[1], value: val };
}

// 逐文件加载模板：单个文件失败不影响其余模板。
// 原实现把所有文件放在同一个 try 内，任一文件抛错会导致其后所有模板都不被加载。
for (const f of readdirSync(TEMPLATES_DIR)) {
  if (!f.endsWith('.md')) continue;
  if (f.startsWith('_')) continue;   // _index.md 等大纲/文档文件，不是模板
  const name = f.replace(/\.md$/, '');
  try {
    const c = readFileSync(join(TEMPLATES_DIR, f), 'utf-8')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n');
    const m = c.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) throw new Error('缺少合法的 frontmatter（文件必须以 --- 开头）');
    const body = m[2].trim().split('\n').filter(l => l.trim());
    if (body.length === 0) throw new Error('模板正文为空');
    tpls[name] = body;

    const defaults = {};
    let inParams = false;
    for (const line of m[1].split('\n')) {
      const trimmed = line.trim();
      if (trimmed === 'parameters:') { inParams = true; continue; }
      if (!inParams) continue;
      // 参数块内的注释行（如 "# AP Auth"）只是分组说明，不应终止解析。
      // 原实现把这类行当作"非参数行"处理，导致其后所有参数的 default 丢失。
      if (/^#/.test(trimmed)) continue;
      const parsed = parseParamLine(trimmed);
      if (parsed) {
        if (parsed.value !== undefined) defaults[parsed.key] = parsed.value;
        continue;
      }
      if (trimmed && !trimmed.startsWith('{') && !trimmed.startsWith('}')) {
        if (!/^(description|enum|type):/.test(trimmed)) inParams = false;
      }
    }
    tplDefaults[name] = defaults;
  } catch (e) {
    tplLoadErrors.push(`${f}: ${e.message}`);
  }
}
if (tplLoadErrors.length) {
  console.error(`[模板加载] ${tplLoadErrors.length} 个文件加载失败：\n  ${tplLoadErrors.join('\n  ')}`);
}
console.error(`[模板加载] 成功加载 ${Object.keys(tpls).length} 个模板`);

// ───── 模板渲染 ─────

const BLOCK_ELSE = /^\{\{else\}\}$/;
const BLOCK_END = /^\{\{\/(?:if|eq)\}\}$/;
const BLOCK_IF = /^\{\{#if\s+(\w+)\}\}$/;
const BLOCK_EQ = /^\{\{#eq\s+(\w+)\s+"([^"]*)"\}\}$/;
const BLOCK_END_ANY = /\{\{\/(?:if|eq)\}\}/;
const VAR_RE = /\{\{(\w+)\}\}/g;
const INLINE_BLOCK = /\{\{#(?:if\s+(\w+)|eq\s+(\w+)\s+"([^"]*)")\}\}/;
const BLOCK_TOKEN_SRC = '\\{\\{#(?:if\\s+\\w+|eq\\s+\\w+\\s+"[^"]*")\\}\\}|\\{\\{\\/(?:if|eq)\\}\\}|\\{\\{else\\}\\}';

// 从 bodyStart 起，在字符串中寻找与起始标签配对的结束标签（跟踪嵌套深度）
function findBlockEnd(s, bodyStart) {
  const re = new RegExp(BLOCK_TOKEN_SRC, 'g');
  re.lastIndex = bodyStart;
  let depth = 1, m;
  while ((m = re.exec(s)) !== null) {
    if (m[0].startsWith('{{#')) depth++;
    else if (m[0].startsWith('{{/')) {
      depth--;
      if (depth === 0) return { bodyEnd: m.index, endPos: m.index + m[0].length };
    }
  }
  return null;
}

// 在块体内查找顶层（非嵌套）的 {{else}}
function findTopLevelElse(body) {
  const re = new RegExp(BLOCK_TOKEN_SRC, 'g');
  let depth = 0, m;
  while ((m = re.exec(body)) !== null) {
    if (m[0].startsWith('{{#')) depth++;
    else if (m[0].startsWith('{{/')) depth--;
    else if (depth === 0) return { index: m.index, length: m[0].length };
  }
  return null;
}

// 递归渲染一行中的行内条件块，支持任意层嵌套，并保持单行拼接语义。
// 这是本文件最关键的修复之一：
//   原实现用贪婪匹配 (.*) 捕获单行 {{#if}} 的内容，只替换 {{word}}，
//   于是内层的 {{#eq}} / {{else}} / {{/eq}} 被原样保留并下发到设备
//   （templates/ac_ap.md 的 channel-power 分支会实际触发）。
// 递归解析后，嵌套块被正确求值，未解析的模板语法不可能出现在结果中。
function renderInline(line, p) {
  const head = line.match(INLINE_BLOCK);
  if (!head) return line;
  const start = head.index;
  const prefix = line.slice(0, start);
  const rest = line.slice(start);
  const tag = head[0];
  const isEq = head[2] !== undefined;
  const key = isEq ? head[2] : head[1];
  const val = head[3];

  const endInfo = findBlockEnd(rest, tag.length);
  if (!endInfo) throw new Error(`模板条件块未闭合: ${line.trim().slice(0, 100)}`);
  const body = rest.slice(tag.length, endInfo.bodyEnd);
  const after = rest.slice(endInfo.endPos);

  const cond = isEq ? (p[key] == val) : !!p[key];
  const elseInfo = findTopLevelElse(body);
  let chosen;
  if (elseInfo) {
    chosen = cond ? body.slice(0, elseInfo.index) : body.slice(elseInfo.index + elseInfo.length);
  } else {
    chosen = cond ? body : '';
  }
  const rendered = chosen ? renderInline(chosen, p) : '';
  return prefix + rendered + renderInline(after, p);
}

function render(cmds, p) {
  const result = [];
  const stack = [];
  const isSkipping = () => stack.some(b => b.skipping);

  for (const rawLine of cmds) {
    if (/^\s*#/.test(rawLine)) continue;
    const s = rawLine.trim();
    if (s === '') continue;

    // ① 独占一行的标签行 → 栈操作
    if (BLOCK_ELSE.test(s)) {
      if (stack.length > 0) stack[stack.length - 1].skipping = !stack[stack.length - 1].skipping;
      continue;
    }
    if (BLOCK_END.test(s)) { stack.pop(); continue; }
    const ifOnly = s.match(BLOCK_IF);
    if (ifOnly) { stack.push({ skipping: !p[ifOnly[1]] }); continue; }
    const eqOnly = s.match(BLOCK_EQ);
    if (eqOnly) { stack.push({ skipping: p[eqOnly[1]] != eqOnly[2] }); continue; }

    if (isSkipping()) continue;

    // ② 块起始标签带尾部内容、且同行未闭合 → 入栈并渲染尾部内容
    //    （templates/ac_management.md:32 采用这种写法）
    const ifHead = rawLine.match(/^\s*\{\{#if\s+(\w+)\}\}([\s\S]*)$/);
    if (ifHead && !BLOCK_END_ANY.test(ifHead[2])) {
      stack.push({ skipping: !p[ifHead[1]] });
      if (p[ifHead[1]] && ifHead[2].trim()) result.push(renderInline(ifHead[2], p));
      continue;
    }
    const eqHead = rawLine.match(/^\s*\{\{#eq\s+(\w+)\s+"([^"]*)"\}\}([\s\S]*)$/);
    if (eqHead && !BLOCK_END_ANY.test(eqHead[3])) {
      const cond = p[eqHead[1]] == eqHead[2];
      stack.push({ skipping: !cond });
      if (cond && eqHead[3].trim()) result.push(renderInline(eqHead[3], p));
      continue;
    }

    // ③ 普通行：可能含行内自闭合块 → 递归渲染
    result.push(renderInline(rawLine, p));
  }

  // 结构自检：条件块标签必须配对，否则说明模板本身写错了，应当立即报错而不是静默输出
  if (stack.length > 0) {
    throw new Error(`模板条件块未闭合（缺少 ${stack.length} 个结束标签）`);
  }

  // 统一做变量替换（严格模式：缺参数即抛错，避免生成残缺的非法 CLI 命令）
  return result
    .map(line => line.replace(VAR_RE, (_, k) => {
      if (p[k] === undefined || p[k] === null) throw new Error(`模板参数缺失: ${k}`);
      return String(p[k]);
    }))
    .filter(l => l.trim() !== '');
}

// 参数校验：与 render 使用同一套解析逻辑，确保"校验通过"必然等价于"渲染不抛错"。
// 原实现对单行 {{#eq}}...{{/eq}} 直接 continue，导致块内参数漏检，
// 进而渲染出残缺命令（如 "port trunk allow-pass vlan "）下发到设备。
function validateTmpl(cmds, p, ex = []) {
  const skip = new Set(ex);
  const miss = [];
  const stack = [];

  const collect = line => {
    for (const v of line.match(VAR_RE) || []) {
      const k = v.slice(2, -2);
      if (skip.has(k)) continue;
      if (p[k] === undefined || p[k] === null) miss.push(k);
    }
  };

  // 只检查被选中的分支，与 render 的取舍逻辑保持一致
  const checkInline = line => {
    const head = line.match(INLINE_BLOCK);
    if (!head) { collect(line); return; }
    const start = head.index;
    collect(line.slice(0, start));
    const rest = line.slice(start);
    const tag = head[0];
    const isEq = head[2] !== undefined;
    const key = isEq ? head[2] : head[1];
    const val = head[3];
    const endInfo = findBlockEnd(rest, tag.length);
    if (!endInfo) { collect(rest); return; }   // 结构不完整时交由 render 报错
    const body = rest.slice(tag.length, endInfo.bodyEnd);
    const after = rest.slice(endInfo.endPos);
    const cond = isEq ? (p[key] == val) : !!p[key];
    const elseInfo = findTopLevelElse(body);
    let chosen;
    if (elseInfo) chosen = cond ? body.slice(0, elseInfo.index) : body.slice(elseInfo.index + elseInfo.length);
    else chosen = cond ? body : '';
    if (chosen) checkInline(chosen);
    checkInline(after);
  };

  for (const rawLine of cmds) {
    if (/^\s*#/.test(rawLine)) continue;
    const s = rawLine.trim();
    if (s === '') continue;

    if (BLOCK_ELSE.test(s)) {
      if (stack.length > 0) stack[stack.length - 1].skipping = !stack[stack.length - 1].skipping;
      continue;
    }
    if (BLOCK_END.test(s)) { stack.pop(); continue; }
    const ifOnly = s.match(BLOCK_IF);
    if (ifOnly) { stack.push({ skipping: !p[ifOnly[1]] }); continue; }
    const eqOnly = s.match(BLOCK_EQ);
    if (eqOnly) { stack.push({ skipping: p[eqOnly[1]] != eqOnly[2] }); continue; }

    if (stack.some(b => b.skipping)) continue;

    const ifHead = rawLine.match(/^\s*\{\{#if\s+(\w+)\}\}([\s\S]*)$/);
    if (ifHead && !BLOCK_END_ANY.test(ifHead[2])) {
      stack.push({ skipping: !p[ifHead[1]] });
      if (p[ifHead[1]] && ifHead[2].trim()) checkInline(ifHead[2]);
      continue;
    }
    const eqHead = rawLine.match(/^\s*\{\{#eq\s+(\w+)\s+"([^"]*)"\}\}([\s\S]*)$/);
    if (eqHead && !BLOCK_END_ANY.test(eqHead[3])) {
      const cond = p[eqHead[1]] == eqHead[2];
      stack.push({ skipping: !cond });
      if (cond && eqHead[3].trim()) checkInline(eqHead[3]);
      continue;
    }
    checkInline(rawLine);
  }
  if (stack.length > 0) {
    throw new Error(`模板条件块未闭合（缺少 ${stack.length} 个结束标签）`);
  }
  if (miss.length) throw new Error(`缺少必填参数: ${[...new Set(miss)].join(', ')}`);
}

async function fromTemplate(port, tpl, params, okMsg) {
  const cmds = tpls[tpl];
  if (!cmds) {
    return { content: [{ type: 'text', text: `模板 ${tpl} 未找到（可用模板清单见 templates/_index.md）` }], isError: true };
  }
  // 自动注入 frontmatter 中的 default 值（用户未显式传递时）
  const merged = { ...(tplDefaults[tpl] || {}), ...params };
  let rc;
  try {
    validateTmpl(cmds, merged);
    rc = render(cmds, merged);
  } catch (e) {
    return { content: [{ type: 'text', text: `参数错误: ${e.message}` }], isError: true };
  }
  // 渲染残留自检：模板语法绝不允许下发到设备
  const leaked = rc.find(l => l.includes('{{') || l.includes('}}'));
  if (leaked) {
    return { content: [{ type: 'text', text: `模板 ${tpl} 渲染异常，检测到未解析的模板语法，已中止下发：\n${leaked}` }], isError: true };
  }
  // 渲染结果为空说明参数组合无法命中任何分支，必须报错而非谎报"完成"
  if (rc.length === 0) {
    return { content: [{ type: 'text', text: `模板 ${tpl} 在当前参数组合下未产生任何配置命令，请检查 config_type 与参数是否匹配` }], isError: true };
  }
  return safeExec(port, async t => {
    const res = await runCommands(t, rc, port);
    // 原实现遗漏了对 res.ok 的检查，导致配置中途失败仍报告"配置完成"（静默部分失败）
    if (!res.ok) {
      return { content: [{ type: 'text', text: `配置中途失败，后续命令未执行：\n${res.output}` }], isError: true };
    }
    const hint = errHint(res.output);
    if (hint) return { content: [{ type: 'text', text: `[错误] ${hint}\n\n${okMsg}\n--- 原始输出 ---\n${res.output}` }], isError: true };
    const warn = warnHint(res.output);
    const prefix = warn ? `[警告] ${warn}\n\n` : '';
    return { content: [{ type: 'text', text: `${prefix}${okMsg}\n\n${res.output}` }] };
  });
}

// ───── 启动 ─────
if (!existsSync(EXPORT_DIR)) mkdirSync(EXPORT_DIR, { recursive: true });

const tools = [
  { name: 'discover_devices', description: '扫描本地 Telnet 端口，发现 eNSP 在线设备（单次上限 200 个端口）', inputSchema: { type: 'object', properties: { port_range: { type: 'string', description: '端口范围，形如 "2000-2100"，跨度不超过 200', default: '2000-2100' } } } },
  { name: 'connect_device', description: '连接到指定端口的设备并保持会话。username/password 未传入时回退到环境变量 ENSP_USERNAME / ENSP_PASSWORD', inputSchema: { type: 'object', properties: { port: { type: 'number', description: 'eNSP 设备映射的本地 Telnet 端口' }, username: { type: 'string', description: '登录用户名，缺省用 ENSP_USERNAME' }, password: { type: 'string', description: '登录密码，缺省用 ENSP_PASSWORD' } }, required: ['port'] } },
  { name: 'send_command', description: '向已连接设备发送一条命令并返回输出', inputSchema: { type: 'object', properties: { port: { type: 'number' }, command: { type: 'string' } }, required: ['port', 'command'] } },
  { name: 'configure_device', description: '批量下发配置命令（自动识别系统视图，支持交互命令如 save）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, commands: { type: 'array', items: { type: 'string' } }, verify: { type: 'string' } }, required: ['port', 'commands'] } },
  { name: 'disconnect_device', description: '断开与指定设备的连接', inputSchema: { type: 'object', properties: { port: { type: 'number' } }, required: ['port'] } },
  { name: 'list_connected_devices', description: '列出当前所有已连接的设备及其提示符', inputSchema: { type: 'object', properties: {} } },
  { name: 'configure_ac_network', description: '一键配置AC基础网络（VLAN、VLANIF IP、DHCP、CAPWAP源接口）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, mgmt_vlan: { type: 'number', default: 100 }, mgmt_ip: { type: 'string', default: '10.23.100.1/24', description: '管理IP（CIDR格式），如 10.23.100.1/24' }, service_vlan: { type: 'number', default: 101 }, service_ip: { type: 'string', default: '10.23.101.1/24', description: '业务IP（CIDR格式），如 10.23.101.1/24' }, uplink_interface: { type: 'string', default: 'GigabitEthernet 0/0/1' } }, required: ['port'] } },
  { name: 'configure_ac_wlan', description: '一键配置 AC 无线业务并可选添加 AP 上线。默认执行 basic 分支（SSID / 安全 / VAP 绑定）；其他分支（load-balance / sticky / band-steer / wids / rate-limit / wmm）请改用 configure_from_template', inputSchema: { type: 'object', properties: { port: { type: 'number' }, config_type: { type: 'string', enum: ['basic', 'load-balance', 'sticky', 'band-steer', 'wids', 'rate-limit', 'wmm'], default: 'basic', description: '配置类型，默认 basic' }, ssid: { type: 'string' }, password: { type: 'string' }, service_vlan: { type: 'number' }, ap_group: { type: 'string', default: 'default' }, auth_mode: { type: 'string', enum: ['no-auth', 'mac-auth', 'sn-auth'], default: 'no-auth' }, ap_id: { type: 'number' }, ap_mac: { type: 'string' }, ap_sn: { type: 'string' }, ap_name: { type: 'string' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'ssid', 'password', 'service_vlan'] } },
  { name: 'add_ap', description: '向AC添加AP（支持MAC/SN认证,可等待上线）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, ap_id: { type: 'number' }, ap_mac: { type: 'string' }, ap_sn: { type: 'string' }, ap_name: { type: 'string' }, ap_group: { type: 'string', default: 'default' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'ap_id'] } },
  { name: 'show_ap_status', description: '查看所有AP的在线状态（执行 display ap all）', inputSchema: { type: 'object', properties: { port: { type: 'number' } }, required: ['port'] } },
  { name: 'configure_from_template', description: '通用模板配置工具。根据模板名称和参数执行配置', inputSchema: { type: 'object', properties: { port: { type: 'number' }, template: { type: 'string' }, params: { type: 'object' } }, required: ['port', 'template', 'params'] } },
  { name: 'auto_add_ap', description: '自动扫描未认证AP并批量添加至AC,支持等待上线', inputSchema: { type: 'object', properties: { port: { type: 'number' }, ap_group: { type: 'string', default: 'default' }, start_ap_id: { type: 'number' }, ap_name_prefix: { type: 'string' }, wait_online: { type: 'boolean', default: false }, timeout: { type: 'number', default: 60 }, ap_mgmt_vlan: { type: 'number', default: 100, description: 'AP管理VLAN ID' }, ap_switch_port: { type: 'number', description: 'AP所连交换机的端口号' }, ap_switch_interface: { type: 'string', description: 'AP所连交换机的接口名,如 Ethernet 0/0/2' } }, required: ['port', 'start_ap_id'] } },
  { name: 'show_config', description: '快捷查看设备配置。预设类型: current（当前配置）、this（当前视图）、ip（IP接口）、vlan（VLAN）、route（路由表）、ospf（OSPF状态）、stp（生成树状态）、vrrp（VRRP状态）、arp（ARP表）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, type: { type: 'string', description: '预设类型，如 current、this、ip、vlan、route、ospf、stp、vrrp、arp', default: 'current' }, command: { type: 'string', description: '自定义 display 命令（指定后 type 失效），如 "display interface brief"' } }, required: ['port'] } },
  { name: 'reset_device', description: '【破坏性操作】清除设备配置（reset saved-configuration）并可选重启。执行前会自动备份当前配置到 exports/，必须显式传入 confirm:true 才会执行', inputSchema: { type: 'object', properties: { port: { type: 'number' }, reboot: { type: 'boolean', description: '是否在清除后重启设备（默认 false）', default: false }, confirm: { type: 'boolean', description: '必须显式传 true 以确认执行该破坏性操作', default: false } }, required: ['port'] } },
  { name: 'export_config', description: '将设备当前配置导出到本地文件（路径必须位于 exports/ 目录内）', inputSchema: { type: 'object', properties: { port: { type: 'number' }, filepath: { type: 'string', description: '保存路径，必须位于 exports/ 目录内，默认 ./exports/config_<port>.txt' } }, required: ['port'] } },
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
async function dispatchTool(name, args) {
  switch (name) {
    case 'discover_devices': {
      const rawRange = String(args.port_range ?? '2000-2100').trim();
      const rangeMatch = rawRange.match(/^(\d+)\s*-\s*(\d+)$/);
      if (!rangeMatch) {
        return { content: [{ type: 'text', text: `参数错误: port_range 格式应为 "起始-结束"，收到 ${JSON.stringify(rawRange)}` }], isError: true };
      }
      const s = Number(rangeMatch[1]), e = Number(rangeMatch[2]);
      if (s < 1 || e > 65535 || s > e) {
        return { content: [{ type: 'text', text: `参数错误: port_range 范围无效（要求 1 <= 起始 <= 结束 <= 65535），收到 ${s}-${e}` }], isError: true };
      }
      const count = e - s + 1;
      if (count > 200) {
        return { content: [{ type: 'text', text: `参数错误: 单次扫描上限 200 个端口，当前请求 ${count} 个，请分段扫描` }], isError: true };
      }
      const ports = Array.from({ length: count }, (_, i) => s + i);
      const found = await mapWithConcurrency(ports, 10, async p => {
        const t = new Telnet(p);
        try {
          await t.connect(); await t.write(''); await new Promise(r => setTimeout(r, 500));
          const out = await t.read(SCAN_TIMEOUT);
          const pm = out.match(/[<\[][^<>\[\]]+[>\]]/);
          // 不再依据主机名首字母猜测设备类型（USG / AC 会被误判为 switch）。
          // 改为只报告可验证的事实：是否取得提示符、是否需要认证。
          return {
            port: p,
            hostname: pm ? pm[0].replace(/[<\[>\]\s]/g, '') : 'Unknown',
            raw_prompt: pm ? pm[0] : '',
            auth_required: !pm && /username|login:/i.test(out),
            note: pm ? undefined : '未取得提示符：设备可能开启了认证，请使用 connect_device 登录后再操作'
          };
        } catch { return null; }
        finally { t.close(); }
      });
      const devs = found.filter(Boolean);
      return { content: [{ type: 'text', text: devs.length ? JSON.stringify(devs, null, 2) : '未发现在线设备（扫描范围内无设备响应）' }] };
    }
    case 'connect_device': {
      const p = args.port;
      if (!Number.isInteger(p) || p < 1 || p > 65535) {
        return { content: [{ type: 'text', text: `参数错误: port 必须是 1-65535 的整数，收到 ${JSON.stringify(args.port)}` }], isError: true };
      }
      return withDeviceLock(p, async () => {
        try {
          if (sessions[p]) return { content: [{ type: 'text', text: `设备 ${p} 已连接，提示符: ${sessionInfo[p].prompt}` }] };
          const t = new Telnet(p); await t.connect();
          // username / password 未提供时回退到环境变量
          // （原实现在 schema 中声明了这两个参数，但处理逻辑从未读取）
          const pr = await login(t, args.username || USER, args.password || PASS);
          sessions[p] = t; sessionInfo[p] = { prompt: pr };
          return { content: [{ type: 'text', text: `成功连接到设备 :${p}，提示符: ${pr}` }] };
        } catch (e) {
          return { content: [{ type: 'text', text: `连接失败: ${e.message}` }], isError: true };
        }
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
    case 'configure_ac_network': {
      // 默认值统一由模板 frontmatter 提供（单一数据源），此处不再硬编码，
      // 避免代码与模板两处默认值漂移（此前 uplink_interface 已出现带空格 / 不带空格两种写法）
      const defaults = tplDefaults['ac_network'] || {};
      const rawMgmtIp = args.mgmt_ip ?? defaults.mgmt_ip;
      const rawServiceIp = args.service_ip ?? defaults.service_ip;
      if (!rawMgmtIp || !rawServiceIp) {
        return { content: [{ type: 'text', text: '参数错误: 必须提供 mgmt_ip 与 service_ip（CIDR 格式，如 10.23.100.1/24）' }], isError: true };
      }
      let params;
      try {
        params = {
          ...(args.mgmt_vlan !== undefined ? { mgmt_vlan: args.mgmt_vlan } : {}),
          ...(args.service_vlan !== undefined ? { service_vlan: args.service_vlan } : {}),
          ...(args.uplink_interface !== undefined ? { uplink_interface: args.uplink_interface } : {}),
          mgmt_ip: cidrToIpMask(rawMgmtIp),
          service_ip: cidrToIpMask(rawServiceIp),
          option43: ipToOption43Hex(rawMgmtIp)
        };
      } catch (e) {
        return { content: [{ type: 'text', text: `参数错误: ${e.message}` }], isError: true };
      }
      return fromTemplate(args.port, 'ac_network', params, 'AC 基础网络配置完成');
    }
    case 'configure_ac_wlan': {
      // 全部参数校验前置到任何副作用之前：
      // 原实现会先修改 AP 所连交换机端口，之后才校验 ap_id，
      // 校验失败时交换机端口已被改动，形成无法回滚的部分副作用。
      const missing = ['ssid', 'password', 'service_vlan']
        .filter(k => args[k] === undefined || args[k] === null || args[k] === '');
      if (missing.length) {
        return { content: [{ type: 'text', text: `参数错误: 缺少必填参数: ${missing.join(', ')}` }], isError: true };
      }
      const wantsAp = !!(args.ap_mac || args.ap_sn);
      if (wantsAp && args.ap_id === undefined) {
        return { content: [{ type: 'text', text: '参数错误: 添加 AP 需要同时提供 ap_id' }], isError: true };
      }
      const cmds = tpls['ac_wlan'];
      if (!cmds) return { content: [{ type: 'text', text: '模板 ac_wlan 未找到' }], isError: true };

      // config_type 必须传入：ac_wlan 模板的全部正文都在 {{#eq config_type "..."}} 分支内，
      // 缺省时渲染结果为空。原实现因此从未真正下发过无线配置，却报告"配置完成"。
      // auth_mode / ap_group 的默认值则由模板 frontmatter 提供，不在代码中重复定义。
      const merged = {
        ...(tplDefaults['ac_wlan'] || {}),
        config_type: args.config_type || 'basic',
        ssid: args.ssid,
        password: args.password,
        service_vlan: args.service_vlan,
        ...(args.auth_mode !== undefined ? { auth_mode: args.auth_mode } : {}),
        ...(args.ap_group !== undefined ? { ap_group: args.ap_group } : {})
      };
      let rc;
      try {
        validateTmpl(cmds, merged);
        rc = render(cmds, merged);
      } catch (e) {
        return { content: [{ type: 'text', text: `参数错误: ${e.message}` }], isError: true };
      }
      const leaked = rc.find(l => l.includes('{{'));
      if (leaked) {
        return { content: [{ type: 'text', text: `模板 ac_wlan 渲染异常，检测到未解析的模板语法，已中止下发：\n${leaked}` }], isError: true };
      }

      // 参数校验全部通过后，才产生副作用（配置 AP 所连交换机端口）
      const apSwitchMsg = wantsAp && args.ap_switch_port && args.ap_switch_interface
        ? await configApSwitchPortMsg(args.ap_switch_port, args.ap_switch_interface, args.ap_mgmt_vlan ?? 100)
        : '';
      const apMac = normalizeMac(args.ap_mac);

      return safeExec(args.port, async t => {
        const res = await runCommands(t, rc, args.port);
        if (!res.ok) {
          return { content: [{ type: 'text', text: `无线业务配置中途失败，后续命令未执行：\n${res.output}` }], isError: true };
        }
        let out = res.output;
        if (wantsAp) {
          out += apSwitchMsg;
          const r = await addApCore(t, args.port, {
            apId: args.ap_id, mac: apMac, sn: args.ap_sn, name: args.ap_name,
            group: args.ap_group || merged.ap_group || 'default',
            waitOnline: !!args.wait_online, timeout: args.timeout || 60
          });
          out += `\n${r.status}\n${r.output}`;
          if (r.apRes) out += `\n--- AP 状态检查 ---\n${r.apRes.out}`;
          if (!r.ok) {
            return { content: [{ type: 'text', text: `AC 无线业务已配置，但 AP 添加或上线未成功。\n${out}` }], isError: true };
          }
        }
        const hint = errHint(out);
        if (hint) return { content: [{ type: 'text', text: `[错误] ${hint}\n\nAC 无线业务配置完成\n--- 原始输出 ---\n${out}` }], isError: true };
        const warn = warnHint(out);
        const prefixWarn = warn ? `[警告] ${warn}\n\n` : '';
        return { content: [{ type: 'text', text: `${prefixWarn}AC 无线业务配置完成。\n\n${out}` }] };
      });
    }
    case 'add_ap': {
      const { ap_id, ap_mac: rawMac, ap_sn, ap_name, ap_group = 'default', wait_online = false, timeout = 60, ap_mgmt_vlan = 100, ap_switch_port, ap_switch_interface } = args;
      const ap_mac = normalizeMac(rawMac);
      // 参数校验前置：原实现在配置完交换机端口之后才校验，失败时端口已被修改
      if (ap_id === undefined || ap_id === null) {
        return { content: [{ type: 'text', text: '参数错误: 必须提供 ap_id' }], isError: true };
      }
      if (!ap_mac && !ap_sn) {
        return { content: [{ type: 'text', text: '参数错误: 必须提供 ap_mac 或 ap_sn' }], isError: true };
      }
      const apSwitchMsg = ap_switch_port && ap_switch_interface
        ? await configApSwitchPortMsg(ap_switch_port, ap_switch_interface, ap_mgmt_vlan)
        : '';
      return safeExec(args.port, async t => {
        const r = await addApCore(t, args.port, {
          apId: ap_id, mac: ap_mac, sn: ap_sn, name: ap_name,
          group: ap_group, waitOnline: wait_online, timeout
        });
        let extraOut = apSwitchMsg;
        if (r.apRes) extraOut += `\n--- AP 状态检查 ---\n${r.apRes.out}`;
        return { content: [{ type: 'text', text: `${r.status}\n--- 添加输出 ---\n${r.output}${extraOut}` }], isError: !r.ok };
      });
    }
    case 'show_ap_status': return safeExec(args.port, async t => {
      await t.write('display ap all'); await new Promise(r => setTimeout(r, 300));
      const out = await t.read();
      const total = (out.match(/Total number of APs:\s*(\d+)/i) || out.match(/Total:\s*(\d+)/i) || [])[1] || '?';
      // 用表格解析统计状态。
      // 原实现用 /normal/gi 统计全文出现次数：表头或 AP 名称含 normal 会被误计，
      // 且设备把状态截断显示为 nor 时在线数恒为 0（真机实测确认设备显示的正是 nor）。
      const rows = parseApTable(out) || [];
      let online = 0, offline = 0;
      for (const row of rows) {
        if (isApOnline(row.state)) online++; else offline++;
      }
      const summary = rows.length > 0 ? `在线 ${online} 个，非在线 ${offline} 个` : `在线 ${online} 个`;
      return { content: [{ type: 'text', text: `--- AP 状态列表 ---\n${out}\n统计: 共 ${total} 个 AP，${summary}` }] };
    });
    case 'configure_from_template': {
      const { port, template, params } = args;
      if (!params || typeof params !== 'object' || !Object.keys(params).length)
        return { content: [{ type: 'text', text: '参数错误: params 必须是非空对象' }], isError: true };
      return fromTemplate(port, template, params, `模板 ${template} 执行完成`);
    }
    case 'auto_add_ap': {
      const { port, ap_group = 'default', start_ap_id, ap_name_prefix, wait_online = false, timeout = 60, ap_mgmt_vlan = 100, ap_switch_port, ap_switch_interface } = args;
      if (start_ap_id === undefined) return { content: [{ type: 'text', text: '参数错误: 缺少 start_ap_id' }], isError: true };
      const apSwitchMsg = ap_switch_port && ap_switch_interface
        ? await configApSwitchPortMsg(ap_switch_port, ap_switch_interface, ap_mgmt_vlan)
        : '';
      return safeExec(port, async t => {
        // 原实现使用 `display unauthorized-ap record`，该命令在 AC6005 V200R007C10 上不存在
        // （实测报 "Wrong parameter found at '^' position"）。
        // 改为从 display ap all 中筛选 State 为 unauth 的 AP。
        await t.write('display ap all'); await new Promise(r => setTimeout(r, 500));
        const out = await t.read();
        const rows = parseApTable(out) || [];
        const unauth = rows.filter(r => /^unauth/i.test(r.state || ''));
        if (unauth.length === 0) {
          return { content: [{ type: 'text', text:
            '未发现未认证的 AP。\n注意：该工具仅在 AP 认证模式为 mac-auth / sn-auth 时有意义；' +
            'no-auth 模式下 AP 会自动上线，无需手工添加。' }] };
        }
        const statuses = [];
        let id = start_ap_id;
        let failed = 0;
        for (const row of unauth) {
          const apId = id++;
          const mac = normalizeMac(row.mac);
          if (!mac) { failed++; statuses.push(`AP ${apId}: 无法解析 MAC（原始值 ${row.mac || '空'}）`); continue; }
          const r = await addApCore(t, port, {
            apId, mac, sn: null,
            name: ap_name_prefix ? `${ap_name_prefix}${apId}` : null,
            group: ap_group, waitOnline: wait_online, timeout
          });
          if (!r.ok) failed++;
          statuses.push(r.status);
        }
        const header = `批量添加 AP 完成。共 ${statuses.length} 个，成功 ${statuses.length - failed} 个，失败 ${failed} 个。`;
        return { content: [{ type: 'text', text: `${header}\n\n${apSwitchMsg}\n${statuses.join('\n')}` }], isError: failed > 0 };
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
      // 破坏性操作：默认不重启，且必须显式确认。
      // 原实现 reboot 默认为 true，且 answerConfirm 无条件应答 Y，缺少任何保护。
      const { reboot = false, confirm } = args;
      if (confirm !== true) {
        return { content: [{ type: 'text', text: '[已阻止] reset_device 会清空设备配置且不可恢复。\n确认执行请传入 confirm: true。\n如需保留当前配置，请先调用 export_config 导出备份。' }], isError: true };
      }
      return safeExec(args.port, async t => {
        // 1. 执行前自动备份，备份失败则中止，避免不可逆的数据丢失
        let backupPath = '';
        try {
          await t.write('display current-configuration'); await new Promise(r => setTimeout(r, 500));
          const cur = await t.read(10000);
          if (!cur || cur.trim().length < 20) throw new Error('读取到的配置内容为空或过短');
          const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          backupPath = join(EXPORT_DIR, `backup_${args.port}_${ts}.txt`);
          writeFileSync(backupPath, cur, 'utf-8');
        } catch (e) {
          return { content: [{ type: 'text', text: `[已中止] 清除配置前的自动备份失败: ${e.message}\n为避免不可逆的数据丢失，本次操作未执行。` }], isError: true };
        }

        // 2. 清除配置
        await t.write('return'); await new Promise(r => setTimeout(r, 200));
        try { await t.read(1000); } catch {}
        await t.write('reset saved-configuration'); await new Promise(r => setTimeout(r, 500));
        let out = '';
        try { out = await t.read(5000); } catch (e) { out = `[警告] ${e.message}`; }
        if (YN_RE.test(out)) out += '\n' + await answerConfirm(t, [5000, 5000]);

        // 3. 可选重启
        let rebootNote = '';
        if (reboot) {
          await t.write('reboot'); await new Promise(r => setTimeout(r, 500));
          let rebOut = '';
          try { rebOut = await t.read(8000); } catch (e) { rebOut = `[警告] ${e.message}`; }
          if (YN_RE.test(rebOut)) rebOut += '\n' + await answerConfirm(t, [8000, 8000]);
          out += '\n' + rebOut;
          delete sessions[args.port]; delete sessionInfo[args.port]; t.close();
          rebootNote = '\n设备已下发重启命令，连接已关闭。请等待设备重启完成后重新调用 connect_device。';
        }
        return { content: [{ type: 'text', text: `设备 ${args.port} 配置已清除${reboot ? '并重启' : ''}。\n配置备份: ${backupPath}${rebootNote}\n\n${out}` }] };
      });
    }
    case 'export_config': {
      // 路径白名单：原实现直接把用户传入的 filepath 交给 writeFileSync，
      // 可通过 ../ 或绝对路径覆盖任意文件。
      const base = resolve(EXPORT_DIR);
      const target = resolve(args.filepath || join(base, `config_${args.port}.txt`));
      if (target !== base && !target.startsWith(base + sep)) {
        return { content: [{ type: 'text', text: `参数错误: 导出路径必须位于 exports/ 目录内。\n目标路径: ${target}\n允许目录: ${base}` }], isError: true };
      }
      return safeExec(args.port, async t => {
        await t.write('display current-configuration'); await new Promise(r => setTimeout(r, 500));
        const out = await t.read(10000);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, out, 'utf-8');
        return { content: [{ type: 'text', text: `配置已保存到: ${target}\n文件大小: ${Buffer.byteLength(out, 'utf-8')} 字节` }] };
      });
    }
    case 'batch_configure': {
      const { ports, template, params } = args;
      if (!ports?.length) return { content: [{ type: 'text', text: '参数错误: ports 不能为空' }], isError: true };
      const results = [];
      let failed = 0;
      for (const port of ports) {
        if (!sessions[port]) { failed++; results.push(`端口 ${port}: 未连接，跳过`); continue; }
        try {
          const res = await fromTemplate(port, template, params, `端口 ${port} 配置完成`);
          const text = res.content?.[0]?.text || '';
          // 原实现无论 isError 与否都记为"成功"
          if (res.isError) { failed++; results.push(`端口 ${port}: 失败\n${text}`); }
          else results.push(`端口 ${port}: 成功\n${text}`);
        } catch (e) { failed++; results.push(`端口 ${port}: 异常 - ${e.message}`); }
      }
      const header = `批量配置完成。共 ${ports.length} 个设备，成功 ${ports.length - failed} 个，失败 ${failed} 个。`;
      return { content: [{ type: 'text', text: `${header}\n\n${results.join('\n\n')}` }], isError: failed > 0 };
    }
    default: throw new Error(`未知工具: ${name}`);
  }
}

// 所有工具调用的统一入口：记录写操作审计日志（日志写入失败不影响主流程）
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const startedAt = Date.now();
  try {
    const result = await dispatchTool(name, args);
    appendAuditLog(name, args, result, Date.now() - startedAt);
    return result;
  } catch (e) {
    appendAuditLog(name, args, { isError: true, content: [{ type: 'text', text: `异常: ${e.message}` }] }, Date.now() - startedAt);
    throw e;
  }
});

const transport = new StdioServerTransport();
server.connect(transport).catch(console.error);
