'use strict';

// Optional real-OMP regression. Only the model and the human's replies are
// fixtures; bin/omp-t3, the registered native ask tool and its RPC UI are real.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { resolveOmpPath } = require('../src/cli');

const html = '<form><p>保留 <code>master</code>。不会改远端。</p><fieldset><legend>怎么清理？</legend>' +
  '<label><input type="radio" name="cleanup" value="all" checked>清掉两个本地分支</label>' +
  '<label><input type="radio" name="cleanup" value="keep">保留分支</label></fieldset>' +
  '<fieldset><legend>保留哪些记录？</legend><label><input type="checkbox" name="logs" value="a" checked>甲</label>' +
  '<label><input type="checkbox" name="logs" value="b">乙</label></fieldset>' +
  '<label>负责人<input name="owner" placeholder="姓名"></label><label>备注<textarea name="note">草稿</textarea></label></form>';

async function main(cancel) {
  const omp = resolveOmpPath();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-ask-'));
  const agent = path.join(home, '.omp', 'agent');
  let child, exit;
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    const request = body ? JSON.parse(body) : {};
    if (!request.stream) {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(req.method === 'GET' ? { data: [{ id: 'mock' }] } :
        { choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] }));
      return;
    }
    const chunk = (delta, finish_reason) => 'data: ' + JSON.stringify({ id: 'mock', model: 'mock',
      object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] }) + '\n\n';
    const first = request.messages.some(m => m.role === 'user' && JSON.stringify(m.content).includes('Ask the question.')) &&
      !request.messages.some(m => m.role === 'tool');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(chunk(first ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call-ask', type: 'function',
      function: { name: 'ask', arguments: JSON.stringify({ html }) } }] } : { role: 'assistant', content: 'Done' }, null) +
      chunk({}, first ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n');
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    fs.mkdirSync(agent, { recursive: true });
    fs.writeFileSync(path.join(agent, 'models.yml'), `providers:\n  fixture:\n    baseUrl: http://127.0.0.1:${server.address().port}/v1\n    api: openai-completions\n    apiKey: mock\n    models:\n      - id: mock\n        name: Mock\n        contextWindow: 128000\n        maxTokens: 4000\n`);
    child = spawn(process.execPath, [require.resolve('../bin/omp-t3'), '--mode', 'rpc', '--no-session', '--no-extensions',
      '--no-ui', '--provider', 'fixture', '--model', 'mock', '--tools', 'ask'], { cwd: home,
      env: { HOME: home, XDG_STATE_HOME: path.join(home, 'state'), XDG_CACHE_HOME: path.join(home, 'cache'),
        PATH: `${path.dirname(process.execPath)}${path.delimiter}/usr/bin:/bin`, OMP_PATH: omp,
        NO_PROXY: '127.0.0.1', HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1' },
      stdio: ['pipe', 'pipe', 'pipe'] });
    exit = once(child, 'close');
    let stderr = '', step = 0, result, aborted = false;
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => child.kill('SIGTERM'), 15000);
    const send = frame => child.stdin.write(JSON.stringify(frame) + '\n');
    try {
      for await (const line of readline.createInterface({ input: child.stdout })) {
        const frame = JSON.parse(line);
        if (frame.type === 'response' && frame.success === false) assert.fail(`${frame.command}: ${frame.error}`);
        if (frame.type === 'extension_error') assert.fail(frame.error);
        if (frame.type === 'message_end' && frame.message?.errorMessage) {
          if (cancel && step === 2 && frame.message.stopReason === 'aborted') aborted = true;
          else assert.fail(`${frame.message.stopReason}: ${frame.message.errorMessage}`);
        }
        if (frame.type === 'ready') send({ type: 'prompt', id: 'fixture', message: 'Ask the question.' });
        if (frame.type === 'extension_ui_request') {
          if (frame.method === 'form') assert.fail('T3 cannot display an HTML form request');
          if (!['input', 'select', 'editor'].includes(frame.method)) continue;
          if (cancel) {
            assert.equal(frame.method, 'select');
            assert.match(frame.title, /怎么清理？/);
            if (step++ === 0) send({ type: 'extension_ui_response', id: frame.id, value: 'not a listed option' });
            else {
              assert.equal(step, 2);
              assert.match(frame.title, /Choose a listed option/);
              send({ type: 'extension_ui_response', id: frame.id, cancelled: true });
            }
            continue;
          }
          let value;
          switch (step++) {
            case 0:
              assert.equal(frame.method, 'select');
              assert.match(frame.title, /保留 master。不会改远端。/);
              assert.match(frame.title, /怎么清理？/);
              assert.deepEqual(frame.options.slice(0, 2), ['清掉两个本地分支', '保留分支']);
              value = '保留分支'; break;
            case 1:
              assert.match(frame.title, /保留哪些记录？/);
              assert.deepEqual(frame.options.slice(0, 2), ['[x] 甲', '[ ] 乙']);
              value = '[ ] 乙'; break;
            case 2:
              assert.deepEqual(frame.options.slice(0, 2), ['[x] 甲', '[x] 乙']);
              value = frame.options.find(row => row.includes('Done selecting'));
              assert.ok(value); break;
            case 3:
              assert.equal(frame.method, 'input'); assert.match(frame.title, /负责人/);
              value = '测试'; break;
            case 4:
              assert.equal(frame.method, 'editor'); assert.match(frame.title, /备注/); assert.equal(frame.prefill, '草稿');
              value = '不删除'; break;
            default: assert.fail(`unexpected ${frame.method} prompt: ${frame.title}`);
          }
          send({ type: 'extension_ui_response', id: frame.id, value });
        }
        if (frame.type === 'tool_execution_end' && frame.toolName === 'ask') {
          assert.equal(frame.isError, cancel, JSON.stringify(frame.result));
          const text = frame.result.content.find(c => c.type === 'text').text;
          if (cancel) assert.doesNotMatch(text, /User answers/);
          else result = JSON.parse(text.slice(text.indexOf('{')));
        }
        if (frame.type === 'agent_settled') break;
      }
      if (cancel) {
        assert.equal(aborted, true, 'OMP must end the cancelled turn instead of answering it');
        assert.equal(step, 2);
        console.log('PASS: an unlisted answer requested a new selection; cancelling did not submit the checked default.');
      } else {
        assert.deepEqual(result, { cleanup: 'keep', logs: ['a', 'b'], owner: '测试', note: '不删除' }, stderr);
        assert.equal(step, 5);
        console.log('PASS: native OMP ask → T3 select/input/editor → submitted form values (including nondefault radio and checkbox state).');
      }
    } finally { clearTimeout(timer); }
  } finally {
    if (child) { child.kill('SIGTERM'); await exit; }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(home, { recursive: true, force: true });
  }
}

main(false).then(() => main(true)).catch(err => { console.error(err); process.exitCode = 1; });
