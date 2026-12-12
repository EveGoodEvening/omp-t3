'use strict';

const { parseFrame } = require('./frames.js');

/**
 * Tracks turn lifecycle state and harmonizes settlement between OMP and T3 Code.
 */
class SettlementTracker {
  constructor() {
    this.lastPromptStatus = null;
    // Manual compact in flight: T3 sent {"type":"compact"} and omp's RPC
    // handler awaits the whole compaction and answers with a single response
    // record - it never emits auto_compaction_start/end for manual compaction.
    this.pendingManualCompact = false;
    this.manualCompactId = undefined;
    this.manualCompactOutcome = null;
    // Held auto_compaction_start line awaiting its end frame (skipped-pair
    // suppression - see handleDownstreamFrame).
    this.bufferedCompactionStart = null;
    // Agent activity cycle tracking. omp emits agent_start/agent_end around
    // every model cycle (prompt turn, steered reply, background-wake reply),
    // but only follows agent_end with session_settled when NOTHING can wake
    // the session again (prompt_result.sessionSettled === true). While
    // background jobs or detached subagents are pending, omp withholds
    // session_settled until that work drains - which can be minutes or
    // never (long-lived dev servers). The T3 run must MIRROR the omp
    // session: it stays open across the pause, the wake cycle streams into
    // it, and the translated session_settled finalizes it. agent_end is
    // therefore never a settle point on its own - only an abort is (T3
    // finalizes interrupted turns on agent_settled, and no session_settled
    // follows an abort while work stays pending).
    this.cycleActive = false;
    // True once an agent_start was observed for the current upstream turn.
    // Gates the prompt_result fallback settle so turns that ran real cycles
    // settle exactly once, from session_settled.
    this.sawCycleThisTurn = false;
    this.settledThisCycle = false;
    // True between an upstream abort command and the settle synthesized for
    // it, so the synthesized settle reports aborted:true.
    this.sawAbort = false;
    // Hold-open observers (feature 002 FR4). Invoked whenever a frame proves
    // settlement is withheld because async work is pending. The proxy wires
    // these to the notice channel; both are optional so standalone tracker
    // use (tests) stays silent.
    this.onHoldOpen = null;
    this.pendingSubagents = null;
    // Interrupt observer: fired synchronously inside the upstream abort
    // branch, BEFORE any settle synthesis is returned to the proxy. The
    // proxy uses it to terminalize tracked subagents for T3 and to cancel
    // omp-side children while the T3 turn is still active (after
    // agent_settled the Pi adapter drops every frame).
    this.onAbort = null;
  }

  /**
   * Build hold-open info for the notice channel. The subagent count is
   * supplied by the proxy (SubagentBridge.pendingCount) and is authoritative
   * only when at least one live unfinished subagent is tracked — omp exposes
   * background jobs as a boolean, never counts.
   * @returns {{ pendingSubagents: number, countAuthoritative: boolean }}
   */
  holdInfo() {
    const count = typeof this.pendingSubagents === 'function' ? this.pendingSubagents() : 0;
    return { pendingSubagents: count, countAuthoritative: count > 0 };
  }

  /** Fires the hold-open observer when one is wired. */
  tickHoldOpen() {
    if (typeof this.onHoldOpen === 'function') this.onHoldOpen(this.holdInfo());
  }

  /**
   * Inspects upstream frames (T3 Code -> OMP) to anticipate aborts or new prompts.
   * @param {string} line Raw incoming line
   * @returns {{ emit?: string } | null} emit: synthesized downstream line(s)
   *   the proxy must write to T3 Code (compaction_start for manual compacts).
   */
  handleUpstreamFrame(line, request = parseFrame(line)) {
    if (request?.type === 'compact') {
      // T3 renders compaction UI solely from compaction_start/compaction_end
      // events and ignores a success:true compact response, so synthesize the
      // start card now; handleDownstreamFrame synthesizes the end card when
      // omp answers.
      this.pendingManualCompact = true;
      this.manualCompactId = request.id;
      this.manualCompactOutcome = null;
      return {
        emit: JSON.stringify({
          type: 'compaction_start',
          reason: 'user_requested',
          action: 'manual'
        }) + '\n'
      };
    }
    if (request?.type === 'prompt') {
      this.lastPromptStatus = null;
      this.sawCycleThisTurn = false;
      this.sawAbort = false;
      this.cycleActive = false;
      this.settledThisCycle = false;
    } else if (request?.type === 'abort' || request?.type === 'abort_and_prompt') {
      this.bufferedCompactionStart = null;
      this.lastPromptStatus = 'aborted';
      this.sawAbort = true;
      // Subagent stop translation must land while T3's turn is still
      // active: the hook writes terminal subagent updates to T3 and
      // cancel_subagent requests to omp before the settle below.
      if (typeof this.onAbort === 'function') this.onAbort();
      // Idle abort: no agent cycle is open (background work pending, session
      // paused), so no agent_end will follow to synthesize the settle from -
      // and omp withholds session_settled while the work stays pending.
      // Emit the terminal now so T3 finalizes the interrupted turn instead
      // of waiting forever. omp keeps the pending work alive for the
      // session; the later wake cycle is adopted as a continuation.
      if (!this.cycleActive) {
        this.settledThisCycle = true;
        return {
          emit: JSON.stringify({ type: 'agent_settled', aborted: true }) + '\n'
        };
      }
    }
    return null;
  }

  // T3 treats a failed compact response as a failed turn if the card is
  // already closed. For an explicit skip, forward it while the card is open
  // and then close with the reason. Aborts and legacy responses close first.
  handleManualCompactResponse(line, frame = parseFrame(line)) {
    if (!this.pendingManualCompact || frame?.type !== 'response' || frame.command !== 'compact') {
      return { handled: false };
    }
    if (this.manualCompactId != null && frame.id != null && frame.id !== this.manualCompactId) {
      return { handled: false };
    }

    const outcome = this.manualCompactOutcome;
    this.pendingManualCompact = false;
    this.manualCompactId = undefined;
    this.manualCompactOutcome = null;
    const end = { type: 'compaction_end', aborted: outcome?.aborted === true, willRetry: false };
    const error = typeof frame.error === 'string' && frame.error;
    if (!end.aborted && outcome?.skipped) {
      end.result = { summary: error || outcome.reason || 'Compaction skipped.' };
      return { handled: true, emit: line + '\n' + JSON.stringify(end) + '\n' };
    }
    // Cancelled cards have neither a result nor an error.
    if (!end.aborted && frame.success === false) {
      end.errorMessage = error || outcome?.reason || 'omp context compaction failed.';
    } else if (!end.aborted) {
      const data = frame.data || {};
      end.result = { summary: (typeof data.summary === 'string' && data.summary) || 'Context compacted.' };
      if (typeof data.tokensBefore === 'number' && data.tokensBefore >= 0) {
        end.result.tokensBefore = Math.floor(data.tokensBefore);
      }
    }
    return { handled: true, emit: JSON.stringify(end) + '\n' + line + '\n' };
  }

  // Shared by command-labeled responses and actual state-request destinations.
  projectStateResponse(parsed) {
    if (parsed.type !== 'response' || parsed.success !== true || !parsed.data ||
        typeof parsed.data !== 'object' || typeof parsed.data.queuedMessageCount !== 'number' ||
        parsed.data.pendingMessageCount !== undefined) return null;
    parsed.data.pendingMessageCount =
      parsed.data.queuedMessageCount + (parsed.data.hasPendingAsyncWork === true ? 1 : 0);
    if (parsed.data.hasPendingAsyncWork === true) this.tickHoldOpen();
    return JSON.stringify(parsed) + '\n';
  }

  /**
   * Inspects downstream frames (OMP -> T3 Code) for settlement events.
   * @param {string} line Raw line emitted by OMP
   * @returns {{ handled: boolean, suppress?: boolean, emit?: string }}
   */
  handleDownstreamFrame(line, parsed = parseFrame(line)) {
    if (!parsed) return { handled: false };
    if (this.pendingManualCompact && parsed.type === 'response' && parsed.command === 'compact') {
      return this.handleManualCompactResponse(line, parsed);
    }

    // OMP 19 emits its own lifecycle around a manual request. Only the
    // request and its response own the Pi card, including on older OMP.
    if (parsed.type === 'manual_compaction_start' || parsed.type === 'manual_compaction_end') {
      if (this.pendingManualCompact && parsed.type === 'manual_compaction_end') {
        this.manualCompactOutcome = {
          skipped: parsed.skipped === true,
          aborted: parsed.aborted === true,
          reason: typeof parsed.errorMessage === 'string' ? parsed.errorMessage : null
        };
      }
      return { handled: true, suppress: true };
    }

    // Only top-level agent events own this cycle. Child events are nested.
    if (parsed.type === 'agent_start') {
      this.bufferedCompactionStart = null;
      this.cycleActive = true;
      this.sawCycleThisTurn = true;
      this.settledThisCycle = false;
      this.sawAbort = typeof this.abortPending === 'function' && this.abortPending();
      return { handled: false };
    }
    if (parsed.type === 'agent_end' && this.cycleActive) {
      this.cycleActive = false;
      if (this.sawAbort) {
        // The abort finalized this cycle: T3 finalizes interrupted turns
        // on agent_settled, and no session_settled follows while pending
        // work remains, so synthesize the terminal now. Forward agent_end
        // untouched (byte-passthrough invariant), then append it.
        // sawAbort only (never lastPromptStatus): the abort flag is set by
        // this cycle's upstream abort frame and cleared by the next
        // agent_start - lastPromptStatus belongs to the previous turn and
        // must not turn a later wake cycle into a spurious aborted settle.
        this.settledThisCycle = true;
        return {
          handled: true,
          suppress: false,
          emit:
            line + '\n' +
            JSON.stringify({ type: 'agent_settled', aborted: true }) + '\n'
        };
      }
      // Normal cycle end. Do NOT settle here: while background work is
      // pending, omp withholds session_settled and the wake cycle that
      // delivers the results must stream into this still-active T3 run.
      // The session_settled translation below is the single settle point
      // once omp reports the session drained.
      return { handled: false };
    }

    // Local-only slash commands (e.g. /context, /stats) complete with the
    // response itself carrying data.agentInvoked:false; no prompt_result and
    // no session_settled ever follow, and T3's own command-only settle probe
    // is suppressed once the turn has rendered output. Synthesize the
    // terminal agent_settled here; forward the original response untouched.
    if (parsed.type === 'response' && parsed.command === 'prompt' &&
        parsed.success === true && parsed.data?.agentInvoked === false) {
      return {
        handled: true,
        suppress: false,
        emit: line + '\n' +
          JSON.stringify({ type: 'agent_settled', aborted: this.lastPromptStatus === 'aborted' }) + '\n'
      };
    }

    if (parsed.type === 'prompt_result') {
      const { status, sessionSettled: parsedSessionSettled } = parsed;
      const agentInvoked = parsed.agentInvoked === true;
      if (status) this.lastPromptStatus = status;
      // Fallback settle for turns whose agent frames were never observed
      // (e.g. the shim attached mid-turn): without it the turn would hang
      // until session_settled. Two gates keep it from settling a healthy
      // run: (1) an agent cycle WAS observed (sawCycleThisTurn) - then
      // session_settled owns the settle; (2) omp reports pending background
      // work (sessionSettled:false) - then the run must stay active until
      // the work drains and the wake cycle reports.
      if (agentInvoked && !this.settledThisCycle && !this.sawCycleThisTurn && parsedSessionSettled !== false) {
        this.settledThisCycle = true;
        this.cycleActive = false;
        return {
          handled: true,
          suppress: false,
          emit: JSON.stringify({ type: 'agent_settled', aborted: status === 'aborted' }) + '\n'
        };
      }
      // sessionSettled:false proves settlement is withheld for pending work
      // (feature 002 FR4): the run stays open by design, so say so in-thread.
      if (agentInvoked && parsedSessionSettled === false) {
        this.tickHoldOpen();
      }
      // Suppress prompt_result because T3 PiAdapter does not recognize it
      return { handled: true, suppress: true };
    }

    // Check for session_settled -> translate to agent_settled
    if (parsed.type === 'session_settled') {
      const isAborted = this.lastPromptStatus === 'aborted';
      const synthesized = JSON.stringify({
        type: 'agent_settled',
        aborted: isAborted
      }) + '\n';

      return {
        handled: true,
        suppress: false,
        emit: synthesized
      };
    }
    // Check for get_state responses: T3's settle probe finalizes a turn only
    // when data.pendingMessageCount === 0 (and isStreaming/isCompacting are
    // false). omp reports queued user messages as queuedMessageCount and
    // background jobs / detached subagents as hasPendingAsyncWork - the two
    // together are the truth about whether the session can still produce
    // output, so the alias must carry both: while work is pending the probe
    // keeps the T3 run open, and the drain -> wake -> session_settled
    // sequence finalizes it with the results inside the same run.
    if (parsed.command === 'get_state') {
      const projected = this.projectStateResponse(parsed);
      if (projected) return { handled: true, emit: projected };
    }

    // omp renames pi's compaction events with an auto_ prefix. Auto-compaction
    // is a method cascade: omp frequently emits attempts with
    // `{"skipped":true}` and no result ("handoff"/"shake"/"context-full" -
    // this method didn't apply, trying the next). T3 renders ANY
    // compaction_end without `result` as "Context compaction failed", so
    // skipped pairs MUST never surface. Buffer each start and drop the pair
    // when the end reports skipped:true; forward real pairs together.
    if (parsed.type === 'auto_compaction_start') {
      this.bufferedCompactionStart = JSON.stringify({ ...parsed, type: 'compaction_start' }) + '\n';
      return { handled: true, suppress: true };
    }
    if (parsed.type === 'auto_compaction_end') {
      const start = this.bufferedCompactionStart;
      this.bufferedCompactionStart = null;
      if (parsed.skipped === true) return { handled: true, suppress: true };
      const end = JSON.stringify({ ...parsed, type: 'compaction_end' }) + '\n';
      return { handled: true, emit: (start || '') + end };
    }

    if (parsed.type === 'advisor_cost_changed') return { handled: true, suppress: true };
    return { handled: false };
  }
}

// Explicit output records are the proxy's only emission contract. A tracker
// batch may contain a prompt response or agent_end prefix followed by a settle;
// the prefix must never be retained with its terminal suffix.
function outputRecords(batch) {
  return batch.split('\n').filter((line) => line.length > 0).map((line) => {
    const frame = parseFrame(line);
    return { frame, line: line + '\n', terminal: frame?.type === 'agent_settled' };
  });
}

module.exports = {
  SettlementTracker,
  outputRecords
};
