/**
 * 工具函数单元测试。
 *
 * 用例数据与预期行为均来自 2026-09-16 在 eNSP 真机上的实测：
 *   AC6005  (V200R007C10SPC300, port 2002)
 *   S5700   (V200R001C00,       port 2000)
 *   AR2220  (V200R003C00,       port 2001)
 *   AP2050DN(V200R007C10SPC300, port 2003)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const src = readFileSync(`${ROOT}/ensp-mcp-server.js`, 'utf-8');

function extractFn(name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('未找到函数: ' + name);
  let i = src.indexOf('{', start), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('括号不平衡: ' + name);
}
function extractConst(name) {
  const m = src.match(new RegExp(`^const ${name} = .+;$`, 'm'));
  if (!m) throw new Error('未找到常量: ' + name);
  return m[0];
}

const code = [
  extractConst('IPV4_RE'),
  extractConst('AP_STATE_RE'),
  extractFn('ipToOption43Hex'),
  extractFn('cidrToIpMask'),
  extractFn('parseApTable'),
  extractFn('parseApState'),
  extractFn('isApOnline'),
].join('\n\n');

const F = new Function(code + '\nreturn { ipToOption43Hex, cidrToIpMask, parseApTable, parseApState, isApOnline };')();

// ── 真机输出样本（原样复制，仅去除了首行回显）──
const AP_ALL_SAMPLE = [
  'Info: This operation may take a few seconds. Please wait for a moment.done.',
  'Total AP information:',
  'nor  : normal          [1]',
  'idle : idle            [1]',
  '---------------------------------------------------------------------------------------------------',
  'ID   MAC            Name           Group   IP           Type            State STA Uptime',
  '---------------------------------------------------------------------------------------------------',
  '0    00e0-fcd7-79d0 00e0-fcd7-79d0 default 10.23.100.86 AP2050DN        nor   0   14M:3S',
  '5    00e0-fcd7-0001 test-ap        default -            -               idle  0   -',
  '---------------------------------------------------------------------------------------------------',
  'Total: 2',
  '<AC6005>'
].join('\n');

const AP_ALL_EMPTY = [
  'Info: This operation may take a few seconds. Please wait for a moment.done.',
  '--------------------------------------------------------------------------------',
  'ID   MAC            Name  Group  IP  Type  State  STA  Uptime',
  '--------------------------------------------------------------------------------',
  '--------------------------------------------------------------------------------',
  'Total: 0',
  '<AC6005>'
].join('\n');

let pass = 0, fail = 0;
const out = [];
function norm(v) { return v === undefined ? 'undefined' : JSON.stringify(v); }
function check(name, fn, expected) {
  let actual, err = null;
  try { actual = fn(); } catch (e) { err = e.message; }
  const got = err ? `THROW: ${err}` : norm(actual);
  const want = (expected.startsWith('THROW:') || expected === 'undefined') ? expected : JSON.stringify(JSON.parse(expected));
  const ok = got === want;
  ok ? pass++ : fail++;
  out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) { out.push(`        期望: ${want}`); out.push(`        实际: ${got}`); }
}

out.push('── cidrToIpMask ──');
check('CIDR /24', () => F.cidrToIpMask('10.0.0.1/24'), '"10.0.0.1 255.255.255.0"');
check('CIDR /30', () => F.cidrToIpMask('192.168.1.1/30'), '"192.168.1.1 255.255.255.252"');
check('CIDR /32', () => F.cidrToIpMask('10.0.0.1/32'), '"10.0.0.1 255.255.255.255"');
check('已是 IP 掩码形式', () => F.cidrToIpMask('10.0.0.1 255.255.255.0'), '"10.0.0.1 255.255.255.0"');
check('非法 IP 抛错', () => F.cidrToIpMask('garbage'), 'THROW: IP 地址格式不正确: garbage');
check('越界掩码位抛错', () => F.cidrToIpMask('10.0.0.1/33'), 'THROW: 掩码位必须在 0-32 之间，收到 33');
check('缺掩码位抛错', () => F.cidrToIpMask('10.0.0.1'), 'THROW: 缺少掩码位，请使用 CIDR 格式，例如 10.0.0.1/24');
check('空值抛错', () => F.cidrToIpMask(''), 'THROW: IP 地址不能为空');
check('多余空格抛错', () => F.cidrToIpMask('10.0.0.1 255.255.255.0 x'), 'THROW: IP 参数格式不正确（含多余空格）: "10.0.0.1 255.255.255.0 x"');

out.push('');
out.push('── ipToOption43Hex ──');
// 真机实测：命令为 `dhcp server option 43 sub-option 1 hex 0A176401`
// sub-option 类型(01)与长度(04)由 CLI 关键字表达，hex 串中不应再包含这两个字节
check('CIDR 输入', () => F.ipToOption43Hex('10.23.100.1/24'), '"0A176401"');
check('IP 掩码输入', () => F.ipToOption43Hex('10.23.100.1 255.255.255.0'), '"0A176401"');
check('纯 IP 输入', () => F.ipToOption43Hex('10.23.100.1'), '"0A176401"');
check('不含 0104 前缀', () => F.ipToOption43Hex('10.0.0.1/24').startsWith('0104'), 'false');
check('非法 IP 抛错', () => F.ipToOption43Hex('bad'), 'THROW: IP 地址格式不正确，无法生成 Option 43: "bad"');

out.push('');
out.push('── parseApTable / parseApState（真机输出）──');
check('表格行数', () => F.parseApTable(AP_ALL_SAMPLE).length, '2');
check('首行 id', () => F.parseApTable(AP_ALL_SAMPLE)[0].id, '"0"');
check('首行 state', () => F.parseApTable(AP_ALL_SAMPLE)[0].state, '"nor"');
check('首行 ip', () => F.parseApTable(AP_ALL_SAMPLE)[0].ip, '"10.23.100.86"');
check('次行 state', () => F.parseApTable(AP_ALL_SAMPLE)[1].state, '"idle"');
check('空表行数', () => F.parseApTable(AP_ALL_EMPTY).length, '0');
check('在线 AP 状态', () => F.parseApState(AP_ALL_SAMPLE, 0), '"nor"');
check('idle AP 状态（原词表缺失该状态）', () => F.parseApState(AP_ALL_SAMPLE, 5), '"idle"');
check('不存在的 AP', () => F.parseApState(AP_ALL_SAMPLE, 99), 'null');
check('空表查询', () => F.parseApState(AP_ALL_EMPTY, 0), 'null');
check('无 State 列时返回 null', () => F.parseApTable('foo bar\n1 2 3'), 'null');

out.push('');
out.push('── isApOnline ──');
check('nor 为在线', () => F.isApOnline('nor'), 'true');
check('normal 为在线', () => F.isApOnline('normal'), 'true');
check('idle 非在线', () => F.isApOnline('idle'), 'false');
check('fault 非在线', () => F.isApOnline('fault'), 'false');
check('null 非在线', () => F.isApOnline(null), 'false');

console.log(out.join('\n'));
console.log(`\n合计: ${pass} 通过, ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
