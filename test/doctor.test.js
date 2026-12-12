'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ContractDoctor, statePath } = require('../src/doctor.js');

function withTempStateHome(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omp-t3-state-'));
  const original = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = dir;
  const cleanup = () => {
    if (original === undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME = original;
    fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    const result = fn(dir);
    if (result && typeof result.then === 'function') return result.finally(cleanup);
    cleanup();
    return result;
  } catch (error) {
    cleanup();
    throw error;
  }
}

test('ContractDoctor records last known good on clean settle', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.11.3', shimVersion: '0.1.0', issuesEnabled: false });
    doctor.noteSettled();
    const state = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    assert.equal(state.lastGood.ompVersion, '18.11.3');
    assert.equal(state.lastGood.shimVersion, '0.1.0');
  });
});

test('noteSettled skips the state write when the recorded versions are unchanged', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.11.3', shimVersion: '0.1.0', issuesEnabled: false });
    let stateWrites = 0;
    const original = fs.writeFileSync;
    fs.writeFileSync = (p, data, opts) => {
      // The atomic write goes to a temp file next to the state file first.
      if (String(p).startsWith(statePath())) stateWrites += 1;
      return original(p, data, opts);
    };
    try {
      doctor.noteSettled();
      doctor.noteSettled();
    } finally {
      fs.writeFileSync = original;
    }
    assert.equal(stateWrites, 1, 'the second settle must not rewrite identical versions');
    assert.equal(doctor.state.lastGood.ompVersion, '18.11.3');
  });
});

test('a failed version probe runs exactly once across settles and is never retried', () => {
  withTempStateHome(() => {
    let calls = 0;
    const doctor = new ContractDoctor({
      issuesEnabled: false,
      execFile: (p, args, opts, cb) => { calls += 1; cb(new Error('probe died')); }
    });
    doctor.init('omp', null, '0.1.0');
    doctor.noteSettled();
    doctor.noteSettled();
    assert.equal(calls, 1, 'the probe must not be retried within the process');
    assert.equal(doctor.currentOmpVersion(), null);
    assert.equal(doctor.state.lastGood, null, 'no version: nothing is recorded');
  });
});

test('a successful probe makes currentOmpVersion() return the parsed version', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({
      issuesEnabled: false,
      execFile: (p, args, opts, cb) => cb(null, 'omp 19.4.9\n')
    });
    doctor.init('/fake/omp', null, '0.1.0');
    assert.equal(doctor.currentOmpVersion(), null, 'startup alone never launches a probe');
    doctor.observeDownstream('{"type":"agent_start"}');
    assert.equal(doctor.currentOmpVersion(), '19.4.9');
    doctor.noteSettled();
    assert.equal(doctor.state.lastGood.ompVersion, '19.4.9');
  });
});

test('a late version reply records the first settle once and disposal retires the probe', () => {
  withTempStateHome(() => {
    let reply, calls = 0, kills = 0;
    const make = () => new ContractDoctor({
      ompPath: '/literal/omp', shimVersion: '1.5.2', issuesEnabled: false,
      execFile(file, args, options, done) {
        assert.equal(file, '/literal/omp');
        assert.deepEqual(args, ['--version']);
        calls++;
        reply = done;
        return { kill(signal) { assert.equal(signal, 'SIGKILL'); kills++; } };
      }
    });
    const doctor = make();
    doctor.observeDownstream('{"type":"ready"}');
    assert.equal(calls, 0);
    doctor.noteSettled();
    doctor.noteSettled();
    assert.equal(calls, 1);
    assert.equal(doctor.state.lastGood, null);
    reply(null, 'omp/19.5.1');
    assert.equal(JSON.parse(fs.readFileSync(statePath(), 'utf8')).lastGood.ompVersion, '19.5.1');
    doctor.dispose();
    assert.equal(kills, 0);
    const retired = make();
    retired.noteSettled();
    retired.dispose();
    reply(null, 'omp/99.0.0');
    assert.equal(calls, 2);
    assert.equal(kills, 1);
    assert.equal(JSON.parse(fs.readFileSync(statePath(), 'utf8')).lastGood.ompVersion, '19.5.1');
  });
});

test('a real async version probe uses the literal executable and retains its state directory', async () => {
  await withTempStateHome(async dir => {
    const file = path.join(dir, 'fake omp');
    fs.writeFileSync(file, '#!/bin/sh\necho "omp/18.11.3"\n', { mode: 0o755 });
    const doctor = new ContractDoctor({ ompPath: file, shimVersion: '0.1.0', issuesEnabled: false });
    doctor.noteSettled();
    assert.equal(doctor.currentOmpVersion(), null);
    await new Promise(resolve => doctor.versionProbe.once('close', resolve));
    assert.equal(doctor.currentOmpVersion(), '18.11.3');
    assert.equal(JSON.parse(fs.readFileSync(statePath(), 'utf8')).lastGood.ompVersion, '18.11.3');
    doctor.dispose();
  });
});

test('OMPT3_ISSUES=0 disables issue filing; the stderr banner still prints', () => {
  withTempStateHome(() => {
    const originalEnv = process.env.OMPT3_ISSUES;
    process.env.OMPT3_ISSUES = '0';
    try {
      const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.12.0' });
      let filed = 0;
      doctor.fileIssue = () => { filed += 1; };
      const notices = [];
      doctor.onNotice = line => notices.push(JSON.parse(line));
      const writes = [];
      const original = process.stderr.write;
      process.stderr.write = (chunk) => { writes.push(String(chunk)); return true; };
      try {
        doctor.report({ signature: 'settle-missing:18.12.0', side: 'omp', title: 'T', detail: 'D', sample: {} }, { notify: true });
      } finally {
        process.stderr.write = original;
      }
      assert.ok(writes.join('').includes('contract changed'), 'the stderr banner must still print');
      assert.match(writes.join(''), /reporting is disabled/);
      assert.deepEqual(notices.map(f => f.method), ['notify']);
      assert.equal(filed, 0, 'the environment variable must stop the GitHub filing');
    } finally {
      if (originalEnv === undefined) delete process.env.OMPT3_ISSUES;
      else process.env.OMPT3_ISSUES = originalEnv;
    }
  });
});

test('only a top-level session_settled can cancel the watchdog', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({ ompVersion: 'test', issuesEnabled: false });
    try {
      doctor.observeDownstream('{"type":"prompt_result","agentInvoked":true,"sessionSettled":true}');
      const pending = doctor.pendingSettle;
      assert.ok(pending);
      doctor.observeDownstream('{"type":"message_update","delta":"session_settled"}');
      assert.equal(doctor.pendingSettle, pending);
    } finally { doctor.dispose(); }
  });
});

test('ContractDoctor synthesizes agent_settled when promised settle never arrives', async () => {
  await withTempStateHome(async () => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.11.3', watchdogMs: 20, issuesEnabled: false });
    let synth = null;
    doctor.onSynth = (line) => { synth = line; };
    doctor.observeDownstream(JSON.stringify({ type: 'prompt_result', agentInvoked: true, sessionSettled: true, status: 'completed' }));
    assert.equal(synth, null); // not yet
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(synth, 'watchdog must fire');
    const parsed = JSON.parse(synth);
    assert.equal(parsed.type, 'agent_settled');
    assert.equal(parsed.aborted, false);
    doctor.stop();
  });
});

test('ContractDoctor cancels watchdog when session_settled arrives', async () => {
  await withTempStateHome(async () => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.11.3', watchdogMs: 20, issuesEnabled: false });
    let synth = null;
    doctor.onSynth = (line) => { synth = line; };
    doctor.observeDownstream(JSON.stringify({ type: 'prompt_result', agentInvoked: true, sessionSettled: true, status: 'completed' }));
    doctor.observeDownstream('{"type":"session_settled"}');
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(synth, null);
    doctor.stop();
  });
});

test('malformed last-good data cannot prevent settlement or enter the watchdog report', () => {
  withTempStateHome(() => {
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    const now = Date.now();
    for (const lastGood of [
      { ompVersion: '19.4.0', at: 'invalid' },
      { ompVersion: '19.4.0', at: 1e30 },
      { ompVersion: 'private fixture', at: now },
      { ompVersion: '19.4.0', shimVersion: 'private fixture', at: now }
    ]) {
      fs.writeFileSync(statePath(), JSON.stringify({ lastGood, issuesFiled: { other: now, broken: {} } }));
      const doctor = new ContractDoctor({ ompVersion: '19.5.1', issuesEnabled: false });
      assert.equal(doctor.state.lastGood, null);
      assert.deepEqual(doctor.state.issuesFiled, { other: now });
      const notices = [];
      doctor.onSynth = line => notices.push(JSON.parse(line));
      const original = process.stderr.write;
      const messages = [];
      process.stderr.write = chunk => messages.push(String(chunk));
      try { doctor.onSettleWatchdog(); }
      finally { process.stderr.write = original; doctor.dispose(); }
      assert.deepEqual(notices, [{ type: 'agent_settled', aborted: false }]);
      assert.doesNotMatch(messages.join(''), /private fixture/);
    }
  });
});

test('ContractDoctor reports drift with rollback guidance and rate-limits', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.12.0', issuesEnabled: false });
    doctor.state.lastGood = { ompVersion: '18.11.3', shimVersion: '0.1.0', at: Date.now() };

    const writes = [];
    const original = process.stderr.write;
    process.stderr.write = (chunk) => { writes.push(String(chunk)); return true; };
    try {
      doctor.report({ signature: 'settle-missing:18.12.0', side: 'omp', title: 'T', detail: 'D', sample: {} });
      doctor.report({ signature: 'settle-missing:18.12.0', side: 'omp', title: 'T', detail: 'D', sample: {} });
    } finally {
      process.stderr.write = original;
    }
    const text = writes.join('');
    assert.ok(text.includes('contract changed'), 'must tell the user the contract changed');
    assert.ok(text.includes('18.11.3'), 'must include the last known good version');
    assert.match(text, /roll back/i, 'must include rollback guidance');
    assert.match(text, /npm install -g @oh-my-pi\/pi-coding-agent@18\.11\.3\b/, 'must pin the OMP package to the last known good version');
    assert.ok(text.includes('hashangit/omp-t3'), 'must reference the issue tracker');
    // Rate limit: second identical report within a day only writes once extra... verify via state
    assert.ok(Object.keys(doctor.state.issuesFiled).includes('settle-missing:18.12.0'));
  });
});

// --- In-thread drift notices ---

test('watchdog writes the drift notice in-thread BEFORE the synthesized settle', async () => {
  await withTempStateHome(async () => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.11.3', watchdogMs: 20, issuesEnabled: false });
    const out = [];
    doctor.onNotice = (line) => out.push({ kind: 'notice', line });
    doctor.onSynth = (line) => out.push({ kind: 'settle', line });
    doctor.observeDownstream(JSON.stringify({ type: 'prompt_result', agentInvoked: true, sessionSettled: true, status: 'completed' }));
    await new Promise((r) => setTimeout(r, 60));
    doctor.stop();

    assert.equal(out.length, 2);
    assert.equal(out[0].kind, 'notice');
    const frame = JSON.parse(out[0].line);
    assert.equal(frame.type, 'extension_ui_request');
    assert.equal(frame.method, 'notify');
    assert.ok(frame.message.includes('session_settled'), 'notice names the drift');

    assert.equal(out[1].kind, 'settle');
    assert.equal(JSON.parse(out[1].line).type, 'agent_settled');
  });
});

test('drift notice shares the 24h rate-limit ledger (option passes only from the watchdog)', () => {
  withTempStateHome(() => {
    const doctor = new ContractDoctor({ ompPath: null, ompVersion: '18.12.0', issuesEnabled: false });
    const notices = [];
    doctor.onNotice = (line) => notices.push(JSON.parse(line));

    const writes = [];
    const original = process.stderr.write;
    process.stderr.write = (chunk) => { writes.push(String(chunk)); return true; };
    try {
      const drift = { signature: 'settle-missing:18.12.0', side: 'omp', title: 'session_settled vanished', detail: 'D', sample: {} };
      doctor.report(drift, { notify: true });
      assert.equal(notices.length, 1);
      assert.equal(notices[0].method, 'notify');
      assert.equal(notices[0].notifyType, 'info');
      assert.ok(notices[0].message.includes('session_settled vanished'));
      assert.equal(writes.length, 1, 'the stderr rollback guidance still prints');

      // Same signature within 24h: stderr still logs, no second in-thread notice
      doctor.report(drift, { notify: true });
      assert.equal(notices.length, 1);
      assert.equal(writes.length, 2);
    } finally {
      process.stderr.write = original;
    }
  });
});

test('retired watchdog callback cannot settle a new prompt or disposed transport', () => {
  withTempStateHome(() => {
  const scheduled = [];
  const original = global.setTimeout;
  global.setTimeout = (fn) => { scheduled.push(fn); return null; };
  try {
    const doctor = new ContractDoctor({ ompVersion: 'synthetic', issuesEnabled: false });
    const frames = [];
    doctor.onSynth = (s) => frames.push(s);
    doctor.onNotice = (s) => frames.push(s);
    const announcement = '{"type":"prompt_result","agentInvoked":true,"sessionSettled":true}';
    doctor.observeDownstream(announcement);
    doctor.stop();
    doctor.observeDownstream(announcement);
    scheduled[0]();
    assert.deepEqual(frames, [], 'old callback must not settle the replacement turn');
    doctor.stop();
    scheduled[1]();
    assert.deepEqual(frames, [], 'disposed callback must not emit notice or settle');
  } finally { global.setTimeout = original; }
  });
});
