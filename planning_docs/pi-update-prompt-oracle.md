# T3 Pi update notice — portable consumer replay

Extends [S](pi-update-prompt-probe-proof.md) without replacing its historical results. The [standalone replay](pi-update-prompt-oracle.mjs) is outside the npm package and test suite. It extracts the required bodies at runtime from verified bytes at T3 [v0.1.9 `24e77473`](https://github.com/pingdotgg/t3code/tree/24e77473ecf41bc1f7142529c7911c1c1aae1d76) and [v0.1.13 `bc0f04da`](https://github.com/pingdotgg/t3code/tree/bc0f04da94f64b5e487c598761a43b4cf06b2ac9).

## Run from the checkout

Use Node 24 and an empty disposable directory **outside** the checkout. Preparation needs network access and `curl` in `/usr/bin` or `/bin`; the downloader does not search the caller's `PATH`. Source paths and SHA-256 values are pinned and hashes are checked again before each replay. Keep the directory for offline source replay, or recreate it from the pinned URLs. No original `/tmp` path is required.

```sh
scratch=$(mktemp -d /tmp/t3-pi-oracle.XXXXXXXX)
node planning_docs/pi-update-prompt-oracle.mjs --prepare "$scratch"
node planning_docs/pi-update-prompt-oracle.mjs --synthetic "$scratch"
```

After implementation, this **one** invocation runs the same matrix on both real `--version` replies, default/unset and explicitly opted in:

```sh
node planning_docs/pi-update-prompt-oracle.mjs --cli "$scratch" "$PWD/bin/omp-t3"
```

The CLI invocation is via the current Node executable, without a shell or the entrypoint's shebang. It captures exact stdout, asserts exit 0/no signal/empty stderr and feeds stdout to both consumers. Each child starts with a new scratch working directory, HOME/XDG/TMP, unusable PATH and `MISE_OFFLINE=1`; the only setting that differs between modes (apart from scratch paths) is the explicit `OMPT3_SUPPRESS_PI_UPDATE_NOTICE=1`. No ambient environment is passed. The runner asserts this checkpoint's baseline `1.5.2` and proposed token `9999.0.0`. Identity/label text, both aliases and other input values belong to the separate CLI regression. `--cli` is a handoff for I/F, not a result on an implemented binary from C.

## Observed synthetic results (Node 24.22.3)

Both pins produce the following. Candidate means the actual launch-notification predicate; the manual-only shim is never a Settings one-click candidate in these rows. `Pass` means reaches launch-argument validation, not successful discovery or chat.

| Reply | Health | Latest `1.6.0` | Latest `1.7.0` | Cold `null` | Warm `1.7.0` | Latest `9999.0.0` | Latest `9999.0.1` | Candidate bits (same order) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline `1.5.2` | Pass | behind_latest | behind_latest | unknown | behind_latest | behind_latest | behind_latest | `110111` |
| Marker `9999.0.0` | Pass | current | current | unknown | current | current | behind_latest | `000001` |

- No version token or nonzero exit is refused by both gates. Without policy, `0.80.4` is refused by v0.1.9 only; `0.80.5` reaches launch-argument validation in both.
- The actual v0.1.13 bundled manifest rates **both** tokens `supported` at the pinned source manifest's default host version (`0.1.12`) and at release `0.1.13`. A synthetic rule marking the marker `broken` refuses the opt-in while the baseline passes. The reverse rule refuses the real baseline but accepts the synthetic token: the opt-in can mask a genuine refusal rather than fixing the incompatibility. Separately, a `broken` **latest** classification excludes an otherwise behind Pi from both UI predicates.
- Same-driver fixture: a genuine Pi sibling (synthetic `1.6.0` process reply, confirmed-npm capabilities supplied at the boundary) stays `behind_latest` for `1.7.0` and keeps the same advisory and `@earendil-works/pi-coding-agent` target, including the same explicit `@1.7.0` action calculation. With the sibling as the default `pi` instance, deduplication selects it both times. The manual-only shim nevertheless vetoes the aggregate one-click action while it is a candidate. Once the marker removes the shim from the candidate set, the same sibling becomes the only aggregate one-click action. Nothing is installed or run on that target.

## Isolation and limits

The generated scratch modules run the upstream parser and semver, the pre-discovery status gates, compatibility resolver/refusal/enrichment, advisory and update-action construction, and actual UI candidate, representative and one-click functions. The aggregate filter composes them in the same order as `useProviderUpdates` for a connected, manageable environment. The harness supplies a process result to the gate, projects only `draft.probe`, uses identity constructors for known valid branded IDs, reads the Pi maintenance definition without running resolver discovery, and supplies controlled ownership and already-resolved latest versions. It does not run schema decoding, Effect spawning/scheduling, installer detection/command dispatch, actual cache/registry access, React/browser, or live RPC. Source extraction and `--synthetic` need no network after preparation. In `--cli`, the clean child environment excludes user configuration; the harness neither blocks nor observes network access by the executable it invokes.
