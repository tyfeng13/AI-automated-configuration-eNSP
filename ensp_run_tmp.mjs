import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const planPath = process.argv[2];
if (!planPath) {
  console.error('usage: node ensp_run_tmp.mjs plan.json');
  process.exit(2);
}
const plan = JSON.parse(readFileSync(planPath, 'utf8'));

// 以脚本自身所在目录为基准定位服务文件，避免从其他目录调用时找不到 ensp-mcp-server.js
const serverPath = fileURLToPath(new URL('ensp-mcp-server.js', import.meta.url));
const child = spawn(process.execPath, [serverPath], {
  cwd: dirname(serverPath),
  stdio: ['pipe', 'pipe', 'pipe']
});

let buf = '';
let stderrBuf = '';
let nextId = 1;
const pending = new Map();
let initResult = null;

child.stderr.on('data', d => { stderrBuf += d.toString(); });
child.stdout.on('data', d => {
  buf += d.toString();
  let idx;
  while ((idx = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line.startsWith('{')) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id === undefined || msg.id === null) continue;
    const key = String(msg.id);
    const waiter = pending.get(key);
    if (waiter) {
      pending.delete(key);
      waiter.resolve(msg);
    }
  }
});

function rpc(method, params) {
  const id = nextId++;
  return new Promise(resolve => {
    pending.set(String(id), { resolve });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

const delay = ms => new Promise(r => setTimeout(r, ms));

try {
  initResult = await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'ensp-driver', version: '1.0.0' }
  });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  await delay(200);

  const out = [];
  for (const op of plan.operations) {
    const label = op.label || `${op.name}(${op.arguments && op.arguments.port != null ? op.arguments.port : ''})`;
    const resp = await Promise.race([
      rpc('tools/call', { name: op.name, arguments: op.arguments || {} }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 90000))
    ]);
    if (resp.error) {
      out.push({ label, isError: true, text: 'RPC错误: ' + JSON.stringify(resp.error) });
      continue;
    }
    const res = resp.result || {};
    const text = (res.content || []).map(c => c.text || '').join('\n').trim();
    out.push({ label, isError: !!res.isError, text: text || '(no output)' });
    await delay(150);
  }
  console.log(JSON.stringify(out, null, 2));
} catch (e) {
  console.error('Driver error:', e.message);
  if (stderrBuf) console.error('Server stderr:', stderrBuf.slice(-4000));
  process.exitCode = 1;
} finally {
  try { child.kill(); } catch {}
}

