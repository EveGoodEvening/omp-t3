'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const pkg = require('../package.json');
const { shimVersionInfo } = require('../src/cli.js');

test('shimVersionInfo splits pi base from iteration counter', () => {
  const info = shimVersionInfo('1.3.0-1');
  assert.equal(info.piBase, '1.3.0');
  assert.equal(info.iteration, '1');
  assert.equal(info.full, '1.3.0-1');

  const plain = shimVersionInfo('1.3.0');
  assert.equal(plain.piBase, '1.3.0');
  assert.equal(plain.iteration, '0');

  // 4-segment and malformed versions are rejected (npm could never publish them)
  assert.equal(shimVersionInfo('1.3.0.1'), null);
  assert.equal(shimVersionInfo('banana'), null);
});

test('package version follows the <pi>-<iteration> scheme', () => {
  const info = shimVersionInfo();
  assert.ok(info, `package.json version "${pkg.version}" must match <pi>-<iter>`);
  const [major, minor, patch] = info.piBase.split('.').map(Number);
  // Gate floor: T3 requires >= 0.80.5
  assert.ok(
    major > 0 || minor > 80 || (minor === 80 && patch >= 5),
    'reported pi base must satisfy T3 MINIMUM_PI_VERSION 0.80.5'
  );
});

test('real-bin version probes are local and only literal 1 selects manual updates', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ompt3-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = {};
  const dirs = [
    'PATH', 'HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME',
    'XDG_DATA_HOME', 'XDG_RUNTIME_DIR', 'PI_CODING_AGENT_DIR', 'OMP_CODING_AGENT_DIR',
    'PI_CONFIG_DIR', 'OMP_CONFIG_DIR', 'TMPDIR'
  ];
  for (const key of dirs) {
    env[key] = path.join(root, key);
    fs.mkdirSync(env[key]);
  }
  const guard = path.join(root, 'guard.cjs');
  // Record attempts even if a future version probe catches a process error.
  fs.writeFileSync(guard, `
    const cp = require('node:child_process');
    const fs = require('node:fs');
    for (const method of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
      cp[method] = () => {
        fs.appendFileSync('unexpected-child-process', method + '\\n');
        throw new Error('Version probes must not launch a child process');
      };
    }
    require('node:module').syncBuiltinESMExports();
  `);
  const bin = path.resolve(__dirname, '../bin/omp-t3');
  const optIn = 'OMPT3_SUPPRESS_PI_UPDATE_NOTICE';
  const identity = `omp-t3 ${pkg.version} (Pi-compatible shim)`;
  const defaultOutput = `${pkg.version.split('-')[0]}\n${identity}\n`;
  for (const flag of ['--version', '-v']) {
    for (const value of [undefined, '', '0', 'true', '01', ' 1', '1 ', '1']) {
      const label = `${flag}, ${optIn}=${JSON.stringify(value)}`;
      const result = spawnSync(process.execPath, ['--require', guard, bin, flag], {
        env: value === undefined ? env : { ...env, [optIn]: value },
        cwd: root, encoding: 'utf8', timeout: 5000
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0, `${label}: ${result.stderr}`);
      assert.equal(result.stderr, '', label);
      if (value === '1') {
        const [token, shim, labelLine] = result.stdout.split('\n');
        assert.equal(token, '9999.0.0', label);
        assert.equal(shim, identity, label);
        assert.match(labelLine, /synthetic probe token for manual updates, not an installed, latest, or tested Pi or OMP version/);
      } else {
        assert.equal(result.stdout, defaultOutput, label);
      }
    }
  }
  assert.deepEqual(fs.readdirSync(root).sort(), [...dirs, 'guard.cjs'].sort(),
    'version probes must not launch dependencies or create files');
  for (const key of dirs) assert.deepEqual(fs.readdirSync(env[key]), [], key);
});
