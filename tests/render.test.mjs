/**
 * 渲染器与参数校验的回归验证。
 *
 * 从 ensp-mcp-server.js 中抽取模板引擎相关代码（不启动 MCP 服务），
 * 对修复前后的关键行为逐项断言，并对全部模板做结构体检。
 */
import { readFileSync, readdirSync } from 'node:fs';

import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const src = readFileSync(`${ROOT}/ensp-mcp-server.js`, 'utf-8');
const start = src.indexOf('const BLOCK_ELSE');
const end = src.indexOf('async function fromTemplate');
if (start < 0 || end < 0 || end <= start) throw new Error('无法定位模板引擎代码块');

const engine = new Function(src.slice(start, end) + '\nreturn { render, validateTmpl, renderInline, findBlockEnd };')();
const { render, validateTmpl } = engine;

let pass = 0, fail = 0;
const results = [];

function norm(v) { return v === undefined ? 'undefined' : JSON.stringify(v); }

function check(name, fn, expected) {
  let actual, err = null;
  try { actual = fn(); } catch (e) { err = e.message; }
  const got = err ? `THROW: ${err}` : norm(actual);
  const want = (expected.startsWith('THROW:') || expected === 'undefined') ? expected : JSON.stringify(JSON.parse(expected));
  const ok = got === want;
  ok ? pass++ : fail++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) {
    results.push(`        期望: ${want}`);
    results.push(`        实际: ${got}`);
  }
}

results.push('── 一、渲染器行为 ──');

// 1. 单行嵌套条件块（原 ac_ap.md:97 的写法）
// 缺陷：原实现只做 {{word}} 替换，{{#eq}}/{{else}} 会原样下发到设备
const nested1 = '{{#if channel}}{{#eq channel "auto"}}  calibrate auto-channel-select{{else}}  channel {{channel}}{{/eq}}{{/if}}';
check('单行嵌套 channel="auto"', () => render([nested1], { channel: 'auto' }), '["  calibrate auto-channel-select"]');
check('单行嵌套 channel=6', () => render([nested1], { channel: 6 }), '["  channel 6"]');
check('单行嵌套 channel 未定义', () => render([nested1], {}), '[]');

// 2. 拆分后的多行写法（修复后的 ac_ap.md）
const split = ['{{#if channel}}', '{{#eq channel "auto"}}', '  calibrate auto-channel-select', '{{else}}', '  channel {{channel}}', '{{/eq}}', '{{/if}}'];
check('多行写法 channel="auto"', () => render(split, { channel: 'auto' }), '["  calibrate auto-channel-select"]');
check('多行写法 channel=6', () => render(split, { channel: 6 }), '["  channel 6"]');
check('多行写法 channel 未定义', () => render(split, {}), '[]');

// 3. 行内拼接必须保持单条命令（switch_mgmt.md:154）
const concat = 'snmp-agent target-host trap address udp-domain {{trap_target}} udp-port {{trap_port}}{{#if trap_security_name}} params securityname {{trap_security_name}}{{/if}}{{#eq trap_security_level "privacy"}} privacy{{/eq}}';
check('行内拼接保持单行',
  () => render([concat], { trap_target: '1.1.1.1', trap_port: 162, trap_security_name: 'pub', trap_security_level: 'privacy' }),
  '["snmp-agent target-host trap address udp-domain 1.1.1.1 udp-port 162 params securityname pub privacy"]');
check('行内拼接省略可选段',
  () => render([concat], { trap_target: '1.1.1.1', trap_port: 162, trap_security_level: 'private' }),
  '["snmp-agent target-host trap address udp-domain 1.1.1.1 udp-port 162"]');

// 4. 嵌套 {{else}} 状态机
// 缺陷：外层跳过时内层 else 会错误翻转外层状态，输出本应跳过的内容
const nestElse = ['{{#eq mode "trunk"}}', 'outer-line', '{{#if flag}}', 'inner-true', '{{else}}', 'inner-false', '{{/if}}', '{{/eq}}', 'after-block'];
check('嵌套 else 外层跳过', () => render(nestElse, { mode: 'access', flag: true }), '["after-block"]');
check('嵌套 else 外层命中', () => render(nestElse, { mode: 'trunk', flag: false }), '["outer-line","inner-false","after-block"]');
check('嵌套 else 内层命中', () => render(nestElse, { mode: 'trunk', flag: true }), '["outer-line","inner-true","after-block"]');

// 5. 块起始标签带尾部内容、跨行闭合（ac_management.md:32）
const headInline = ['{{#if update_ap_group}} ap update ap-group {{update_ap_group}}', '{{/if}}'];
check('块起始带内容 有值', () => render(headInline, { update_ap_group: 'g1' }), '[" ap update ap-group g1"]');
check('块起始带内容 无值', () => render(headInline, {}), '[]');

results.push('');
results.push('── 二、参数校验 ──');

// 6. validateTmpl 必须校验行内块内的参数
const ethTrunk = '{{#eq port_type "trunk"}} port trunk allow-pass vlan {{allow_vlans}}{{/eq}}';
check('validateTmpl 检出单行块内缺参',
  () => validateTmpl([ethTrunk], { port_type: 'trunk' }), 'THROW: 缺少必填参数: allow_vlans');
check('validateTmpl 参数齐备时通过',
  () => validateTmpl([ethTrunk], { port_type: 'trunk', allow_vlans: '100,200' }), 'undefined');

// 7. 严格模式
const blockVar = '{{#if ap_name}}ap-name {{ap_name}}{{/if}}';
check('块内有值时正常渲染', () => render([blockVar], { ap_name: 'AP1' }), '["ap-name AP1"]');
check('块内无值时整行跳过', () => render([blockVar], {}), '[]');
check('块外缺参数抛错', () => render(['ap-group {{ap_group}}'], {}), 'THROW: 模板参数缺失: ap_group');

// 8. 结构异常必须报错
check('整行块起始但缺少结束标签',
  () => render(['{{#if x}}abc'], { x: true }), 'THROW: 模板条件块未闭合（缺少 1 个结束标签）');
check('行内块缺少结束标签',
  () => render(['pre {{#if x}}abc'], { x: true }),
  'THROW: 模板条件块未闭合: pre {{#if x}}abc');
check('闭合的整行块不报错',
  () => render(['{{#if x}}', 'abc', '{{/if}}'], { x: true }), '["abc"]');

// 9. 多行块 + else
const multiBlock = ['{{#eq config_type "create"}}', 'vlan batch {{vlan_ids}}', '{{else}}', 'interface {{port}}', '{{/eq}}'];
check('多行块 if 分支', () => render(multiBlock, { config_type: 'create', vlan_ids: '10,20' }), '["vlan batch 10,20"]');
check('多行块 else 分支', () => render(multiBlock, { config_type: 'port', port: 'GE0/0/1' }), '["interface GE0/0/1"]');

// 10. 注释行
check('注释行不输出', () => render(['# 这是注释', 'real-command'], {}), '["real-command"]');

results.push('');
results.push('── 三、全部模板结构体检 ──');

const files = readdirSync(`${ROOT}/templates`).filter(f => f.endsWith('.md') && !f.startsWith('_')).sort();
let structFail = 0;
for (const f of files) {
  const c = readFileSync(`${ROOT}/templates/${f}`, 'utf-8').replace(/\r\n/g, '\n');
  const m = c.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) {
    fail++; structFail++;
    results.push(`FAIL  ${f}: frontmatter 无效`);
    continue;
  }
  const body = m[2].trim().split('\n').filter(l => l.trim());
  if (body.length === 0) {
    fail++; structFail++;
    results.push(`FAIL  ${f}: 模板正文为空`);
    continue;
  }
  try {
    // 空参数渲染：只走 else / 默认分支，足以暴露结构问题
    render(body, {});
    pass++;
  } catch (e) {
    if (/缺少必填参数|模板参数缺失/.test(e.message)) {
      pass++;   // 空参数下缺参数属预期
    } else {
      fail++; structFail++;
      results.push(`FAIL  ${f}: ${e.message}`);
    }
  }
}
results.push(`模板结构体检：${files.length} 个模板，${structFail} 个结构异常`);

console.log(results.join('\n'));
console.log(`\n合计: ${pass} 通过, ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
