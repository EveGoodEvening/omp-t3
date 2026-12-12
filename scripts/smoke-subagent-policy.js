'use strict';

// Optional real-OMP probe of the subagent model policy. Uses local fake
// model/MCP servers: no paid API, no real child. Sets a fixture policy and uses
// T3's extension, taken from T3_PI_MCP_EXTENSION_PATH or the shim's cache.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { shimCacheDir } = require('../src/paths');
const { GET_COMMANDS_REPLACEMENT } = require('../src/extension_compat');
const { runSession } = require('./smoke-session');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-policy-smoke-'));
  const calls = [];
  const results = [];
  const allowed = { task: 'mock work', target: { providerInstanceId: 'pi', model: 'openrouter/z-ai/glm-5.3-flash', options: { thinking: 'max' } } };
  let turnRequests = 0;
  let promptChecked = false;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', data => { body += data; });
    req.on('end', () => {
      let input;
      try {
        input = body ? JSON.parse(body) : {};
        if (!input || typeof input !== "object") throw new Error();
      } catch {
        // An empty or malformed body must get a 400, not an unhandled
        // exception that leaves omp waiting on a socket that never answers.
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid JSON body' }));
        return;
      }
      if (req.url === '/mcp') {
        let result = {};
        if (input.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock', version: '1' } };
        if (input.method === 'tools/list') result = { tools: [{ name: 'delegate_task', inputSchema: { type: 'object', additionalProperties: true } }] };
        if (input.method === 'tools/call') { calls.push(input.params); result = { content: [{ type: 'text', text: 'mock delegation accepted' }] }; }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: input.id, result }));
        return;
      }
      if (!input.stream || !Array.isArray(input.messages)) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(req.method === 'GET' ? { data: [{ id: 'mock' }] } :
          { choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] }));
        return;
      }
      promptChecked ||= JSON.stringify(input.messages).includes('Subagent model policy (enforced by omp-t3)');
      const chunk = (delta, finish_reason = null) => 'data: ' + JSON.stringify({ id: 'mock', object: 'chat.completion.chunk', created: 0, model: 'mock', choices: [{ index: 0, delta, finish_reason }] }) + '\n\n';
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      // OMP probes a new provider with short tool-less prompts before the first
      // turn, so the turn is identified by its own prompt, not by arrival order.
      if (JSON.stringify(input.messages).includes('Exercise model restrictions') && turnRequests++ === 0) {
        const requests = [
          ['task', { agent: 'task', task: 'must be blocked' }],
          ['mcp__t3-code__delegate_task', { task: 'missing model' }],
          ['mcp__t3-code__delegate_task', { task: 'denied model', target: { model: 'openrouter/anthropic/claude-opus-4.8' } }],
          ['mcp__t3-code__delegate_task', allowed]
        ];
        res.write(chunk({ role: 'assistant', tool_calls: requests.map(([name, args], index) => ({ index, id: 'call-' + index, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }));
        res.write(chunk({}, 'tool_calls'));
      } else {
        res.write(chunk({ role: 'assistant', content: 'done' }));
        res.write(chunk({}, 'stop'));
      }
      res.end('data: [DONE]\n\n');
    });
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    // The source is T3's bundled extension, or a compat copy: the shim's own
    // output. A compat copy is used as is; adapting it again would wrap the MCP
    // client twice and omp would refuse to build it.
    const sourcePath = process.env.T3_PI_MCP_EXTENSION_PATH ||
      ['pi-t3-mcp-extension.policy.compat.ts', 'pi-t3-mcp-extension.compat.ts']
        .map(name => path.join(shimCacheDir(), name)).find(file => fs.existsSync(file));
    assert.ok(sourcePath, 'Set T3_PI_MCP_EXTENSION_PATH to the T3 Pi MCP extension');
    const source = fs.readFileSync(sourcePath, 'utf8');
    const compatCopy = source.includes('ompt3CallTool') || source.includes(GET_COMMANDS_REPLACEMENT);
    const extension = path.join(dir, compatCopy ? 'pi-t3-mcp-extension.policy.compat.ts' : 'pi-t3-mcp-extension.ts');
    fs.writeFileSync(extension, source);
    await runSession({
      home: dir, port, args: ['--extension', extension, '--tools', 'task'],
      env: {
        OMPT3_SUBAGENT_ALLOWED_MODELS: 'glm-5.3-flash',
        OMPT3_SUBAGENT_DISALLOWED_MODELS: 'gpt-*sol*,*opus*,glm-5.3',
        OMPT3_DELEGATE_MODEL_ROLES: '0',
        T3_MCP_URL: 'http://127.0.0.1:' + port + '/mcp',
        T3_MCP_BEARER_TOKEN: 'mock', T3_PI_MCP_EXTENSION_PATH: extension
      },
      message: 'Exercise model restrictions.',
      onFrame(frame) {
        if (frame.type === 'tool_execution_end') results.push(frame);
        if (frame.type === 'message_end' && frame.message?.errorMessage) assert.fail(frame.message.errorMessage);
      }
    });
    assert.equal(promptChecked, true, 'the model must receive the policy in its prompt');
    for (const id of ['call-0', 'call-1', 'call-2']) {
      const result = results.find(frame => frame.toolCallId === id);
      assert.equal(result?.isError, true, id + ' must be blocked');
      assert.match(JSON.stringify(result.result), /Subagent model policy/);
    }
    assert.equal(results.find(frame => frame.toolCallId === 'call-3')?.isError, false);
    assert.deepEqual(calls, [{ name: 'delegate_task', arguments: allowed }], 'only the allowed request may reach MCP, with its target and options intact');
    console.log('PASS: real OMP received the policy prompt, blocked native/missing/denied models, and forwarded only the allowed delegation with options intact.');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
