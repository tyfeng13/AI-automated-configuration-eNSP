/**
 * MCP 端到端验证：启动真实服务，通过 stdio JSON-RPC 调用各工具。
 *
 * 选取的用例都无需真实设备即可验证——参数校验、路径白名单、破坏性操作拦截
 * 均发生在建立设备会话之前。
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';

import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const LOG_DIR = `${ROOT}/logs`;

// 清理旧的审计日志，便于验证日志是否真的写入
if (existsSync(LOG_DIR)) rmSync(LOG_DIR, { recursive: true, force: true });

const child = spawn(process.execPath, [`${ROOT}/ensp-mcp-server.js`], {
  cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe']
});

let buf = '', stderrBuf = '';
let nextId = 1;
const pending = new Map();

child.stderr.on('data', d => { stderrBuf += d.toString(); });
child.stdout.on('data', d => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line.startsWith('{')) continue;
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id === undefined || msg.id === null) continue;
    const w = pending.get(String(msg.id));
    if (w) { pending.delete(String(msg.id)); w(msg); }
  }
});

function rpc(method, params) {
  const id = nextId++;
  return new Promise(res => {
    pending.set(String(id), res);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
const delay = ms => new Promise(r => setTimeout(r, ms));

async function callTool(name, args) {
  const resp = await Promise.race([
    rpc('tools/call', { name, arguments: args || {} }),
    new Promise(r => setTimeout(() => r({ error: { message: '客户端超时' } }), 30000))
  ]);
  if (resp.error) return { isError: true, text: `RPC错误: ${resp.error.message}` };
  const res = resp.result || {};
  const text = (res.content || []).map(c => c.text || '').join('\n').trim();
  return { isError: !!res.isError, text };
}

let pass = 0, fail = 0;
const out = [];
function check(name, cond, detail) {
  cond ? pass++ : fail++;
  out.push(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) out.push(`        ${detail}`);
}
function has(text, kw) { return text.includes(kw); }

try {
  await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify', version: '1.0.0' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  await delay(300);

  // ── 1. 工具清单 ──
  out.push('── 一、服务与工具清单 ──');
  const listResp = await rpc('tools/list', {});
  const tools = (listResp.result?.tools) || [];
  check('tools/list 返回 16 个工具', tools.length === 16, `实际 ${tools.length} 个`);
  const expectedTools = ['discover_devices', 'connect_device', 'send_command', 'configure_device',
    'disconnect_device', 'list_connected_devices', 'configure_ac_network', 'configure_ac_wlan',
    'add_ap', 'show_ap_status', 'configure_from_template', 'auto_add_ap', 'show_config',
    'reset_device', 'export_config', 'batch_configure'];
  const names = tools.map(t => t.name);
  const missing = expectedTools.filter(t => !names.includes(t));
  check('工具名称齐全', missing.length === 0, `缺少: ${missing.join(', ')}`);
  const resetTool = tools.find(t => t.name === 'reset_device');
  check('reset_device 声明了 confirm 参数',
    !!resetTool?.inputSchema?.properties?.confirm, 'schema 中无 confirm');
  check('reset_device 的 reboot 默认值为 false',
    resetTool?.inputSchema?.properties?.reboot?.default === false,
    `实际 ${JSON.stringify(resetTool?.inputSchema?.properties?.reboot?.default)}`);

  // ── 2. 参数校验 ──
  out.push('');
  out.push('── 二、参数校验 ──');
  let r = await callTool('discover_devices', { port_range: 'abc' });
  check('discover_devices 拒绝非法格式', r.isError && has(r.text, 'port_range'), r.text.slice(0, 120));
  r = await callTool('discover_devices', { port_range: '2000-2000' });
  check('discover_devices 接受合法单端口范围（无设备时不报参数错）',
    !has(r.text, '参数错误'), r.text.slice(0, 120));
  r = await callTool('discover_devices', { port_range: '1-65535' });
  check('discover_devices 拒绝超限扫描', r.isError && has(r.text, '200'), r.text.slice(0, 120));
  r = await callTool('discover_devices', { port_range: '3000-2000' });
  check('discover_devices 拒绝倒序范围', r.isError && has(r.text, '无效'), r.text.slice(0, 120));
  r = await callTool('connect_device', { port: 'x' });
  check('connect_device 拒绝非数字端口', r.isError && has(r.text, 'port'), r.text.slice(0, 120));
  r = await callTool('connect_device', { port: 99999 });
  check('connect_device 拒绝越界端口', r.isError && has(r.text, '65535'), r.text.slice(0, 120));

  // ── 3. 破坏性操作拦截 ──
  out.push('');
  out.push('── 三、破坏性操作保护 ──');
  r = await callTool('reset_device', { port: 2001 });
  check('reset_device 未确认时被阻止', r.isError && has(r.text, 'confirm'), r.text.slice(0, 160));

  // ── 4. 路径白名单 ──
  out.push('');
  out.push('── 四、路径白名单 ──');
  r = await callTool('export_config', { port: 2001, filepath: '../../evil.txt' });
  check('export_config 拒绝越界路径', r.isError && has(r.text, 'exports'), r.text.slice(0, 160));
  r = await callTool('export_config', { port: 2001, filepath: 'C:/Windows/Temp/evil.txt' });
  check('export_config 拒绝绝对路径', r.isError && has(r.text, 'exports'), r.text.slice(0, 160));

  // ── 5. 模板相关 ──
  out.push('');
  out.push('── 五、模板下发 ──');
  r = await callTool('configure_from_template', { port: 2001, template: 'no_such_template', params: { a: 1 } });
  check('不存在的模板被拒绝', r.isError && has(r.text, '未找到'), r.text.slice(0, 160));
  r = await callTool('configure_from_template', { port: 2001, template: 'eth_trunk', params: { config_type: 'x' } });
  check('模板参数缺失被拒绝', r.isError && has(r.text, '参数错误'), r.text.slice(0, 200));
  r = await callTool('configure_from_template', { port: 2001, template: 'vlan', params: {} });
  check('空 params 被拒绝', r.isError && has(r.text, 'params'), r.text.slice(0, 160));
  r = await callTool('configure_ac_network', { port: 2001, mgmt_ip: 'garbage', service_ip: '10.0.0.1/24' });
  check('configure_ac_network 拒绝非法 IP', r.isError && has(r.text, '参数错误'), r.text.slice(0, 200));
  r = await callTool('configure_ac_network', { port: 2001, mgmt_ip: '10.0.0.1/33', service_ip: '10.0.0.1/24' });
  check('configure_ac_network 拒绝越界掩码位', r.isError && has(r.text, '掩码位'), r.text.slice(0, 200));
  // ac_network 模板此前因首行污染无法加载，此处应能通过参数校验并走到"设备未连接"
  r = await callTool('configure_ac_network', { port: 2001, mgmt_ip: '10.23.100.1/24', service_ip: '10.23.101.1/24' });
  check('ac_network 模板已可加载（走到设备检查而非模板未找到）',
    has(r.text, '设备未连接') && !has(r.text, '未找到'), r.text.slice(0, 200));
  // 模板默认值注入：不传 IP 时应使用 frontmatter 中的 default
  r = await callTool('configure_ac_network', { port: 2001 });
  check('ac_network 使用模板默认值（无需显式传 IP）',
    has(r.text, '设备未连接') && !has(r.text, '参数错误'), r.text.slice(0, 200));
  // ac_wlan 模板全部正文都在 {{#eq config_type "..."}} 分支内，
  // 修复前 configure_ac_wlan 从未传入 config_type，渲染结果恒为空却谎报成功
  r = await callTool('configure_ac_wlan', { port: 2001, ssid: 'test-ssid', password: 'Test@12345', service_vlan: 101 });
  check('ac_wlan 默认 basic 分支渲染成功（走到设备检查）',
    has(r.text, '设备未连接') && !has(r.text, '参数错误') && !has(r.text, '未产生任何配置命令'),
    r.text.slice(0, 250));
  r = await callTool('configure_from_template', { port: 2001, template: 'vlan', params: { config_type: 'create', vlan_ids: '10' } });
  check('vlan 模板渲染成功（走到设备检查）',
    has(r.text, '设备未连接') && !has(r.text, '参数错误'), r.text.slice(0, 200));

  // ── 6. 会话依赖 ──
  out.push('');
  out.push('── 六、会话依赖 ──');
  r = await callTool('show_config', { port: 2001, type: 'vlan' });
  check('未连接设备时给出明确提示', r.isError && has(r.text, '未连接'), r.text.slice(0, 160));
  r = await callTool('list_connected_devices', {});
  check('list_connected_devices 正常返回', has(r.text, '没有连接设备'), r.text.slice(0, 160));

  // ── 7. 审计日志 ──
  out.push('');
  out.push('── 七、审计日志 ──');
  await delay(400);
  const logFiles = existsSync(LOG_DIR) ? readdirSync(LOG_DIR) : [];
  check('logs/ 目录已创建', logFiles.length > 0, `目录内容: ${JSON.stringify(logFiles)}`);
  if (logFiles.length) {
    const { readFileSync } = await import('node:fs');
    const content = readFileSync(`${LOG_DIR}/${logFiles[0]}`, 'utf-8');
    check('日志记录了写操作', has(content, 'configure_from_template'), content.slice(0, 200));
    check('日志记录了 reset_device 拦截', has(content, 'reset_device'), '未找到 reset_device 记录');
  }

  out.push('');
  out.push(`── 服务 stderr ──`);
  out.push(stderrBuf.trim() || '(无输出)');

} catch (e) {
  fail++;
  out.push(`FAIL  测试过程异常: ${e.message}`);
} finally {
  try { child.kill(); } catch {}
}

console.log(out.join('\n'));
console.log(`\n合计: ${pass} 通过, ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
