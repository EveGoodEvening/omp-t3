'use strict';

const { spawn } = require('node:child_process');
const { FRAME_BYTES, parseFrame } = require('./frames.js');

const RPC_ARGS = ['--mode', 'rpc', '--no-session'];
const TEXT_ARGS = [...RPC_ARGS, '--offline', '--no-extensions', '--no-tools'];
const REQUESTS = ['get_commands', 'get_state', 'get_available_models'].map((type, i) => ({
  id: 'ompt3-probe-' + (i + 1), type
}));
const CHECKS = [
  'ready frame', 'subagent subscription accepted',
  ...REQUESTS.map(({ type }) => type + ' answer'), 'shutdown on stdin EOF'
];

function validateAnswer(frame, request, bytes) {
  const fail = detail => ({ ok: false, detail });
  if (frame.command !== request.type) return fail('wrong command for this request ID');
  if (frame.success !== true) return fail('response did not report success');
  const data = frame.data;
  switch (request.type) {
    case 'get_commands': {
      const commands = data?.commands;
      if (!Array.isArray(commands) || !commands.length) return fail('empty commands list');
      if (commands.some(c => typeof c?.name !== 'string' || !c.name.trim() ||
          !['extension', 'prompt', 'skill'].includes(c.source))) return fail('invalid command name or source');
      return { ok: true, detail: commands.length + ' commands' };
    }
    case 'get_state': {
      for (const key of ['isStreaming', 'isCompacting', 'queuedMessageCount', 'pendingMessageCount']) {
        const valid = key.startsWith('is') ? typeof data?.[key] === 'boolean' : Number.isFinite(data?.[key]);
        if (!valid) return fail('missing or invalid ' + key);
      }
      return { ok: true, detail: 'settle probe fields present' };
    }
    case 'get_available_models': {
      const models = data?.models;
      if (!Array.isArray(models) || !models.length || !Array.isArray(frame.models) ||
          frame.models.length !== models.length || models.some((m, i) =>
            typeof m?.id !== 'string' || !m.id.trim() || frame.models[i]?.id !== m.id)) {
        return fail('empty, invalid or inconsistent models lists');
      }
      return { ok: true, detail: models.length + ' models, ' + (bytes / 1024).toFixed(1) + ' KB' };
    }
  }
}

// Use the installed launcher as a client would. One deadline covers startup,
// the interleaved replies and EOF. Keep only the current line and six results.
function probeContract({ launcherPath, restricted = false, timeoutMs = 30000, env, signal }) {
  const names = restricted ? [CHECKS[0], CHECKS.at(-1)] : CHECKS;
  const results = names.map(name => ({ name }));
  const shutdown = results.at(-1);
  const detached = process.platform !== 'win32';
  return new Promise(resolve => {
    let child, timer, failure, finished = false, exited = false, sentEOF = false;
    function finish(code, sig) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      const reason = failure || (sig ? 'exit signal ' + sig : 'exit code ' + code);
      for (const check of results) {
        if (check.ok !== undefined) continue;
        const ok = check === shutdown && sentEOF && !failure && code === 0;
        check.ok = ok;
        check.detail = !ok && !failure && code === 0 ? 'launcher exited early' : reason;
      }
      resolve(results);
    }
    function stop(reason) {
      if (failure || finished) return;
      failure = reason;
      clearTimeout(timer);
      // Only a private process group with its original leader still alive
      // belongs to this probe. A descendant can keep a pipe open after exit.
      if (!exited && child?.pid) {
        try {
          if (detached) process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch { child.kill('SIGKILL'); }
      }
      child?.stdin?.destroy();
      child?.stdout?.destroy();
      if (!child?.pid || exited) return finish();
      timer = setTimeout(() => { child.unref(); finish(); }, 1000);
    }
    const abort = () => stop('interrupted');
    if (signal?.aborted) return abort();
    try {
      child = spawn(process.execPath, [launcherPath, ...(restricted ? TEXT_ARGS : RPC_ARGS)], {
        env: { ...process.env, ...env, OMPT3_ISSUES: '0' },
        detached, stdio: ['pipe', 'pipe', 'ignore']
      });
    } catch (error) {
      return stop(error.message);
    }
    timer = setTimeout(() => stop('timed out after ' + timeoutMs + ' ms'), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', error => stop(error.message));
    child.once('exit', () => { exited = true; });
    child.once('close', finish);
    child.stdin.on('error', error => stop('stdin ' + error.code));
    child.stdout.on('error', error => stop('stdout ' + error.code));

    function receive(frame, bytes) {
      if (sentEOF || failure || !frame) return;
      const ready = results[0];
      if (frame.type === 'ready' && ready.ok === undefined) {
        ready.ok = Number.isFinite(frame.protocolVersion);
        ready.detail = ready.ok ? 'protocolVersion ' + frame.protocolVersion : 'missing numeric protocolVersion';
        if (!ready.ok) return stop(ready.detail);
        if (!restricted && !exited) {
          for (const req of REQUESTS) child.stdin.write(JSON.stringify(req) + '\n');
        }
      } else if (ready.ok && !restricted && frame.type === 'response') {
        // OMP can reject an oversized protocol-1 catalog before attaching
        // an ID. There is only one probe of this kind. Fail it explicitly,
        // without assigning a guessed ID or printing the provider's error.
        const missingId = frame.id == null && frame.success === false && frame.command === 'get_available_models';
        const index = REQUESTS.findIndex(req => missingId ? req.type === frame.command : req.id === frame.id);
        if (index >= 0 && results[index + 2].ok === undefined) {
          Object.assign(results[index + 2], missingId
            ? { ok: false, detail: 'catalog rejected without a request ID' }
            : validateAnswer(frame, REQUESTS[index], bytes));
        } else if (frame.command === 'set_subagent_subscription' && frame.id == null && results[1].ok === undefined) {
          results[1].ok = frame.success === true;
          results[1].detail = results[1].ok ? 'accepted' : 'subscription rejected';
        }
      }
      if (!exited && results.every(r => r === shutdown || r.ok !== undefined)) {
        sentEOF = true;
        child.stdin.end();
      }
    }

    let partial = '', partialBytes = 0;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      let start = 0;
      while (start < chunk.length && !failure && !finished) {
        const end = chunk.indexOf('\n', start);
        const part = end < 0 ? chunk.slice(start) : chunk.slice(start, end);
        partialBytes += Buffer.byteLength(part);
        if (partialBytes + 1 > FRAME_BYTES) return stop('RPC frame exceeds ' + FRAME_BYTES + ' bytes including LF');
        partial += part;
        if (end < 0) return;
        receive(parseFrame(partial), partialBytes + 1);
        partial = '';
        partialBytes = 0;
        start = end + 1;
      }
    });
  });
}

module.exports = { probeContract, RPC_ARGS, TEXT_ARGS };
