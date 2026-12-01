# Pi update prompt: shim-side evidence and initial design draft

R2 evidence for [the goal ledger](pi-update-prompt-ledger.md), not a second tracker. Scope: the supplied `3cd9e31` starting checkout; source inspection only. No upstream T3 source was inspected here, no reported failure was rerun, and no CLI, tests, installation, update, registry request, or user credentials were used. JavaScript LSP lookup was attempted; no language server is installed/configured, so local references were inspected textually.

## Decision constraints and conditional recommendation

The coordinator relayed a user clarification during this investigation:

1. **No T3 fork.** Use an existing supported T3 interface/configuration or a shim-only change; do not patch T3 bundles, databases, or installed dependencies.
2. Prefer checking **the actual OMP installation**, but only if the release source/package **and** the offered update action can both be scoped to that provider and its real installation.
3. Otherwise, **no automatic update notice for this translated provider is acceptable**; the user will maintain OMP manually. Preserve genuine availability/compatibility diagnostics and independent shim updates.

Recommendation, conditional on R1's actual consumer evidence: use an existing provider-scoped OMP association if it meets all three conditions above; otherwise use a supported scoped advisory opt-out, or a shim identity that the existing consumer explicitly accepts as available but not upstream-Pi-update-managed. Prefer the route needing no network lookup or cache. Do not select a token, flag, metadata field, or output channel until R1 establishes that the real consumer recognizes it.

A fixed Pi compatibility number, repeatedly bumped package version, OMP's larger version number presented as Pi, or a fetched “latest Pi” number is not the recommended fallback. Those confuse three independent things: installed implementation identity, tested protocol compatibility, and newest upstream release. If neither scoped suppression nor an available/non-Pi identity is supported, record that concrete contract limitation; the no-fork constraint does not authorize fabricated versions or hiding real provider failures.

## 1. Local evidence

### 1.1 Exact CLI surfaces

| Surface | Current source behavior | Evidence |
| --- | --- | --- |
| `--version`, `-v` | Local `version` action when the entire argument list contains one or two entries and includes either flag. `shimVersionInfo()` splits `package.json.version`, prints its three-component base, then the full shim identity, exits 0; invalid package version exits 1. | `src/cli.js:62–76,246–263`; `bin/omp-t3:20–33` |
| Version parsing | Only `X.Y.Z` or `X.Y.Z-N` with numeric `N` is accepted. Returns `{piBase, iteration, full}`; plain versions have iteration `'0'`. This is not a general semver parser. | `src/cli.js:259–263`; `test/cli_version.test.js:8–21` |
| `update`, `update --self` | Only an initial `update` selects this branch, before helper parsing. `--self` is recorded but does not choose a different target. Default is successful guidance/no-op, never forwarded to OMP. | `src/cli.js:47–60`; `bin/omp-t3:82–92`; `src/updater.js:123–149` |
| `update --yes`, `update --self --yes` | Explicit opt-in runs the detected **shim** package manager; checkout stays advisory. npm/Brew failures propagate. It does not update OMP. | `src/updater.js:104–108,131–168`; `test/updater.test.js:91–138` |
| `--check` | Resolves actual OMP; invokes its literal executable with `['--version']` (4 s timeout) and `['models','--json']` (8 s timeout), reports failures, checks/creates session links, reports shim update channel and extension deferral state. Not a read-only command on a real HOME. | `bin/omp-t3:100–173`; `src/model_catalog.js:43–54`; `test/check-shell.test.js:10–46` |
| RPC | Defaults to `--mode rpc-ui`, rewrites split/equal `--mode`, consumes Pi's `--offline`, preserves `--no-session` and other arguments, then starts the ordinary proxy. The offline flag is compatibility handling, not network isolation. | `src/cli.js:78–144`; `bin/omp-t3:176–190`; `README.md:302–308` |

`package.json:2–7` identifies **`omp-t3` version `1.5.2`**, executable `bin/omp-t3`. Source-derived expected stdout for `--version` or `-v` is **[INFERENCE; not executed here]**:

```text
1.5.2
omp-t3 1.5.2 (Pi-compatible shim)
```

Both lines end in LF. This is not an OMP version query. There is no latest-Pi lookup in this branch and no version cache to invalidate. The bin imports other modules before dispatch, however: `src/extension_compat.js:35` eagerly imports `node:sqlite`. Do not promise empty stderr, universal Node-runtime support, or success despite module-loading errors based only on the printing branch. Any existing runtime support mismatch is distinct from this notification task.

Important argv boundary: three or more arguments containing `--version` are **not** recognized as the standalone version helper; an initial `update` always wins. R1 must provide the real probe argv, including configured extra arguments, rather than assuming every occurrence of `--version` reaches this branch. T3 should point to the executable, not to `node` alone: a probe of `node --version` diagnoses Node, not the shim.

### 1.2 What the current version tests actually establish

- `test/cli_version.test.js:8–31` tests only `shimVersionInfo()` and a numeric minimum check described as T3's `0.80.5` floor. It does **not** execute the bin, consume stdout/stderr, call a real T3 parser, test latest-release advisories, or exercise symlinks.
- `test/cli.test.js:54–79` pins helper and update action selection; `:13–51,83–92` pins mode/discovery/session forwarding. It does not prove the downstream notification disappears.
- `Formula/omp-t3.rb:15–17` requires `omp-t3` to remain in `--version` stdout. Removing the human identity line affects this consumer even if T3 accepts the result.
- `test/doctor.test.js:37–45,77–100` pins real OMP/shim identities and OMP rollback guidance. It does not read the shim's Pi-compatibility version line.

### 1.3 Release/docs evidence, not proof of today's T3 parser

- `RELEASE_NOTES-v1.5.2.md:3–17` explicitly describes bumping the base to upstream `@earendil-works/pi-coding-agent` **1.5.2** to avoid update prompts. `README.md:336–342` repeats this release-coupling policy. That documents the previous remedy, not a future-proof contract.
- `RELEASE_NOTES-v1.5.0.md:8–12,69–71` records a previous Pi base bump and the same two-line output. Historical successful verification does not establish current T3 behavior.
- `README.md:193,297` and `specs/001-omp-t3-translator/contracts/cli-contract.md:32,42–48` claim first-semver-token parsing, minimum `0.80.5`, and package-derived offline reporting; the older contract also claims a four-second probe timeout. **R1 must verify each relevant claim against the actual T3 revision.** Several adjacent historical contracts describe superseded model-cache/prewarm behavior, so comments/specifications are not authoritative consumer code.
- `specs/002-bridge-ux-parity/research.md:15–21` records T3 **0.1.2** maintenance as the configured binary plus `update --self`, workspace cwd, captured output/exit/timeout, failure warning only. This explains the existing no-op, not the current release-advisory algorithm.
- `Formula/omp-t3.rb:4–12` points to the upstream shim `1.5.2` npm tarball and installs a bin symlink. `package.json:9–14` publishes `bin`, `src`, `assets`, and `README.md`; planning/spec files are not a deployed user guide. No release/version/formula bump is necessary merely to choose a design.

## 2. Installation and identity are different axes

There are at least three paths: **T3's configured command**, the **executed shim's real path**, and the **OMP executable resolved inside that shim**. A wrapper/symlink can make all three differ. Only R1 can establish which path T3 uses for package/maintenance recognition.

| Documented invocation/install | Shim identity and update implications |
| --- | --- |
| Direct checkout `.../bin/omp-t3` | Runs current checkout source; no install/build needed. Keep that checkout in place. T3 Arguments should be blank. (`README.md:39–41,128–134`.) |
| Global local-folder install | Default npm behavior links the package to the checkout; edits affect the next launch. A command in a global bin directory is not proof of npm-registry ownership. (`README.md:23–41`.) |
| Arbitrary executable symlink | `detectInstallChannel()` follows it with `fs.realpathSync`; a link into a checkout remains checkout-managed unless the resolved location meets a package-root heuristic. Filename alone does not determine ownership. (`src/updater.js:64–100`.) |
| Git URL install | Packaged copy under a global installation, independent of the checkout. Its path may classify as npm even though updating from the registry would replace the fork. Origin is not inspected. (`README.md:43–85`.) |
| Upstream npm install | Name stays `omp-t3`; detected npm maintenance command is `npm update -g omp-t3`. This is a shim update, not Pi or OMP. (`README.md:95–101`; `src/updater.js:104–108`.) |
| Homebrew shim | Executable symlink into the formula installation; realpath and resolved Brew prefixes identify the channel. The formula is `hashangit/omp-t3/omp-t3`. This says nothing about who installed OMP. (`Formula/omp-t3.rb`; `src/updater.js:73–98`.) |
| `npx omp-t3` | README documents the **upstream registry package**, not this fork. It is not a no-network/no-install test harness and is unnecessary for this task. (`README.md:118–124`.) |
| User wrapper | Must forward argv to the selected shim; it may set `OMP_PATH`/other environment. A supported T3 configuration can only be claimed after proving the wrapper's probe/maintenance handling. Do not infer identity from parent processes or invent a wrapper merely to fool a basename check. |

`resolveOmpPath()` independently prefers an existing `OMP_PATH`, then `which omp`/`where omp`, then fixed Linux/Homebrew/system locations (`src/cli.js:214–244`). It does not identify the OMP install channel or package origin. PATH in a desktop-launched T3 may differ from the terminal (`README.md:73,131`). If checking OMP updates is selected, the observed version and action must refer to **this resolved OMP**, not whichever `omp` a different shell finds.

The `~/.pi/agent/sessions -> ~/.omp/agent/sessions` link is a usage-data bridge, **not an executable identity or package-manager hint** (`src/symlink.js:13–56`). Neither a version remedy nor a manual update guide should repurpose it.

## 3. Existing seams and highest-risk callers

| Seam/caller | Preservation requirement and fixture opportunity |
| --- | --- |
| `shimVersionInfo(version = pkg.version)` | Pure parameter seam, but conflates shim release and Pi compatibility. If its contract changes, migrate its bin consumer and `test/cli_version.test.js` together; do not leave a misleading `piBase` alias. Keep package version truthful. |
| `bin/omp-t3` version dispatch | Highest-risk availability boundary: every T3 probe can hit it before RPC. Test full bytes/exit behavior using actual CLI output and the actual consumer. A diagnostic string with a semver still contains a semver even if prefixed `omp-t3`; second-line or stderr relocation is not suppression unless the consumer contract says so. |
| `package.json` metadata | Contains shim `name`, `version`, `bin`, repository, and packaging fields; no separate Pi release source or OMP ownership contract. Do not assume T3 reads it. Renaming it to an upstream Pi package would misrepresent the installation. |
| `src/updater.js` | Has `execPath`, `npmGlobalRoot`, and execution `spawn` injection. Realpath-aware channel detection precedes guidance. **Fixture trap:** passing `npmGlobalRoot: null` still calls `npm root -g` at line 97; supply a non-null synthetic absolute root or a controlled fake npm. Injected `spawn` only replaces the opt-in update call, not npm-root discovery. |
| npm-root subprocess | `spawnSync('npm', ['root','-g'])` can wait **10 seconds** (`src/updater.js:40–55`). Do not pull install-channel detection into the fast version path. This is currently local metadata lookup, not a release query. |
| OMP diagnostics | `--check` displays literal OMP stdout and discovery failures. Doctor uses a separate OMP semver probe and `pkg.version` for the shim (`src/doctor.js:48–99`; `src/proxy.js:33,401,430`). A compatibility/advisory token must never become `lastGood.ompVersion`, `lastGood.shimVersion`, rollback guidance, or issue identity. |
| Contract doctor | `issuesEnabled:false` and supplied `ompVersion` allow isolated proofs. Default doctor can invoke authenticated `gh`; `fileIssue()` includes diagnostic content (`src/doctor.js:160–234`). Preserve real drift notices; never convert registry failures into contract-drift issues or treat the word “sanitized” as redaction. |
| Diagnostic harness | `test/check-fixture.js:9–66` builds scratch HOME/XDG/Pi/OMP dirs, literal recording fake OMP, rejecting fake gh, controlled Node/sh PATH, and a legacy catalog file. Reuse its isolation pattern; no live `--check`. |
| Launch/RPC | `test/launcher.test.js:13–171,182–223` owns a fake process, registration channel, cleanup, and failure witnesses. `test/e2e.test.js:10–94` tests a synthetic normal turn; `test/parity.test.js:15–50` preserves ordinary frames. Do not accidentally route `--version`/maintenance through the proxy or print identity text into JSONL. |
| Existing caches | Version reporting has none. Subagent overlays use XDG cache (`src/cli.js:152–155`); extension copies and the agent DB have HOME-relative paths (`src/extension_compat.js:71–78`); doctor state uses XDG state. None is a release metadata cache. Live catalogs deliberately have no persisted substitute (`README.md:196–197`; `src/model_catalog.js:8–10`). Do not resurrect model-cache behavior for this task. |

There is no current shim release-fetch client to extend. A new registry probe/cache introduces new latency, timeout, invalidation, privacy, and concurrency semantics rather than reusing an existing version mechanism.

## 4. Numbered AC refinements for coordinator review

These refine the ledger's four ACs; they do not replace their status or claim completion.

1. **AC1 — exact observed contract.** Pin the actual T3 revision and source locations for probe argv, output channel/parser, health/minimum-version decision, latest package/source, comparison, update-action selection, cache, and error handling. Feed the source-derived current shim output into that boundary. Distinguish an advisory from a failed launch or failed maintenance operation. No rerun of the user's report is needed.
2. **AC1/AC3 — three honest identities.** Record actual installed shim version, actual selected OMP version, and any tested Pi protocol baseline separately. A fetched registry release is not an installed version and must not enter diagnostics as one. Scope any OMP lookup to the same resolved executable used for RPC.
3. **AC2 — release independence.** With fixed shim/OMP inputs, vary upstream Pi latest across at least two distinct newer synthetic releases at the real consumer comparison boundary. The translated provider remains usable and does not become “outdated upstream Pi”; no code/version/config edit between cases. Include an ordinary Pi provider positive control that still warns when genuinely old.
4. **AC2/AC3 — user-approved choice and scope.** No T3 fork or global warning suppression. Prefer actual OMP only if provider-scoped release source/package **and** installed-target update action are supported together. Otherwise intentionally suppress only this provider's upstream-update advisory, with documented manual OMP maintenance. No unsolicited mutation or silent reinterpretation of shim `update --self` as an OMP updater.
5. **AC3 — healthy versus broken.** Prove the selected identity is accepted as available by the real consumer, not merely that the warning string disappears. Missing/non-executable target, nonzero version exit, unsupported runtime/contract, discovery errors, and genuine RPC/doctor failures must still surface. For non-Pi identity, explicitly test parse-failure/unknown-version handling rather than relying on it accidentally.
6. **AC3 — offline and bounded latency.** Cold empty state and warm/stale state must not require registry connectivity to probe or chat. Exercise unavailable registry/timeout/error at the actual consumer seam when relevant. Preferred implementation adds zero registry requests and zero child probes to the shim version path. Any necessary OMP-version probe must be literal argv, bounded within R1's measured consumer deadline, and report a real failure honestly.
7. **AC3 — installation invariance.** Check direct checkout, symlink-to-checkout, PATH-resolved command, npm-like packaged path, Brew-like path, and a forwarding wrapper where supported. Do not install those layouts: construct scratch files/symlinks. Probe and action must target the same implementation; configured pathname, realpath, and original package source must not be conflated.
8. **AC3 — upgrades remain distinct.** Preserve no-op `update [--self]`, explicit shim `--yes` opt-in, channel-specific outcomes, real OMP version diagnostics and rollback identities. Document fork/Git-origin caveats. If actual OMP advisory support is selected, assert both the suggested package and the executable/install ownership it would act on; test the action only through an injected recorder.
9. **AC3 — unchanged RPC boundary.** Version handling emits no text into ordinary RPC; discovery flags/session arguments retain existing behavior. One synthetic process reaches readiness; a synthetic model/command request and normal turn still complete; real launch failures still fail. No live model, OMP install, or authenticated T3 session is needed.
10. **AC4 — regression and deployed instructions.** Add a consumer-visible regression at the established comparison boundary and CLI-level proof; update current README/help/version contract only where the chosen behavior changes them. Explain no automatic notice if that fallback is selected, how to find/update the actual OMP installation, how to update the shim independently, and restart/refresh requirements. Keep historical release evidence historical; do not claim new releases were published.
11. **AC4 — isolation and evidence labels.** Record commands actually run, revisions, output, and fixture limitations. All proof uses synthetic values and scratch HOME/XDG/config/cache/state, no credentials or real package update. Static source derivations are not runtime results; a copied simplified comparator is not proof of T3 behavior.

## 5. Options: firm constraints, tentative routes, unknown-until triggers

| Option | Assessment | What must be established before choosing |
| --- | --- | --- |
| **A. Existing native provider-scoped OMP release source and action** | User's first preference. No T3 fork. Semantically correct only if installed OMP identity, package/latest source, action, and target owner all agree; real shim updates remain separate. May need no shim change beyond supported identity/diagnostics. | **Unknown until R1:** actual public configuration/manifest hooks and their scope, availability contract, and whether both package and action can change. If only a version string can change, reject this route. Do not guess OMP's manager from the shim manager. |
| **B. Existing scoped advisory opt-out / externally-managed provider mode** | Preferred fallback. Stable across Pi releases; no new network/cache. Disable only this provider's automatic upstream-update notice; preserve health checks and manual updates. User now explicitly accepts this outcome. | **Unknown until R1:** a real supported setting/interface and whether it disables only the notice, versus necessary maintenance/health or every provider. A configuration instruction is not an instruction to modify the host during this task. |
| **C. Clear non-Pi identity accepted by the existing consumer** | Potential smallest shim-only fix. Useful only when the consumer distinguishes identity/version applicability without declaring the backend unavailable. Preserve honest human shim/OMP diagnostics on a supported surface. | **Unknown until R1:** exact accepted identity shape and parse-null behavior, channels scanned, and whether identity affects package/action. `omp-t3 1.5.2` still contains a semver. If suppression requires no semver anywhere in parsed output, retaining the current second line defeats it; a distinct honest diagnostic surface may be required. Do not invent a JSON flag the caller never invokes. |
| **D. Static matching/tested Pi compatibility version** | Valid as a truthful protocol baseline, not as the remedy for a moving latest-release advisory. Prior releases demonstrate recurring base bumps. Decouple future shim release numbering from automatic claims of Pi freshness. | If R1 shows a comparison against a fixed compatibility floor only, a tested constant might suffice; that would be a different diagnosis. Otherwise it fails AC2 when latest exceeds the constant. |
| **E. Fetch/cache latest Pi and report a match** | Not recommended. Claims release identity without installing/testing it; adds a second registry/cache clock, cold-offline ambiguity, timeout and privacy burden. Cannot guarantee agreement with independently cached T3 latest values. | Would need a supported shared consumer-provided comparison token, explicit identity separation, bounded local fallback, and a justification better than A–C. None exists in the inspected shim. Hard-coded high/sentinel versions or reporting OMP 18.x as Pi are rejected, not a “simple” fallback. |
| **F. Simpler already-supported path/configuration correction** | If R1 proves an outdated/different executable is actually selected, using the documented actual shim path may be sufficient. Already-successful `update --self` requires no new no-op layer. | Must prove the real cause at the actual probe/action boundary. Renaming a symlink, hiding stderr, or changing helper output without a consumer link is not evidence. Path correction alone does not solve future Pi release comparison against a fixed shim number. |

**Firm now:** no production changes in R2; keep real versions and diagnostic failures; do not introduce a registry dependency, mutate host settings, conflate OMP/shim updaters, or change package version to evade the warning. Keep all proof synthetic. No T3 fork.

**Tentative after evidence:** implement exactly one of A/B/C/F, with the smallest local surface plus the actual consumer regression. Expected local touch points for a version-output remedy are `src/cli.js`, `bin/omp-t3`, `test/cli_version.test.js`, affected `test/cli.test.js` expectations, current README and applicable CLI contract; updater/doctor/proxy changes are not justified unless the selected contract actually requires them. Preserve the Homebrew identity assertion or deliberately migrate it with the output contract.

**Unknown-until(R1) decision trigger:** obtain the parser, source/action selection, availability and scope facts in AC refinement 1. If A is not available, prefer B; if B is unavailable, prove or reject C. The user-approved manual fallback removes the need to build a new automatic OMP updater, but does not prove that the existing T3 parser permits suppression. If all supported routes fail, persist that precise no-fork limitation instead of shipping numeric impersonation. This draft does not choose names for nonexistent T3 settings.

## 6. Manual OMP versus shim maintenance: proposed deployed guidance

The current checkout documents the OMP npm package name and installer independence (`README.md:19`), actual OMP resolution (`src/cli.js:214–244`), real-version rollback package (`src/doctor.js:170–175`), and detailed **shim** installation/update methods (`README.md:23–124`). It does **not** document a universal OMP updater or a verified OMP Brew formula. Do not turn the shim's Brew formula into an OMP command.

The chosen README section should state: “This provider runs OMP through omp-t3; it is not an upstream Pi installation. [If B/C chosen:] T3 does not automatically tell you when OMP or the shim has a new release through this Pi update advisory. Maintain each installation with its original installation method. Real startup/RPC errors still appear.” Do not promise automatic OMP notices merely because the displayed number is now OMP's.

| Component and confirmed installation method | Manual route; not executed by this task |
| --- | --- |
| **OMP: npm global, official package** | `npm update -g @oh-my-pi/pi-coding-agent`. This is proposed standard npm guidance derived from the documented package identity, not a claim that the shim already invokes it. Verify the global npm prefix actually owns the selected OMP; do not use `npm update -g omp`, `omp-t3`, or the upstream Pi package. For rollback, the existing doctor names `npm install -g @oh-my-pi/pi-coding-agent@<known-good-version>`, only for the corresponding npm-managed installation. |
| **OMP: Homebrew** | Upgrade the **verified installed OMP formula/tap** with Brew (`brew upgrade <installed-OMP-formula>` after identifying its owner). The checkout does not establish that formula's name. Do not substitute `hashangit/omp-t3/omp-t3`; that updates only the shim. A concrete formula-specific guide needs installation provenance, not a guessed binary basename. |
| **OMP: Git URL/fork or checkout** | Use the original repository/ref and that OMP project's own update/build/install instructions. A Git-installed package must not silently switch to the official registry. Do not copy the shim's “no dependencies/build/reinstall” guarantee to OMP. |
| **OMP: standalone installer or otherwise unknown owner** | Use the original distributor's documented upgrade/replacement procedure for that exact executable. Stop at identifying ownership; do not prescribe npm/Brew from location alone. No `omp update` contract was established by this checkout inspection. |
| **Shim: linked checkout/direct Binary Path** | `git -C /absolute/path/to/omp-t3 pull --ff-only` on the intended branch. README states this shim currently needs no build/reinstall for a linked checkout. Retain the checkout path. |
| **Shim: Git URL fork copy** | Repeat `npm install -g` with the **same trusted original fork URL/ref**; choose the new ref intentionally. npm 12 may require command-scoped `--allow-git=all`; do not change global npm configuration or embed credentials in URLs. |
| **Shim: upstream npm registry** | `npm update -g omp-t3`, or explicitly opt into `omp-t3 update --yes` only when this channel/provenance is correct. Neither updates OMP. |
| **Shim: upstream Homebrew** | `brew upgrade hashangit/omp-t3/omp-t3`, or the channel-correct explicit `--yes` action. Neither updates OMP. |

The angle-bracket entries above are deliberately unresolved installer-specific values, not commands to run literally or promises of automatic discovery. Before a manual update, identify the shim Binary Path and the OMP resolved in the **provider's environment**; shell `command -v omp` alone can select a different installation. The existing `--check` displays the resolved OMP path/version but also performs discovery and session-link creation, so do not describe it as a side-effect-free identity probe.

For this fork, retain the explicit README warning: **do not use `omp-t3 update --yes` or `npm update -g omp-t3` to maintain a Git-origin fork**. The existing channel heuristic does not know Git origin. `update --self` remains guidance-only and can suggest a channel command inappropriate to a fork; accepting no automatic notice does not fix that pre-existing limitation.

After an intentional manual update, restart the affected Pi provider/session so it loads the new shim/OMP, then refresh models/commands. Suppression is not a promise of future protocol compatibility, and does not remove the need to investigate real health/contract diagnostics.

## 7. Narrow scratch verification plan (not executed)

### Environment and safety

Reuse `createCheckFixture()` isolation or the launcher fixture pattern. Construct the child's environment explicitly, not `{...process.env}`: scratch HOME, XDG config/cache/state/data/runtime, Pi/OMP agent/config directories, synthetic profiles, controlled PATH and explicit fake `OMP_PATH`. Do not inherit auth tokens, npm config, `NODE_OPTIONS`, live extension paths, or real gh authentication. Include Node and `sh` only where needed; fake/record npm, Brew, and gh. A fake npm must answer only the expected local `root -g`; unexpected update/view requests should fail and be recorded.

Use a temporary executable directory containing spaces/quotes/`$(...)`/backticks as in `test/check-fixture.js:31–48`; literal argv must remain literal. Copy source/package files or create symlinks into scratch install-shaped roots rather than running npm/Brew install. Use `process.execPath` and bounded `spawn`/`spawnSync`; clean owned children/files in `finally`/test teardown. No npx, network install, real update, or live T3 interaction.

For RPC process tests, retain a rejecting gh and scratch state even when a controlled doctor is injected. For direct doctor tests, construct inside scratch state with `issuesEnabled:false` and a supplied synthetic OMP version; keep the environment until asynchronous work finishes. A metadata outage is not grounds to file an issue with diagnostic payloads. If a network seam is unavoidable, stub it entirely; do not consult private registries or load `.npmrc` credentials merely to suppress a public-release notice.

### Proof layers

1. **CLI identity/probe:** extend `test/cli_version.test.js` with real subprocess stdout/exit tests for `--version` and `-v`, using the actual selected output contract, direct/symlink/path fixtures, and recorder assertions that the version path did not start OMP/package managers or create unrelated caches. If A requires an OMP probe, assert exactly the bounded literal version query instead of a blanket no-child assertion. Test actual argv forms supplied by R1, not invented ones. Check the preserved Homebrew `omp-t3` identity expectation without installing Brew.
2. **Actual consumer comparison/action:** inject recorded CLI output and controlled latest/source/cache responses into the real T3 module or a revision-pinned faithful extraction approved by R1. Assert provider availability, advisory classification, and action target together. Vary Pi releases without changing shim source; keep ordinary Pi warnings as a positive control. For A, vary OMP releases and assert OMP package/action ownership; for B/C, assert no automatic update action is advertised as if the shim were Pi. Do not replace the consumer with a convenient new regex.
3. **Offline/error matrix:** empty/warm/stale metadata, unavailable lookup, timeout, nonzero/malformed probe, missing executable, and distinct provider instances. Prefer no shim release lookup at all. Show that valid shim chat still works offline from the registry while real executable/contract failures remain visible. Use fake network and clocks where appropriate; no slow live outage reproduction.
4. **Existing CLI/maintenance/diagnostic contracts:** `test/cli.test.js`, `test/updater.test.js`, and `test/doctor.test.js` cover directly affected behavior if those surfaces change. Run `test/check-shell.test.js` when changing identity diagnostics/dispatch; it already proves real discovery failures and literal executable use. Do not repin tests to invented version numbers or suppress an observed failure to make the gate green.
5. **Small process/RPC gate:** `node --test --test-name-pattern='offline discovery reaches ready|final-child spawn error is bounded and handled|child startup failure keeps its natural status' test/launcher.test.js` covers single-child ready/refusal without long registration-timeout scenarios. `node --test --test-name-pattern='Full turn lifecycle|get_commands serves OMP catalog' test/e2e.test.js` covers synthetic catalog/command/ordinary turn behavior. These are shim process/wire proofs, **not** a live T3 UI claim; the actual consumer boundary in layer 2 is still required.

Choose only the relevant narrow files/named cases after the final implementation edit, plus affected callers. Current manifest scripts are just `test` (`node --test test/*.test.js`) and `check` (`./bin/omp-t3 --check`); no build, lint, or typecheck script is defined (`package.json:16–19`). If the coordinator runs the ledger's final project gate, isolate it: `node test/check-fixture.js "$(command -v npm)"` is the documented synthetic `npm run check` wrapper, not permission to run live diagnostics. Keep final-gate status in the ledger, not here.

No verification commands above were run for R2. The deliverable is this source-backed plan; the implementation choice remains conditional on R1's consumer evidence and the user's no-fork/manual-update preference.
