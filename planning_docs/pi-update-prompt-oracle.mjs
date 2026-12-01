// Evidence-only; Node 24, no T3 install or dependencies. See pi-update-prompt-oracle.md.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const refs = {
  '019': '24e77473ecf41bc1f7142529c7911c1c1aae1d76',
  '013': 'bc0f04da94f64b5e487c598761a43b4cf06b2ac9',
};
// Paths and SHA-256 of raw GitHub bytes; columns are v0.1.9 then v0.1.13.
const pinned = [
  ['snapshot.ts', 'packages/provider-core/src/server/snapshotProbe.ts',
    '8728185774f23d1185e728c967c5758cd0a44d80e82724750863a25ed1e2bc13', '17af2b835761199dc63550585af1e902774a6bf6cebb9abaefebe8083011497f'],
  ['advisory.ts', 'packages/provider-core/src/server/maintenanceResolver.ts',
    'ca6eba674b016c6c58295c2aae0d1c37af664fabcd67a5b80756aac6401ea191', '1a8a762217bae41e83ff6c71dabe01ef93212b3635bf0e2e212281a8db8b7ae5'],
  ['status.ts', 'packages/provider-pi/src/server/status.ts',
    '9f1296f7692cee64a09451b82bfd6eb696ddcd5254e6e31a28c257287adecd43', '2fa411abc53cc3c13e61aa2c8f2e8cc90642671383a8e7db2b28d7bac05bd4e1'],
  ['semver.ts', 'packages/shared/src/semver.ts',
    '0d52a9c7b2dab89fe8d00e967b3db3669c66f8dcb7cc0ef1c7b07475a07dd1fc', '3fa0a669e1a8c100e157aea7c7cecc40b503182349f065c4ebacd67f1368ef16'],
  ['ui.ts', 'apps/web/src/components/ProviderUpdateLaunchNotification.logic.ts',
    'de8e1ebb7924db22633bd4a25a79c5c0e6fe357fac4df8db7a471411c5282137', '7620e9ec721c2f69687271a71e53194bb40da472023db414cf3b0ca4d4e0277f'],
  ['instance.ts', 'packages/contracts/src/providerInstance.ts',
    'ade67de404651ff6c5373ba1b0359f598c06d49f5e4de2aa77ebf396ab91233a', 'ade67de404651ff6c5373ba1b0359f598c06d49f5e4de2aa77ebf396ab91233a'],
  ['driver.ts', 'packages/provider-pi/src/server/driver.ts',
    '6969e802cd5fba5c7b9b3729941d3be706e373b10eb229bb2990a3ecfa8b0439', '16056d8304bf7d81101db3aa3efcc266aa76b1c2e9843e97853c3b7e11e59d6d'],
  ['policy.ts', 'apps/server/src/provider/providerCompatibility.ts', null,
    '6f3ca656669c3ae287b1bb85f9392ba6168b993c9dc86548957b7d28a729d16b'],
  ['compatibility.ts', 'packages/provider-core/src/server/compatibility.ts', null,
    '4747e4e6f1186750c4c71281fb11ffe93373be57b61b6bba7d08d8eb740ffb59'],
  ['manifest.json', 'apps/server/src/provider/model-manifest.json', null,
    '104cb0f94ccf7f5f9b6ad0bffdebfaef38ec6f3e1ab5818705b77a82f5882ed3'],
  ['server.json', 'apps/server/package.json', null,
    'b9f76cf1c7eb6919f7098e6c3a876448d57c51481effa89007bb3b78e766c344'],
];

const [mode, dir, bin, ...extra] = process.argv.slice(2);
assert(dir && !extra.length && (mode === '--cli' ? bin : !bin && ['--prepare', '--synthetic'].includes(mode)),
  'usage: node replay.mjs --prepare|--synthetic SCRATCH, or --cli SCRATCH /path/to/bin/omp-t3');
const sourceDir = resolve(dir);
const source = {};
function run(executable, args, cwd, env, timeout, encoding = 'utf8') {
  const result = spawnSync(executable, args, { cwd, env, timeout, killSignal: 'SIGKILL', encoding });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr.length, 0, String(result.stderr));
  return result.stdout;
}
for (const [file, path, ...hashes] of pinned) {
  for (const [index, id] of ['019', '013'].entries()) {
    const expected = hashes[index];
    if (!expected) continue;
    const name = `${id}.${file}`;
    const local = join(sourceDir, name);
    const bytes = mode === '--prepare'
      ? run('curl', ['-qfsS', '--proto', '=https', '--max-time', '20',
        `https://raw.githubusercontent.com/pingdotgg/t3code/${refs[id]}/${path}`], sourceDir,
        { PATH: '/usr/bin:/bin' }, 21_000, 'buffer')
      : readFileSync(local);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name);
    if (mode === '--prepare') writeFileSync(local, bytes, { flag: 'wx' });
    else source[name] = bytes.toString('utf8');
  }
}
if (mode === '--prepare') {
  console.log('Prepared 18 integrity-checked files; replay requires no network.');
  process.exit(0);
}

function cut(text, from, to) {
  const start = text.indexOf(from);
  const end = to === undefined ? text.length : text.indexOf(to, start + from.length);
  assert(start >= 0 && end > start && text.indexOf(from, start + from.length) < 0, from);
  return text.slice(start, end);
}
function line(text, from) { return cut(text, from, '\n'); }
function oracle(id) {
  const get = (name) => source[`${id}.${name}`];
  const advisory = get('advisory.ts');
  const status = get('status.ts');
  const ui = get('ui.ts');
  const policy = get('policy.ts');
  return [
    get('semver.ts'),
    cut(get('snapshot.ts'), 'export function parseGenericCliVersion(', 'export function providerModelsFromSettings('),
    'const ProviderDriverKind = { make: (driver) => driver }; const ProviderInstanceId = ProviderDriverKind;',
    cut(get('instance.ts'), 'export const defaultInstanceIdForDriver ='),
    cut(get('driver.ts'), 'const DRIVER_KIND =', 'export type PiDriverEnv'),
    'function makePackageManagedProviderMaintenanceResolver(definition) { return definition; }',
    'export const packageName = UPDATE.npmPackageName;',
    line(advisory, 'const PROVIDER_UPDATE_ACTION_TOAST_MESSAGE ='),
    cut(advisory, 'function quoteShellWord(', 'export function makeManualOnlyProviderMaintenanceCapabilities('),
    cut(advisory, 'function manualUpdateMessage(', 'const fetchNpmLatestVersion ='),
    cut(ui, 'function chooseRepresentativeProvider(', 'function getProviderUpdatedTitle('),
    cut(ui, 'export function isProviderUpdateCandidate(', 'function formatProviderList('),
    id === '019' ? line(status, 'export const MINIMUM_PI_VERSION =') : [
      `const packageJson = ${get('server.json')};`,
      cut(policy, 'const compilePattern =', 'const Policy ='),
      cut(policy, 'export function resolveProviderCompatibility(', '/** The one refusal'),
      cut(policy, 'export function applyProviderCompatibility('),
      cut(get('compatibility.ts'), 'export function brokenVersionDetail('),
    ].join('\n'),
    `export function* gate(versionResult, compatibility) {
      const checkedAt = undefined, fallbackModels = [], PI_PRESENTATION = undefined;
      const piSettings = { enabled: true }, buildServerProvider = (draft) => draft.probe;
      ${cut(status, '  const versionOutput = versionResult.success.value;', '  const resolvedLaunchArgs =')}
      return { status: 'pass', version, installed: true };
    }`,
  ].join('\n');
}

const marker = '9999.0.0';
const baseline = '1.5.2';
const optIn = 'OMPT3_SUPPRESS_PI_UPDATE_NOTICE';
const reply = (stdout, code = 0, stderr = '') => ({ stdout, code, stderr });
const scratch = mkdtempSync(join(sourceDir, 'run-'));
try {
  const outputs = mode === '--synthetic'
    ? [reply(`${baseline}\nomp-t3 ${baseline} (Pi-compatible shim)\n`),
       reply(`${marker}\nomp-t3 ${baseline} (synthetic probe token; manual updates)\n`)]
    : [false, true].map((enabled) => {
      const cwd = join(scratch, enabled ? 'opt-in' : 'default');
      mkdirSync(cwd);
      const env = { PATH: join(cwd, 'empty-path'), MISE_OFFLINE: '1' };
      for (const key of ['HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME',
        'XDG_STATE_HOME', 'XDG_RUNTIME_DIR', 'TMPDIR']) {
        env[key] = join(cwd, key);
        mkdirSync(env[key]);
      }
      if (enabled) env[optIn] = '1';
      return reply(run(process.execPath, [resolve(bin), '--version'], cwd, env, 5_000));
    });
  console.log(`${mode.slice(2)} replies: ${JSON.stringify(outputs.map(({ stdout }) => stdout))}`);
  const bundled = JSON.parse(source['013.manifest.json']).compatibility;
  for (const [id] of Object.entries(refs)) {
    const module = join(scratch, `${id}.mts`);
    writeFileSync(module, oracle(id));
    const m = await import(pathToFileURL(module));
    const activePolicy = id === '013' ? bundled : undefined;
    const gate = (output, policies = activePolicy) => {
      const result = m.gate({ success: { value: output } }, function* (driver, version) {
        return m.resolveProviderCompatibility(policies, driver, version);
      }).next();
      assert(result.done);
      return result.value;
    };
    const siblingId = m.defaultInstanceIdForDriver('pi');
    const manual = { provider: 'pi', packageName: m.packageName, update: null };
    // Ownership is supplied at the capabilities boundary, not discovered on this host.
    const managed = m.makeProviderMaintenanceCapabilities({
      provider: 'pi', packageName: m.packageName, platform: 'linux', updateExecutable: 'npm',
      updateArgs: ['install', '-g', '--prefix', '/fixture/npm', `--allow-scripts=${m.packageName}`, `${m.packageName}@latest`],
      updateLockKey: 'npm-global:/fixture/npm',
    });
    const snapshot = (instanceId, version, latestVersion, maintenanceCapabilities, policy = activePolicy) => {
      const versionAdvisory = m.createProviderVersionAdvisory({ driver: 'pi', currentVersion: version, latestVersion, maintenanceCapabilities });
      const row = { driver: 'pi', instanceId, enabled: true, installed: true, version, versionAdvisory };
      return m.applyProviderCompatibility ? m.applyProviderCompatibility(row, policy, bundled) : row;
    };
    const latests = ['1.6.0', '1.7.0', null, '1.7.0', marker, '9999.0.1'];
    const behind = 'behind_latest';
    const versions = outputs.map((output) => m.parseCliVersionResult(output));
    assert.deepEqual(versions, [baseline, marker]);
    for (const [i, token] of versions.entries()) {
      const observedGate = gate(outputs[i]);
      assert.deepEqual(observedGate, { status: 'pass', version: token, installed: true });
      const rows = latests.map((latest) => snapshot('shim', observedGate.version, latest, manual));
      const expected = i ? ['current', 'current', 'unknown', 'current', 'current', behind]
        : [behind, behind, 'unknown', behind, behind, behind];
      assert.deepEqual(rows.map((row) => row.versionAdvisory.status), expected);
      assert.deepEqual(rows.map(m.isProviderUpdateCandidate), expected.map((value) => value === behind));
      assert(rows.every((row) => !m.isProviderSettingsUpdateCandidate(row)));
      console.log(`v0.1.${id === '019' ? '9' : '13'} ${token} pass: ${expected.join('/')} [candidates ${rows.map((row) => Number(m.isProviderUpdateCandidate(row))).join('')}]`);
    }
    assert.equal(gate(reply('no token')).status, 'error');
    assert.equal(gate(reply(marker, 2)).status, 'error');
    assert.equal(gate(reply('0.80.4'), []).status, id === '019' ? 'error' : 'pass');
    assert.equal(gate(reply('0.80.5'), []).status, 'pass');

    const latest = '1.7.0';
    const siblingProbe = gate(reply('1.6.0\n'));
    assert.equal(siblingProbe.status, 'pass');
    const genuine = () => snapshot(siblingId, siblingProbe.version, latest, managed);
    const [before, after] = versions.map((token) => [snapshot('shim', token, latest, manual), genuine()]);
    const npmTarget = '@earendil-works/pi-coding-agent';
    const command = `npm install -g --prefix /fixture/npm --allow-scripts=${npmTarget} ${npmTarget}@latest`;
    assert.deepEqual(before[1].versionAdvisory, after[1].versionAdvisory);
    assert.equal(before[1].versionAdvisory.status, behind);
    for (const rows of [before, after]) {
      assert.equal(rows[1].versionAdvisory.updateCommand, command);
      assert.equal(m.makeTargetedProviderUpdateAction(managed, latest).args.at(-1), `${npmTarget}@${latest}`);
      assert(m.isProviderSettingsUpdateCandidate(rows[1]));
      assert.deepEqual(m.collectProviderUpdateCandidates(rows).map((row) => row.instanceId), [siblingId]);
    }
    const aggregate = (rows) => m.collectProviderUpdateCandidates(rows)
      .filter((candidate) => m.canOneClickUpdateProviderCandidate(candidate, rows));
    assert.deepEqual(aggregate(before), []);
    assert.deepEqual(aggregate(after), [after[1]]);
    console.log(`  sibling: ${behind}, ${command}; aggregate one-click none -> ${siblingId}`);
    if (id !== '013') continue;

    for (const hostVersion of [undefined, '0.1.13']) {
      for (const version of [baseline, marker]) {
        assert.equal(m.resolveProviderCompatibility(bundled, 'pi', version, hostVersion).status, 'supported');
      }
    }
    const withBroken = (version) => [{ driver: 'pi', t3CodeRange: '>=0.1.12 <0.2.0', ranges: [
      { range: `=${version}`, status: 'broken' }, { range: '>=0.84.3', status: 'supported' },
    ] }];
    for (const [i, broken] of [baseline, marker].entries()) {
      const policies = withBroken(broken);
      const refused = gate(outputs[i], policies);
      const accepted = gate(outputs[1 - i], policies);
      assert.equal(m.resolveProviderCompatibility(policies, 'pi', broken).status, 'broken');
      assert.equal(refused.status, 'error');
      assert.equal(refused.message, `Pi ${broken} does not work with this T3 Code release. Update Pi to a newer version, then retry.`);
      assert.equal(accepted.status, 'pass');
      assert.equal(m.resolveProviderCompatibility(policies, 'pi', accepted.version).status, 'supported');
      console.log(`  policy: ${broken} broken/refused; ${accepted.version} supported/pass`);
    }
    const blockedLatest = snapshot(siblingId, siblingProbe.version, latest, managed, withBroken(latest));
    assert.equal(blockedLatest.versionAdvisory.status, behind);
    assert.equal(blockedLatest.compatibilityAdvisory.latestVersionStatus, 'broken');
    assert(!m.isProviderUpdateCandidate(blockedLatest));
    assert(!m.isProviderSettingsUpdateCandidate(blockedLatest));
    console.log('  bundled policy: both supported; broken latest blocks both UI predicates');
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
