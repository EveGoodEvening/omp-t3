'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { parseFrame } = require('./frames.js');
const { atomicWriteFileSync } = require('./paths.js');
const { notifyFrame } = require('./notices.js');

const ISSUE_REPO = 'hashangit/omp-t3';
const ISSUE_RATE_LIMIT_MS = 24 * 60 * 60 * 1000;
const SETTLE_WATCHDOG_MS = 15_000; // omp writes session_settled promptly after a settled prompt_result

// Module-level so every doctor instance shares one notify id sequence; ids
// are diagnostic only (the consumer's notify path ignores them), but keeping
// them unique per process avoids confusing log correlation.
let noticeSeq = 0;

function statePath() {
  const stateHome = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.resolve(stateHome, 'omp-t3', 'contract-state.json');
}

function loadState(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    // Cached values feed rollback advice and the watchdog report. A bad
    // date must never throw from toISOString() and prevent settlement.
    const version = value => typeof value === 'string' && /^\d+\.\d+\.\d+(?:-\d+)?$/.test(value);
    const good = state?.lastGood;
    const valid = version(good?.ompVersion) && (good.shimVersion == null || version(good.shimVersion)) &&
      Number.isFinite(good.at) && Number.isFinite(new Date(good.at).getTime());
    const issues = state?.issuesFiled;
    const issuesFiled = issues && typeof issues === 'object' && !Array.isArray(issues)
      ? Object.fromEntries(Object.entries(issues).filter(([, at]) => Number.isFinite(at))) : {};
    return { lastGood: valid ? good : null, issuesFiled };
  } catch {
    return { lastGood: null, issuesFiled: {} };
  }
}

function saveState(file, state) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    atomicWriteFileSync(file, JSON.stringify(state, null, 2));
  } catch {
    // State is best-effort; never block frame flow on it
  }
}
/**
 * Watches the OMP<->T3 contract at runtime. On every cleanly settled turn it
 * records the running OMP/shim versions as "last known good". If OMP breaks a
 * contract promise (e.g. stops emitting session_settled after announcing it),
 * it tells the user which side changed and how to roll back, and files a
 * rate-limited GitHub issue with a sanitized payload.
 */
class ContractDoctor {

  constructor(options = {}) {
    this.ompPath = options.ompPath || null;
    this.ompVersion = options.ompVersion || null;
    this.shimVersion = options.shimVersion || null;
    this.watchdogMs = options.watchdogMs || SETTLE_WATCHDOG_MS;
    this.issuesEnabled = options.issuesEnabled !== false && process.env.OMPT3_ISSUES !== '0';
    this.stateFile = statePath();
    this.state = loadState(this.stateFile);
    this._execFile = options.execFile || execFile;
    this.probed = false;
    this.versionProbe = null;
    this.recordWhenKnown = false;
    this.disposed = false;
    this.settleTimer = null;
    this.pendingSettle = null;
    // Feature 002 FR5: in-thread notice hook. When set, a drift report
    // additionally writes an extension_ui_request notify frame to the
    // consumer. Only set by the proxy, and only honored for reports that
    // happen while a turn is active (the watchdog) — discovery failures run
    // before any turn exists, where the consumer renders nothing.
    this.onNotice = null;
  }

  /** Wires runtime context after the omp child is resolved. */
  init(ompPath, ompVersion, shimVersion) {
    this.ompPath = ompPath;
    this.ompVersion = ompVersion || this.ompVersion;
    this.shimVersion = shimVersion || this.shimVersion;
  }

  // Launch at most once, on actual turn activity. Starting this in init()
  // would spawn a second OMP during discovery and even on a refused launch.
  _probeOmpVersion() {
    if (this.probed || !this.ompPath || this.ompVersion || this.disposed) return;
    this.probed = true;
    try {
      this.versionProbe = this._execFile(this.ompPath, ['--version'], {
        timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 16 * 1024
      }, (err, stdout) => {
        this.versionProbe = null;
        if (err || this.disposed) return;
        this.ompVersion = /\bv?(\d+\.\d+\.\d+)\b/.exec(String(stdout))?.[1] || null;
        if (this.ompVersion && this.recordWhenKnown) this.noteSettled();
      });
      this.versionProbe?.stdin?.end();
    } catch {
      // A broken version probe must never prevent settlement.
    }
  }

  currentOmpVersion() {
    return this.ompVersion;
  }

  noteSettled() {
    if (this.disposed) return;
    const ompVersion = this.currentOmpVersion();
    if (!ompVersion) {
      this.recordWhenKnown = true;
      this._probeOmpVersion();
      return;
    }
    this.recordWhenKnown = false;
    const shimVersion = this.shimVersion || null;
    if (this.state.lastGood?.ompVersion === ompVersion && this.state.lastGood.shimVersion === shimVersion) return;
    this.state.lastGood = { ompVersion, shimVersion, at: Date.now() };
    saveState(this.stateFile, this.state);
  }

  observeDownstream(line, parsed = parseFrame(line)) {
    if (this.disposed) return;
    if (parsed?.type === 'agent_start' || parsed?.type === 'prompt_result') this._probeOmpVersion();
    if (parsed?.type === 'prompt_result' && parsed.agentInvoked === true && parsed.sessionSettled === true) {
      const pending = { status: parsed.status || 'completed' };
      this.pendingSettle = pending;
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(() => {
        if (this.pendingSettle === pending) this.onSettleWatchdog();
      }, this.watchdogMs);
    } else if (parsed?.type === 'session_settled') {
      this.stop();
    }
  }

  onSettleWatchdog() {
    const status = this.pendingSettle ? this.pendingSettle.status : 'completed';
    this.pendingSettle = null;
    this.settleTimer = null;
    this.report({
      signature: `settle-missing:${this.currentOmpVersion() || 'unknown'}`,
      side: 'omp',
      title: `OMP ${this.currentOmpVersion() || '?'} stopped emitting session_settled after a settled prompt_result`,
      detail: 'T3 Code only finalizes turns on Pi agent_settled, which omp-t3 synthesizes from OMP session_settled. OMP announced settlement (prompt_result with sessionSettled=true) but never wrote the session_settled frame, so turns would hang forever. omp-t3 synthesized the settle frame as a stopgap.',
      sample: { expected: 'session_settled within 15s of prompt_result {agentInvoked:true, sessionSettled:true}' }
    }, { notify: true });
    const settleLine = JSON.stringify({ type: 'agent_settled', aborted: status === 'aborted' }) + '\n';
    if (typeof this.onSynth === 'function') this.onSynth(settleLine);
  }

  /**
   * Reports a drift, shows rollback guidance on stderr, and files a GitHub
   * issue at most once per signature per day.
   * @param {{ signature: string, side: string, title: string, detail: string, sample: object }} drift
   * @param {{ notify?: boolean }} [options] `notify: true` additionally
   *   renders the drift in-thread (feature 002 FR5) through the `onNotice`
   *   hook, only when the same 24h rate-limit ledger admits it. Discovery
   *   failures must NOT pass it: they occur before any turn exists, where
   *   the consumer renders nothing. Callers that need deterministic ordering
   *   (notice before a synthesized settle) get it — report() writes the
   *   notice synchronously before returning.
   */
  report(drift, options = {}) {
    const lastGood = this.state.lastGood;
    const rolledBackFrom = lastGood && this.currentOmpVersion() && lastGood.ompVersion !== this.currentOmpVersion() ? lastGood.ompVersion : null;

    const lines = [
      '',
      '============================================================',
      'omp-t3: underlying contract changed!',
      `  Drift: ${drift.title}`,
      `  Side:  ${drift.side === 'omp' ? 'OMP (the provider binary) changed its RPC contract' : 'T3 Code changed the Pi provider contract'}`,
      lastGood
        ? `  Last known good: omp/${lastGood.ompVersion} with omp-t3 shim ${lastGood.shimVersion || '?'}, recorded ${new Date(lastGood.at).toISOString()}`
        : '  Last known good: none recorded yet',
      rolledBackFrom
        ? `  ROLL BACK OMP to the previously working version: npm install -g @oh-my-pi/pi-coding-agent@${rolledBackFrom} (or use the package manager you originally installed OMP with)`
        : '  Roll back the side that changed to your previously installed version.',
      this.issuesEnabled
        ? `  Automatic issue reporting to https://github.com/${ISSUE_REPO}/issues is enabled (at most once a day per drift).`
        : `  Automatic issue reporting is disabled. Tracker: https://github.com/${ISSUE_REPO}/issues`,
      '============================================================'
    ];
    process.stderr.write(lines.join('\n') + '\n');

    const now = Date.now();
    const lastFiled = this.state.issuesFiled[drift.signature] || 0;
    if (now - lastFiled < ISSUE_RATE_LIMIT_MS) return;
    this.state.issuesFiled[drift.signature] = now;
    saveState(this.stateFile, this.state);
    // In-thread notice (FR5): shares the issue ledger's rate limit, and is
    // written synchronously so it can precede frames emitted by the caller.
    if (options.notify && typeof this.onNotice === 'function') {
      noticeSeq += 1;
      this.onNotice(notifyFrame(noticeSeq, `omp-t3 contract drift: ${drift.title}`));
    }
    if (this.issuesEnabled) this.fileIssue(drift, lastGood, rolledBackFrom);
  }

  fileIssue(drift, lastGood, rolledBackFrom) {
    const body = [
      `## Contract drift: ${drift.signature}`,
      '',
      `**Side:** ${drift.side}`,
      `**Title:** ${drift.title}`,
      '',
      `**Detail:** ${drift.detail}`,
      '',
      '| | version |',
      '|---|---|',
      `| omp-t3 shim | ${this.shimVersion || '?'} |`,
      `| OMP (current) | ${this.currentOmpVersion() || '?'} |`,
      `| OMP (last known good) | ${lastGood ? lastGood.ompVersion : 'none'} |`,
      `| Node | ${process.version} |`,
      `| Platform | ${os.platform()} ${os.release()} |`,
      '',
      '**Sample (sanitized, no user content):**',
      '```json',
      JSON.stringify(drift.sample, null, 2).slice(0, 2000),
      '```',
      rolledBackFrom ? `\nUser advised to roll back OMP to ${rolledBackFrom}.` : ''
    ].join('\n');
    const title = `Contract drift (${drift.side}): ${drift.signature}`;

    // Prefer gh (uses the user's existing auth); fall back to a prefilled URL.
    this._execFile('gh', ['auth', 'status'], { timeout: 5000 }, (err) => {
      if (err) {
        const url = `https://github.com/${ISSUE_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
        process.stderr.write(`omp-t3: could not auto-file the issue (gh CLI unavailable/unauthenticated).\nFile it manually: ${url}\n`);
        return;
      }
      this._execFile('gh', ['issue', 'create', '--repo', ISSUE_REPO, '--title', title, '--body', body], { timeout: 30000 }, (err2, stdout) => {
        if (err2) {
          process.stderr.write(`omp-t3: failed to file the GitHub issue: ${err2.message}\n`);
        } else {
          process.stderr.write(`omp-t3: filed contract-drift issue: ${String(stdout).trim()}\n`);
        }
      });
    });
  }

  dispose() {
    this.disposed = true;
    this.stop();
    try { this.versionProbe?.kill('SIGKILL'); } catch { /* diagnostic cleanup is best effort */ }
    this.versionProbe = null;
  }

  stop() {
    clearTimeout(this.settleTimer);
    this.settleTimer = null;
    this.pendingSettle = null;
  }
}

module.exports = { ContractDoctor, statePath };
