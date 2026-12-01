# T3 Pi update prompt — goal ledger

## Control summary
- Proactive ASSESS → CHOOSE from current evidence → delegate → evaluate against AC → persist. No questions to the user. This file owns status; linked evidence is not a second plan.
- Delegate investigation, planning, implementation and independent review. Implement only firm/reviewed sections. Triage findings as Fix, Discard or Replan, with reasons; re-review the original scope after fixes.
- Replan with a diff, coverage mapping and disposition of owned code on new constraints/unknown triggers; never silently drop work. No cost-based deferrals. Respect the goal's round/freeze limits.
- Conventional, owned-only commits; never commit red code. Commit decisions promptly and each verified green slice. No release, host reconfiguration or push.
- The gate passes only when every AC has verified evidence or a valid recorded blocker or deferral; every dropped, weakened, superseded, or invalidated AC or work item cites its decision-log entry; no decision is open; no finding is open with triage Fix or Replan; no plan section is still unknown-until unless its trigger is recorded as blocked; a final whole-change REVIEW-LOOP has converged; and you have rerun the full project gates (build/typecheck, tests, lint as applicable) on the final tree after the last change, and they pass.
- If any item is still doable now, continue the loop instead. When the gate passes, quote every work item that is not done with its status and reason, commit the final ledger, then stop.

## Acceptance criteria
1. Reconstruct the reported warning from the actual T3 Pi provider's version/maintenance contract and the shim's response, with source revisions and concrete inputs/results. Distinguish the Pi upstream release from the installed shim and OMP versions.
2. No T3 fork or host-wide change. Prefer an actual OMP update check for this backend if stock T3 can select its version source **and** appropriate maintenance action. Otherwise suppress the false upstream-Pi status for this shim; no automatic OMP reminder in T3 is required. Show the real boundary's outcome across two upstream Pi releases, without per-release edits.
3. Keep the provider available, real shim/OMP versions diagnosable, ordinary RPC intact, and manual OMP/shim updates usable regardless of the choice in AC2. Define and verify offline behavior; do not make chat depend on a registry or disable updates outside this shim.
4. Provide a reproducible regression check and accurate user-facing instructions for the chosen behavior and its limits. Final evidence includes independently reviewed diff, relevant CLI/consumer checks and the repository's applicable gates.

## Plan
- Evidence and contract (firm; unreviewed): independently trace T3's actual consumer and inspect the shim, status/diagnostic contracts, existing tests and user guidance. Persist evidence; no implementation yet.
- Remedy and verification (unknown-until(R1–R3 establish comparison, supported maintenance/notification hooks and existing interfaces); unreviewed): use stock T3's per-backend OMP check if supported end-to-end, otherwise its least invasive false-Pi-notice suppression. Form the oracle from the real consumer; validate and document manual maintenance separately.

## Work items
| ID | Kind | AC | Status | Scope / evidence |
| --- | --- | --- | --- | --- |
| R1 | research | 1,2,3 | done | [Pinned T3 source chain and version/status examples](pi-update-prompt-consumer.md); source-derived, not live UI proof. |
| R2 | design | 1–4 | active | Inspect shim and install paths; draft AC/plan, including supported manual OMP vs shim maintenance. |
| R3 | design | 2,3,4 | active | Independently check host-level per-instance options, supported maintenance extensions and notification controls in stock T3; propose a no-fork choice with explicit tradeoffs. |
| S | spike | 1,2,3 | active | Exercise the pinned T3 parser/advisory/compatibility decisions in a throwaway scratch directory; supply a reproducible way to feed the eventual real CLI reply through them. Not a live T3 session. |
| P | replan | 1–4 | todo | Synthesize evidence into firm implementation and verification contract; account for unknown trigger. |
| V | review | 1–4 | todo | Independently assess the resulting plan/AC before implementation. |
| I | impl | 2–4 | todo | Deliver reviewed remedy, targeted proof and usage. |
| F | review | 1–4 | todo | Whole-change independent review, triage, final checks and accounting. |

## Decision log (append-only)
- D1 — Resume or create? The clean starting branch at `3cd9e31` and `planning_docs/`, `specs/` and `Reviews/` contained no Pi-update-prompt tracker/checklist. The previous selective-upstream goal closed at `bb7ced9`; it is not a version-notice plan. Create this ledger in the repository's planning directory, not a competing general integration plan. Treat the user's repeated warning as fact; the proposed latest-version reply is an option, not yet a diagnosis.
- D2 — What counts as a project gate? `package.json` defines `test` and `check`, not build/typecheck/lint. Use `npm test` under a disposable HOME/XDG, then `node test/check-fixture.js "$(command -v npm)"` for the real npm `check` script with synthetic dependencies. The [prior gate record](selective-upstream-integration-ledger.md) and [independent review](selective-upstream-final-whole-review.md) establish the convention, not a pass for this tree. Use focused probe/diagnostic tests for the worker checkpoint; never run a real updater.
- D3 — User clarification: do not fork T3; prefer checking **OMP**, but disabling the reminder is acceptable because the user updates manually. Plan diff: AC2 now explicitly ranks real, correctly targeted OMP maintenance above suppression; AC3 requires preserving manual maintenance, not a mandatory automatic OMP notice. Reject UI or policy changes affecting unrelated providers and replacing an installed-version string while leaving a Pi update command presented as OMP. R1/R2 and P/V/I/F cover the change; no items removed and no implementation exists to revert/keep.
- D4 — [R1 evidence](pi-update-prompt-consumer.md): T3 v0.1.9/v0.1.13 launch the selected executable with `--version` and compare the first semver triplet to the Pi release; v0.1.13 can refuse a compatibility-policy `broken` triplet. `1.5.2` falls behind observed Pi `1.7.0`. Neither Pi settings schema exposes a way to retarget the fixed Pi package/update action. A bare unparseable response would break availability. Before concluding that a shim workaround is necessary, add R3: is there an end-to-end **stock host-level** facility the Pi-specific schema misses? Reject any assumption that changing displayed version alone checks OMP. R1 was already complete at clarification and its source covers the stock Pi driver; R2 was steered. No code exists or is removed; R3 refines P, not a replacement for it.
- D5 — A source-derived truth table is useful but is not execution at the boundary in AC2. Run one bounded, disposable oracle spike in parallel with options analysis: actual pinned T3 functions on synthetic lookup/policy values; no app launch, host changes, live updates or prototype to merge. Use the same oracle on I's output. R3 decides supported host possibilities, not this spike. [Stock Pi driver](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-pi/src/server/driver.ts) and [host snapshot settings](https://github.com/pingdotgg/t3code/blob/bc0f04da94f64b5e487c598761a43b4cf06b2ac9/packages/provider-core/src/server/snapshotSettings.ts) confirm the package and *server-wide* update flag are independent of the selected binary.

## Findings and open questions
- Q1 (source diagnosis closed by R1): semver/health, maintenance lookup, advisory and UI are distinct. Custom `binaryPath` alone does not retarget the fixed Pi maintenance package. Broader stock extension hooks are Q3/R3.
- Q2 (design, open; R2): Which callers need honest versions? Which bounded remedy survives another Pi release and offline use? No decision until tied to T3 evidence.
- Q3 (design, open; R3): is there a user-supported no-fork maintenance override or durable per-instance dismissal outside the Pi settings schema? Prefer it to introducing a fake compatibility claim.

## Iteration log
- 1 — ASSESS/RESEARCH: create the tracker, then trace upstream and local contracts independently. Reject hard-coding today's version or changing the host before proving what the consumer reads. A native notification switch, non-semver state or version-dependent health check would change the plan.
- 2 — REPLAN research inputs on the user's no-fork/manual-update preference (D3); steer both investigations. Reject a parallel T3 fork and an unsolicited new updater; native retargeting must change both what is compared and what an update would run.
- 3 — PROPOSE/RESEARCH: add an independent stock-host design pass on D3 while R2 evaluates shim-only options. Reject both a guessed sentinel and ruling out real OMP checks merely from Pi's settings. A supported override for both query and action wins.
- 4 — SPIKE the AC2 consumer oracle (S). Reject a test that merely asserts the shim echoes a number or a made-up UI; a policy refusal despite an apparently current advisory will constrain the remedy. This is evidence for P, not another design cycle.
