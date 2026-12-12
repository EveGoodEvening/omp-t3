'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Use absolute paths in child argv, symlink targets and extension ledger keys.
function ompAgentDir() {
  return path.resolve(process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.omp', 'agent'));
}

function shimCacheDir() {
  return path.resolve(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'omp-t3');
}

// Callers create the parent directory and decide whether a failed write is fatal.
function atomicWriteFileSync(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (error) {
    if (error.code !== 'EEXIST') fs.rmSync(tmp, { force: true });
    throw error;
  }
}

module.exports = { atomicWriteFileSync, ompAgentDir, shimCacheDir };
