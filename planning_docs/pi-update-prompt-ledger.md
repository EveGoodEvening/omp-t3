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
2. With the shim selected as T3's Pi backend, T3 no longer classifies it as an outdated upstream Pi just because that upstream release advanced. Show the outcome at the actual comparison boundary for at least two different upstream releases, without per-release source edits or user intervention.
3. Restrict the change to this false notification. Preserve the running backend's availability, real shim/OMP version diagnostics and update paths, and ordinary RPC operation. Define and verify what happens without registry connectivity; do not make chat depend on it.
4. Provide a reproducible regression check and accurate user-facing instructions for the chosen behavior and its limits. Final evidence includes independently reviewed diff, relevant CLI/consumer checks and the repository's applicable gates.

## Plan
- Evidence and contract (firm; unreviewed): independently trace T3's actual consumer and inspect the shim, status/diagnostic contracts, existing tests and user guidance. Persist evidence; no implementation yet.
- Remedy and verification (unknown-until(R1 and R2 establish comparison, constraints and existing interfaces); unreviewed): choose the smallest supported change that satisfies AC2 without sacrificing AC3. Form a test oracle from the real consumer, not guessed output.

## Work items
| ID | Kind | AC | Status | Scope / evidence |
| --- | --- | --- | --- | --- |
| R1 | research | 1,2,3 | active | Trace real T3 probe/source of latest/comparison/availability and possible native suppression. |
| R2 | design | 1–4 | active | Inspect current shim, supported install paths and tests; draft AC/plan and alternatives from repo evidence. |
| P | replan | 1–4 | todo | Synthesize evidence into firm implementation and verification contract; account for unknown trigger. |
| V | review | 1–4 | todo | Independently assess the resulting plan/AC before implementation. |
| I | impl | 2–4 | todo | Deliver reviewed remedy, targeted proof and usage. |
| F | review | 1–4 | todo | Whole-change independent review, triage, final checks and accounting. |

## Decision log (append-only)
- D1 — Resume or create? The clean starting branch at `3cd9e31` and `planning_docs/`, `specs/` and `Reviews/` contained no Pi-update-prompt tracker/checklist. The previous selective-upstream goal closed at `bb7ced9`; it is not a version-notice plan. Create this ledger in the repository's planning directory, not a competing general integration plan. Treat the user's repeated warning as fact; the proposed latest-version reply is an option, not yet a diagnosis.

## Findings and open questions
- Q1 (research, open; R1): Which command/output/channel and latest source determine the UI state? Is there a supported per-provider alternative to advertising a release?
- Q2 (design, open; R2): Which callers need honest versions? Which bounded remedy survives another Pi release and offline use? No decision until tied to T3 evidence.

## Iteration log
- 1 — ASSESS/RESEARCH: create the tracker, then trace upstream and local contracts independently. Reject hard-coding today's version or changing the host before proving what the consumer reads. A native notification switch, non-semver state or version-dependent health check would change the plan.
