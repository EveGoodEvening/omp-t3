'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { probeContract } = require('../src/contract_probe');

const FAST_TIMEOUT_MS = 3000;

const CHECK_NAMES = [
  'ready frame',
  'subagent subscription accepted',
  'get_commands answer',
  'get_state answer',
  'get_available_models answer',
  'shutdown on stdin EOF'
];

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFakeLauncher(dir, name, body) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, '#!' + process.execPath + '\n' + body);
  fs.chmodSync(file, 0o755);
  return file;
}

// Reaches ready, confirms the subscription, and answers every probe request.
// The get_state payload comes from the environment so a test can drop one
// field without a second copy of the whole launcher.
const ANSWERING_BODY = `
'use strict';
const readline = require('node:readline');
const send = (frame) => process.stdout.write(JSON.stringify(frame) + '\\n');
const stateData = JSON.parse(process.env.PROBE_STATE_DATA);
send({ type: 'ready', protocolVersion: 1 });
send({ type: 'response', command: 'set_subagent_subscription', success: true });
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  if (req.id === 'ompt3-probe-1') send({ id: req.id, type: 'response', command: 'get_commands', success: true, data: { commands: [{ name: 'compact', source: 'skill' }] } });
  if (req.id === 'ompt3-probe-2') send({ id: req.id, type: 'response', command: 'get_state', success: true, data: stateData });
  if (req.id === 'ompt3-probe-3') send({ id: req.id, type: 'response', command: 'get_available_models', success: true, data: { models: [{ id: 'mock' }] }, models: [{ id: 'mock' }] });
});
`;

// Prints ready and then never answers again; it ignores stdin EOF, so only
// the probe's own cleanup can stop it.
const SILENT_BODY = `
'use strict';
const fs = require('node:fs');
process.stdout.write(JSON.stringify({ type: 'ready', protocolVersion: 1 }) + '\\n');
fs.writeFileSync(process.env.PROBE_PID_FILE, String(process.pid));
setInterval(() => {}, 1000);
`;

const FULL_STATE = { isStreaming: false, isCompacting: false, queuedMessageCount: 0, pendingMessageCount: 0 };
const STATE_WITHOUT_PENDING = { isStreaming: false, isCompacting: false, queuedMessageCount: 0 };

test('probe passes every contract promise against a launcher that answers them all', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-ok-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', ANSWERING_BODY);
  const results = await probeContract({
    launcherPath,
    timeoutMs: FAST_TIMEOUT_MS,
    env: { PROBE_STATE_DATA: JSON.stringify(FULL_STATE) }
  });
  assert.deepEqual(results.map((r) => r.name), CHECK_NAMES);
  assert.deepEqual(results.map((r) => r.ok), [true, true, true, true, true, true]);
  assert.equal(results[0].detail, 'protocolVersion 1');
  assert.equal(results[1].detail, 'accepted');
  assert.equal(results[2].detail, '1 commands');
  assert.equal(results[3].detail, 'settle probe fields present');
  assert.match(results[4].detail, /^1 models, \d+(\.\d+)? KB$/);
  assert.equal(results[5].detail, 'exit code 0');
});

test('probe times out the unanswered checks quickly and leaves no child behind', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-silent-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', SILENT_BODY);
  const pidPath = path.join(dir, 'child.pid');
  const startedAt = Date.now();
  const results = await probeContract({
    launcherPath,
    timeoutMs: 800,
    env: { PROBE_PID_FILE: pidPath }
  });
  // The checks share one run budget, so a launcher that never answers must
  // not cost timeoutMs per remaining check.
  assert.ok(Date.now() - startedAt < 3000, 'the silent launcher must use a single deadline');
  assert.equal(results[0].ok, true);
  for (const index of [1, 2, 3, 4, 5]) {
    assert.equal(results[index].ok, false, results[index].name + ' must fail');
    assert.match(results[index].detail, /^timed out/);
  }
  const pid = Number(fs.readFileSync(pidPath, 'utf8'));
  assert.throws(() => process.kill(pid, 0), /ESRCH/, 'the silent launcher must be gone once the probe returns');
});

test('probe names the missing get_state field and fails only that check', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-state-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', ANSWERING_BODY);
  const results = await probeContract({
    launcherPath,
    timeoutMs: FAST_TIMEOUT_MS,
    env: { PROBE_STATE_DATA: JSON.stringify(STATE_WITHOUT_PENDING) }
  });
  assert.deepEqual(results.filter((r) => !r.ok).map((r) => r.name), ['get_state answer']);
  assert.match(results[3].detail, /pendingMessageCount/);
  assert.equal(results[5].detail, 'exit code 0');
});

test('probe fails every check without throwing when the launcher path does not exist', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-missing-');
  // process.execPath exists, so spawn itself succeeds and node exits with a
  // loader error; every check must still fail and the call must resolve.
  const results = await probeContract({
    launcherPath: path.join(dir, 'no-such-launcher.cjs'),
    timeoutMs: FAST_TIMEOUT_MS
  });
  assert.deepEqual(results.map((r) => r.name), CHECK_NAMES);
  assert.deepEqual(results.map((r) => r.ok), [false, false, false, false, false, false]);
  for (const result of results) assert.match(result.detail, /^exit code 1/);
});

test('probe matches interleaved answers by ID, validates both lists and rejects malformed successes', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-burst-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', `
    const send = frame => console.log(JSON.stringify(frame));
    const pending = [];
    send({type:'ready', protocolVersion:1});
    require('node:readline').createInterface({input:process.stdin}).on('line', line => {
      pending.push(JSON.parse(line));
      if (pending.length !== 3) return;
      send({type:'response', id:3, command:'get_available_models', success:true});
      send({type:'message_update', data:{type:'ready'}});
      for (const {id,type} of pending.reverse()) {
        const reply = {type:'response', id, command:type, success:true};
        if (type === 'get_commands') reply.data = {commands:[null]};
        if (type === 'get_state') { reply.command = 'other'; reply.data = ${JSON.stringify(FULL_STATE)}; }
        if (type === 'get_available_models') {
          reply.data = {models:[{id:'one'}]};
          reply.models = [{id:'two'}];
        }
        send(reply);
      }
      send({type:'response',command:'set_subagent_subscription',success:false});
    });
  `);
  const results = await probeContract({ launcherPath, timeoutMs: FAST_TIMEOUT_MS });
  assert.deepEqual(results.map(r => r.ok), [true, false, false, false, false, true]);
  assert.match(results[1].detail, /rejected/);
  assert.match(results[2].detail, /name or source/);
  assert.match(results[3].detail, /wrong command/);
  assert.match(results[4].detail, /models lists/);
});

test('probe rejects overlong partial frames using UTF-8 bytes and the LF budget', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-size-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', `
    process.stdout.write('界'.repeat(349525) + ' ');
    setInterval(() => {}, 1000);
  `);
  const results = await probeContract({ launcherPath, timeoutMs: FAST_TIMEOUT_MS });
  assert.ok(results.every(result => !result.ok && /1048576 bytes/.test(result.detail)));
});

test('a protocol-1 catalog failure without an ID is reported without waiting for the deadline', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-overflow-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', ANSWERING_BODY.replace(
    "id: req.id, type: 'response', command: 'get_available_models', success: true",
    "type: 'response', command: 'get_available_models', success: false, error: 'private fixture'"
  ));
  const results = await probeContract({
    launcherPath, timeoutMs: FAST_TIMEOUT_MS, env: { PROBE_STATE_DATA: JSON.stringify(FULL_STATE) }
  });
  assert.deepEqual(results.filter(r => !r.ok).map(r => r.name), ['get_available_models answer']);
  assert.match(results[4].detail, /without a request ID/);
  assert.doesNotMatch(JSON.stringify(results), /private fixture/);
});

test('restricted probe requires a real ready and a clean exit on EOF, without issuing commands', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-restricted-');
  for (const [mode, expected] of [['valid', [true, true]], ['bad-ready', [false, false]], ['bad-exit', [true, false]]]) {
    const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', `
      const mode = process.env.MODE;
      if (!process.argv.includes('--no-tools') || process.env.OMPT3_ISSUES !== '0') process.exit(41);
      process.stdin.on('data', () => process.exit(42));
      process.stdin.on('end', () => { if (mode === 'bad-exit') process.exitCode = 43; });
      console.log(JSON.stringify({ type:'ready', protocolVersion: mode === 'bad-ready' ? '1' : 1 }));
    `);
    const results = await probeContract({
      launcherPath, restricted: true, timeoutMs: FAST_TIMEOUT_MS, env: { MODE: mode, OMPT3_ISSUES: '1' }
    });
    assert.deepEqual(results.map(r => r.ok), expected, JSON.stringify(results));
    if (mode === 'bad-exit') assert.match(results[1].detail, /exit code 43/);
  }
});

test('cancelling a probe reaps its child and avoids a second launch', async (t) => {
  const dir = makeTempDir(t, 'ompt3-probe-abort-');
  const launcherPath = writeFakeLauncher(dir, 'launcher.cjs', SILENT_BODY);
  const pidPath = path.join(dir, 'child.pid');
  const controller = new AbortController();
  const options = { launcherPath, timeoutMs: FAST_TIMEOUT_MS, signal: controller.signal, env: { PROBE_PID_FILE: pidPath } };
  const pending = probeContract(options);
  const poll = setInterval(() => {
    if (fs.existsSync(pidPath) && fs.readFileSync(pidPath, 'utf8')) controller.abort();
  }, 10);
  t.after(() => clearInterval(poll));
  const results = await pending;
  assert.equal(results.at(-1).detail, 'interrupted');
  assert.throws(() => process.kill(Number(fs.readFileSync(pidPath, 'utf8')), 0), /ESRCH/);
  fs.unlinkSync(pidPath);
  assert.ok((await probeContract(options)).every(r => !r.ok && r.detail === 'interrupted'));
  assert.equal(fs.existsSync(pidPath), false);
});
