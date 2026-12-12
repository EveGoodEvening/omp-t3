'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setupSessionSymlink } = require('../src/symlink.js');
const { defaultAgentDbPath } = require('../src/extension_compat.js');
const {
  atomicWriteFileSync,
  ompAgentDir
} = require('../src/paths.js');

test('atomicWriteFileSync writes the target and leaves no temp file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-atomic-'));
  try {
    const file = path.join(dir, 'out.yml');
    atomicWriteFileSync(file, 'hello\n');
    assert.equal(fs.readFileSync(file, 'utf8'), 'hello\n');
    assert.deepEqual(fs.readdirSync(dir), ['out.yml'], 'no temp residue on success');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('atomicWriteFileSync cleans its temp file and leaves the target untouched on failure', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-atomic-'));
  try {
    const file = path.join(dir, 'out.yml');
    fs.writeFileSync(file, 'keep\n');
    assert.throws(() => atomicWriteFileSync(file, 42), TypeError, 'a non-string payload must fail loudly');
    assert.equal(fs.readFileSync(file, 'utf8'), 'keep\n');
    assert.deepEqual(fs.readdirSync(dir), ['out.yml'], 'no temp residue after failure');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ompAgentDir honors PI_CODING_AGENT_DIR and defaults to ~/.omp/agent', () => {
  const prev = process.env.PI_CODING_AGENT_DIR;
  try {
    process.env.PI_CODING_AGENT_DIR = path.join(os.tmpdir(), 'ompt3-custom-agent');
    assert.equal(ompAgentDir(), path.join(os.tmpdir(), 'ompt3-custom-agent'));
    process.env.PI_CODING_AGENT_DIR = 'ompt3-relative-agent';
    assert.equal(ompAgentDir(), path.resolve('ompt3-relative-agent'), 'a relative value is resolved, not passed through');
    assert.equal(defaultAgentDbPath(), path.resolve('ompt3-relative-agent/agent.db'));
    delete process.env.PI_CODING_AGENT_DIR;
    assert.equal(ompAgentDir(), path.join(os.homedir(), '.omp', 'agent'));
  } finally {
    if (prev === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = prev;
  }
});

test('Pi sessions at the configured directory need no link and are never overwritten', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-sessions-'));
  const old = { HOME: process.env.HOME, PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR };
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
  process.env.HOME = root;
  process.env.PI_CODING_AGENT_DIR = path.join(root, '.pi', 'agent');
  const original = path.join(ompAgentDir(), 'sessions');
  assert.equal(setupSessionSymlink(true).success, true);
  fs.writeFileSync(path.join(original, 'session'), 'keep');
  process.env.PI_CODING_AGENT_DIR = path.join(root, 'custom');
  assert.equal(setupSessionSymlink(true).success, false);
  assert.equal(fs.readFileSync(path.join(original, 'session'), 'utf8'), 'keep');
});
