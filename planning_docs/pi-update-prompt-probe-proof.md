# T3 Pi version probe: executed source proof

Node 24.22.3 executed TypeScript extracted from T3 [v0.1.9, `24e77473ecf41bc1f7142529c7911c1c1aae1d76`](https://github.com/pingdotgg/t3code/tree/24e77473ecf41bc1f7142529c7911c1c1aae1d76) and [v0.1.13, `bc0f04da94f64b5e487c598761a43b4cf06b2ac9`](https://github.com/pingdotgg/t3code/tree/bc0f04da94f64b5e487c598761a43b4cf06b2ac9). Downloads were public pinned GitHub source; no package registry queries, credentials, install, updater, browser or live T3. Execution cwd, HOME and XDG directories were under a fresh `/tmp` directory outside the checkout.

## Results

`Pass` means **reaches launch-argument validation** in the actual Pi status source, not a healthy RPC session. `error` is the pre-discovery probe status. The advisory discriminator is calculated independently; its `current` means at or above the supplied latest, not provider health or an exact version match. Warm and cold rows supply an already-resolved latest (cache mechanics not run).

| Reply (`--version`) | Parsed | Probe v0.1.9 / v0.1.13 (no policy) | Latest `1.6.0` | Latest `1.7.0` | Cold `null` | Warm `1.7.0` |
| --- | --- | --- | --- | --- | --- | --- |
| Existing synthetic **and real CLI** `1.5.2\nomp-t3 1.5.2 (Pi-compatible shim)\n` | `1.5.2` | pass / pass | behind_latest | behind_latest | unknown | behind_latest |
| Synthetic manual token `9999.0.0\nomp-t3 1.5.2 (synthetic)\n` | `9999.0.0` | pass / pass | current | current | unknown | current |
| No version token; exit 0 | null | error / error | unknown | unknown | unknown | unknown |
| `Pi v1.5.2-99+build\nnotice 8.0.0\n`, stderr `9.0.0` | `1.5.2` | pass / pass | behind_latest | behind_latest | unknown | behind_latest |
| No stdout token; stderr `Pi v1.6.0` | `1.6.0` | pass / pass | current | behind_latest | unknown | behind_latest |
| High token; exit 2 | null | error / error | unknown | unknown | unknown | unknown |
| `0.80.4` | `0.80.4` | error / pass | behind_latest | behind_latest | unknown | behind_latest |
| `0.80.5` | `0.80.5` | pass / pass | behind_latest | behind_latest | unknown | behind_latest |

Both comparators distinguished `1.5.2-99 < 1.5.2` directly; both probe parsers dropped the suffix, so it cannot change the probe's advisory relative to plain `1.5.2`. Manual-only capability (`update: null`) still gave `behind_latest` plus the exact message `Version 1.7.0 is out. Update it with the app or tool that installed it.` The warm `1.7.0` case has the same result as the online `1.7.0` case once passed to this discriminator.

### v0.1.13 compatibility variations

The pinned [server manifest](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/apps/server/package.json) says `0.1.12`; the release tag says `0.1.13`. The probe tested the resolver's actual source default and explicit `0.1.13`; both gave the following for `9999.0.0`. Policy fixtures target `pi` and `>=0.1.12 <0.2.0` unless noted. They are representative inputs, not assertions about shipped/live host policy.

| Policy fixture | Resolver status | Version gate |
| --- | --- | --- |
| No policy / broken rule only for host `<0.1.12` | no advisory | pass |
| `>=0.80.5 <2.0.0` supported, no other range | unknown | pass |
| `>=2.0.0` unsupported | unsupported | pass |
| `>=2.0.0` graceful | graceful | pass |
| `>=2.0.0` broken | broken | **error** |
| `>=0.80.5` supported | supported | pass |
| `>=0.80.5` supported **before** `>=2.0.0` broken | supported (first matching range) | pass |

The broken high-token row returned `Pi 9999.0.0 does not work with this T3 Code release. Update Pi to a newer version, then retry.` in the gate, despite the independent discriminator being `current` for `1.7.0`. An exact `=1.5.2` broken range also blocked the baseline. Bounded support rated `1.5.2` supported and direct `1.5.2-99` unknown, but the normal parser passes `1.5.2` to the resolver. A high token only suppresses `behind_latest` for the tested releases and is not a compatibility guarantee.

## Run the final real binary

Full scratch harness retained at `/tmp/pi-update-probe.0b8LWQDI`. From the checkout, Node 24 on PATH:

```sh
sh /tmp/pi-update-probe.0b8LWQDI/run.sh "$PWD/bin/omp-t3" 1.5.2
# For a different reviewed contract, supply its expected parsed token and statuses:
sh /tmp/pi-update-probe.0b8LWQDI/run.sh "$PWD/bin/omp-t3" "$EXPECTED_TOKEN" \
  current/current/unknown/current
```

The first command passed with baseline stdout exactly as above, exit 0, no signal, empty stderr. The second is a command template for I/F, not an observed final implementation. Slash order: `1.6.0/1.7.0/cold-null/warm-1.7.0`. Omit arguments for synthetic fixtures only. The runner invokes the actual JS entrypoint with `process.execPath`, exactly `--version`, and a 5-second timeout; it checks real stdout via the upstream parsers, checks the no-policy gate, and asserts all four advisory results. No stdout reconstruction or command substitution. `env -i` sets scratch HOME/XDG/TMP, `MISE_OFFLINE=1`, and `PATH=/nonexistent` during execution. Neither npm nor OMP is required. This is not a kernel network sandbox; the isolated T3 snippets perform no lookup and the baseline shim's `--version` branch has no registry call.

## Recreate the boundary check if scratch is gone

Run this setup in Bash from the checkout (requires `curl`, `sha256sum` and Node 24; exits on a mismatch). All fetched files and the extracted modules go into the new scratch directory. The downloaded GitHub bytes are the only network dependency; reuse the directory for subsequent tests. File names map to the commit IDs above.

```sh
# BEGIN RECREATE SETUP
set -eu
bin="$PWD/bin/omp-t3"
node=$(command -v node)
s=$(mktemp -d /tmp/pi-update-probe.XXXXXXXX)
cd "$s"
mkdir home config cache data state runtime tmp
clean() {
  env -i PATH="$1" HOME="$s/home" XDG_CONFIG_HOME="$s/config" XDG_CACHE_HOME="$s/cache" \
    XDG_DATA_HOME="$s/data" XDG_STATE_HOME="$s/state" XDG_RUNTIME_DIR="$s/runtime" \
    TMPDIR="$s/tmp" MISE_OFFLINE=1 "${@:2}"
}
fetch() {
  clean /usr/bin:/bin curl -qfsS --proto '=https' --max-time 20 \
    "https://raw.githubusercontent.com/pingdotgg/t3code/$1/$2" -o "$3"
}
for pair in '019 24e77473ecf41bc1f7142529c7911c1c1aae1d76' '013 bc0f04da94f64b5e487c598761a43b4cf06b2ac9'; do
  set -- $pair
  fetch "$2" packages/provider-core/src/server/snapshotProbe.ts "$1.snapshot.ts"
  fetch "$2" packages/provider-core/src/server/maintenanceResolver.ts "$1.advisory.ts"
  fetch "$2" packages/provider-pi/src/server/status.ts "$1.status.ts"
  fetch "$2" packages/shared/src/semver.ts "$1.semver.ts"
done
fetch "$2" apps/server/src/provider/providerCompatibility.ts 013.policy.ts
fetch "$2" packages/provider-core/src/server/compatibility.ts 013.compatibility.ts
fetch "$2" apps/server/package.json 013.server.json
clean /usr/bin:/bin sha256sum -c <<'HASHES'
1a8a762217bae41e83ff6c71dabe01ef93212b3635bf0e2e212281a8db8b7ae5  013.advisory.ts
4747e4e6f1186750c4c71281fb11ffe93373be57b61b6bba7d08d8eb740ffb59  013.compatibility.ts
6f3ca656669c3ae287b1bb85f9392ba6168b993c9dc86548957b7d28a729d16b  013.policy.ts
3fa0a669e1a8c100e157aea7c7cecc40b503182349f065c4ebacd67f1368ef16  013.semver.ts
17af2b835761199dc63550585af1e902774a6bf6cebb9abaefebe8083011497f  013.snapshot.ts
2fa411abc53cc3c13e61aa2c8f2e8cc90642671383a8e7db2b28d7bac05bd4e1  013.status.ts
ca6eba674b016c6c58295c2aae0d1c37af664fabcd67a5b80756aac6401ea191  019.advisory.ts
0d52a9c7b2dab89fe8d00e967b3db3669c66f8dcb7cc0ef1c7b07475a07dd1fc  019.semver.ts
8728185774f23d1185e728c967c5758cd0a44d80e82724750863a25ed1e2bc13  019.snapshot.ts
9f1296f7692cee64a09451b82bfd6eb696ddcd5254e6e31a28c257287adecd43  019.status.ts
b9f76cf1c7eb6919f7098e6c3a876448d57c51481effa89007bb3b78e766c344  013.server.json
HASHES
# END RECREATE SETUP
```

In the same Bash shell, the minimal offline real-output check below runs the two actual parser/discriminator pairs, not the broad fixture suite. Change the expected parsed token and advisory statuses only for the chosen reviewed contract. The exact cuts are the same as the full scratch harness.

```sh
# BEGIN RECREATE SMOKE
clean /nonexistent "$node" --input-type=module - "$bin" <<'JS'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync as read, writeFileSync as write } from 'node:fs';
const result = spawnSync(process.execPath, [process.argv[2], '--version'], { encoding: 'utf8', timeout: 5000 });
assert.ifError(result.error);
assert.equal(result.signal, null);
assert.equal(result.status, 0, result.stderr);
assert.equal(result.stderr, '');
console.log(JSON.stringify(result.stdout));
function cut(file, from, to) {
  const text = read(file, 'utf8');
  const start = text.indexOf(from), end = text.indexOf(to, start + from.length);
  assert(start >= 0 && end > start && text.indexOf(from, start + from.length) < 0, file);
  return text.slice(start, end);
}
for (const id of ['019', '013']) {
  write(`${id}.smoke.mts`, [
    read(`${id}.semver.ts`, 'utf8'),
    cut(`${id}.snapshot.ts`, 'export function parseGenericCliVersion(', 'export function providerModelsFromSettings('),
    cut(`${id}.advisory.ts`, 'function manualUpdateMessage(', 'export function createProviderVersionAdvisory('),
    'export { deriveVersionAdvisory };',
  ].join('\n'));
  const m = await import(`./${id}.smoke.mts`);
  const currentVersion = m.parseCliVersionResult({ ...result, code: result.status });
  assert.equal(currentVersion, '1.5.2');
  const statuses = ['1.6.0', '1.7.0', null, '1.7.0'].map(latestVersion =>
    m.deriveVersionAdvisory({ currentVersion, latestVersion, capabilities: { update: null } }).status);
  assert.deepEqual(statuses, ['behind_latest', 'behind_latest', 'unknown', 'behind_latest']);
  console.log(id, currentVersion, statuses.join('/'));
}
JS
# END RECREATE SMOKE
```

To recreate the extended gate/policy check, append to each extracted module the verbatim `status.ts` slice starting at `  const versionOutput = versionResult.success.value;` and ending immediately before `  const resolvedLaunchArgs =`, wrapped in `function* gate(versionResult, compatibility)`. Scaffolding: feed `{ success: { value: { stdout, stderr, code } } }`; set `piSettings.enabled = true`, empty fallback models, unused presentation/time, and `buildServerProvider = draft => draft.probe`; return a pass marker after the slice. For `019`, include the `MINIMUM_PI_VERSION` declaration from that file. For `013`, include `compilePattern` (through before `const Policy =`), `resolveProviderCompatibility` (through before `/** The one refusal`), and `brokenVersionDetail` (through EOF), provide the verified manifest as `packageJson` and use `ProviderDriverKind = { make: driver => driver }`. Supply a generator for `compatibility` that returns the resolver's advisory, resolve with host default and explicit `0.1.13`, and call `gate(...).next()`. Use the fixture tables above for assertions. No source function or gate condition needs reimplementation.

## Limits

The full spike ran the actual pinned parser, semver module, advisory discriminator/manual text, compatibility resolver/range matcher/refusal helper, and pre-discovery version gate with synthetic process results and policies. It did **not** run the surrounding Effect process/timeout lifecycle, schema decoding, host policy distribution, maintenance discovery or actual registry/cache, model discovery/RPC/auth, command dispatch, or UI. Passing the gate is necessary, not sufficient, for AC3; normal RPC/manual updates need independent implementation checks. `behind_latest` alone is not proof of a notification or one-click action under a particular host policy or installation.
