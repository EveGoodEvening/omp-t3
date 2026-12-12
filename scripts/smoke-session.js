'use strict';

// Shared by the two opt-in real-OMP checks. Keep configuration, generated
// extensions, model requests and transport ownership local to each fixture.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { resolveOmpPath } = require('../src/cli');

async function runSession({ home, port, args, env, message, onFrame }) {
  const agent = path.join(home, 'agent');
  fs.mkdirSync(agent, { recursive: true });
  fs.writeFileSync(path.join(agent, 'models.yml'), [
    'providers:', '  fixture:', '    baseUrl: http://127.0.0.1:' + port + '/v1',
    '    api: openai-completions', '    apiKey: mock', '    models:',
    '      - id: mock', '        name: Mock', '        contextWindow: 128000', '        maxTokens: 4000', ''
  ].join('\n'));
  const detached = process.platform !== 'win32';
  const child = spawn(process.execPath, [
    require.resolve('../bin/omp-t3'), '--mode', 'rpc', '--no-session', '--no-extensions',
    '--no-ui', '--provider', 'fixture', '--model', 'mock', ...args
  ], {
    cwd: home, detached, stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      HOME: home, PI_CODING_AGENT_DIR: agent,
      XDG_STATE_HOME: path.join(home, 'state'), XDG_CACHE_HOME: path.join(home, 'cache'),
      PATH: [path.dirname(process.execPath), '/usr/bin', '/bin'].join(path.delimiter),
      OMP_PATH: path.resolve(resolveOmpPath()), OMPT3_ISSUES: '0',
      NO_PROXY: '127.0.0.1', HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1',
      ...env
    }
  });
  let stderr = '', settled = false, started = false, failure;
  const exit = once(child, 'close').catch(error => { failure = error; return []; });
  const fail = reason => {
    failure ||= reason;
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        if (detached) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch { child.kill('SIGKILL'); }
    }
    child.stdin.destroy();
    child.stdout.destroy();
    child.stderr.destroy();
  };
  const cancel = () => fail(new Error('OMP smoke interrupted'));
  const timer = setTimeout(() => fail(new Error('OMP smoke timed out: ' + stderr)), 25000);
  const send = frame => child.stdin.write(JSON.stringify(frame) + '\n');
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of signals) process.on(signal, cancel);
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
  child.stdin.on('error', fail);
  try {
    for await (const line of readline.createInterface({ input: child.stdout })) {
      const frame = JSON.parse(line);
      if (frame.type === 'response' && frame.success === false) assert.fail(frame.command + ': ' + frame.error);
      if (frame.type === 'extension_error') assert.fail(frame.error);
      if (frame.type === 'ready' && !started) {
        started = true;
        send({ type: 'prompt', id: 'fixture', message });
      }
      onFrame(frame, send);
      if (frame.type === 'agent_settled' && !settled) {
        settled = true;
        child.stdin.end();
      }
    }
    const [code] = await exit;
    if (failure) throw failure;
    assert.equal(code, 0, 'OMP failed: ' + stderr);
    assert.ok(started && settled, 'turn did not settle: ' + stderr);
    assert.equal(stderr, '');
  } catch (error) {
    fail(error);
    throw failure;
  } finally {
    await exit;
    clearTimeout(timer);
    for (const signal of signals) process.removeListener(signal, cancel);
  }
}

module.exports = { runSession };
