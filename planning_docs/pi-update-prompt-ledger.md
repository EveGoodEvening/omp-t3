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
- Remedy and verification (unknown-until(R1 and R2 establish comparison, maintenance configurability and existing interfaces); unreviewed): use stock T3's per-backend OMP check if supported end-to-end, otherwise its least invasive false-Pi-notice suppression. Form the oracle from the real consumer; validate and document manual maintenance separately.

## Work items
| ID | Kind | AC | Status | Scope / evidence |
| --- | --- | --- | --- | --- |
| R1 | research | 1,2,3 | active | Trace real T3 probe/comparison/availability, check source and command override support, or native suppression. |
| R2 | design | 1–4 | active | Inspect shim and install paths; draft AC/plan, including supported manual OMP vs shim maintenance. |
| P | replan | 1–4 | todo | Synthesize evidence into firm implementation and verification contract; account for unknown trigger. |
| V | review | 1–4 | todo | Independently assess the resulting plan/AC before implementation. |
| I | impl | 2–4 | todo | Deliver reviewed remedy, targeted proof and usage. |
| F | review | 1–4 | todo | Whole-change independent review, triage, final checks and accounting. |

## Decision log (append-only)
- D1 — Resume or create? The clean starting branch at `3cd9e31` and `planning_docs/`, `specs/` and `Reviews/` contained no Pi-update-prompt tracker/checklist. The previous selective-upstream goal closed at `bb7ced9`; it is not a version-notice plan. Create this ledger in the repository's planning directory, not a competing general integration plan. Treat the user's repeated warning as fact; the proposed latest-version reply is an option, not yet a diagnosis.
- D2 — What counts as a project gate? `package.json` defines `test` and `check`, not build/typecheck/lint. Use `npm test` under a disposable HOME/XDG, then `node test/check-fixture.js "$(command -v npm)"` for the real npm `check` script with synthetic dependencies. The [prior gate record](selective-upstream-integration-ledger.md) and [independent review](selective-upstream-final-whole-review.md) establish the convention, not a pass for this tree. Use focused probe/diagnostic tests for the worker checkpoint; never run a real updater.
- D3 — User clarification: do not fork T3; prefer checking **OMP**, but disabling the reminder is acceptable because the user updates manually. Plan diff: AC2 now explicitly ranks real, correctly targeted OMP maintenance above suppression; AC3 requires preserving manual maintenance, not a mandatory automatic OMP notice. Reject UI or policy changes affecting unrelated providers and replacing an installed-version string while leaving a Pi update command presented as OMP. R1/R2 and P/V/I/F cover the change; no items removed and no implementation exists to revert/keep.

## Findings and open questions
- Q1 (research, open; R1): Which command/output/channel and latest source determine the UI state? Is there a supported per-provider alternative to advertising a release?
- Q2 (design, open; R2): Which callers need honest versions? Which bounded remedy survives another Pi release and offline use? No decision until tied to T3 evidence.

## Iteration log
- 1 — ASSESS/RESEARCH: create the tracker, then trace upstream and local contracts independently. Reject hard-coding today's version or changing the host before proving what the consumer reads. A native notification switch, non-semver state or version-dependent health check would change the plan.
- 2 — REPLAN research inputs on the user's no-fork/manual-update preference (D3); steer both investigations. Reject a parallel T3 fork and an unsolicited new updater; native retargeting must change both what is compared and what an update would run.
