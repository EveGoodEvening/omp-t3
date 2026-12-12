'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const pkg = require('../package.json');
const { atomicWriteFileSync, shimCacheDir } = require('./paths.js');
const { createSubagentPolicy, subagentPolicyArgs } = require('./subagent_policy.js');

/**
 * System-prompt appendix injected with delegation enforcement: routes
 * subagent-shaped work to T3's delegate_task MCP tool (isolated, openable
 * child threads) instead of the removed in-process path.
 */
const DELEGATION_POLICY = [
  '## Delegation policy (this session runs inside T3 Code)',
  '',
  'In-process subagents are disabled in this session. When the user asks for subagents, delegates, reviewers, or parallel workers — or when a task is large enough to delegate — use the T3 `delegate_task` MCP tool.',
  'Each delegation becomes an isolated, openable T3 thread with its own provider scope; results return to this thread automatically.',
  'Model selection: leave `target.model` unset unless the user names a model; omp-t3 fills it, with the thinking level, from OMP\'s `task.agentModelOverrides` (chosen by `role`: review → reviewer/code-reviewer, research → code-explorer/scout, design → code-architect, otherwise task) or `modelRoles.task`. Set `role` to match the work.',
  'Do your own quick, direct work (reads, searches, edits, short commands) with your regular tools instead of delegating.',
  'Do not attempt to use an in-process `task`-style subagent tool: it is intentionally unavailable here.'
].join('\n');

function appendSystemPrompt(args, text) {
  if (!text) return;
  let found = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--append-system-prompt') {
      args[i + 1] = `${args[i + 1] ?? ''}\n\n${text}`;
      i++;
      found = true;
    } else if (args[i].startsWith('--append-system-prompt=')) {
      args[i] += `\n\n${text}`;
      found = true;
    }
  }
  if (!found) args.push('--append-system-prompt', text);
}

/**
 * Parses incoming CLI arguments and translates them for OMP execution.
 * @param {string[]} argv Raw argv slice (e.g. process.argv.slice(2))
 * @returns {{ action: string, ompArgs?: string[], options?: Record<string, any> }}
 */
function parseArgs(argv) {
  // Helper flags cannot silently swallow a launch or turn into an update.
  const helpers = ['--version', '-v', '--help', '-h', '--check', '--setup-symlink'];
  const helper = argv.find(arg => helpers.includes(arg));
  if (helper && (argv.length > 2 || argv.some(arg => !helpers.includes(arg)))) {
    throw new Error(`${helper} cannot be combined with other arguments; run omp-t3 ${helper} on its own`);
  }

  // Self-update subcommand (feature 002 US8). T3's provider maintenance calls
  // `omp-t3 update --self`; per FR2 it must NEVER surface an unknown-option
  // error, so this match runs first, the flags are conserved for the bin
  // layer to interpret, and any other position cannot shadow it.
  if (argv[0] === 'update') {
    return {
      action: 'update',
      options: {
        self: argv.includes('--self'),
        yes: argv.includes('--yes')
      }
    };
  }

  // Check for standalone helper flags
  if (argv.length === 1 || argv.length === 2) {
    if (argv.includes('--version') || argv.includes('-v')) {
      return { action: 'version' };
    }
    if (argv.includes('--help') || argv.includes('-h')) {
      return { action: 'help' };
    }
    if (argv.includes('--check')) {
      return { action: 'check' };
    }
    if (argv.includes('--setup-symlink')) {
      return { action: 'setup-symlink' };
    }
  }

  // Rewrite arguments for OMP execution
  const rewritten = [];
  let modeFound = false;
  let toolsFound = false;
  let toolsListHasTask = false;
  let noTools = false;
  let toolsEnabled = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--offline') {
      // Pi's discovery and title-generation hint. Older OMP rejects it,
      // newer OMP gives it a different meaning (auxiliary provider choice).
      continue;
    } else if (arg === '--mode') {
      modeFound = true;
      i++; // skip next arg

      // Always force rpc-ui mode for OMP
      rewritten.push('--mode', 'rpc-ui');
    } else if (arg.startsWith('--mode=')) {
      modeFound = true;
      rewritten.push('--mode=rpc-ui');
    } else if (arg === '--tools' || arg.startsWith('--tools=')) {
      // An explicit tools list wins: the user scoped the toolset, we keep it.
      toolsFound = true;
      const list = arg === '--tools' ? argv[i + 1] || '' : arg.slice('--tools='.length);
      toolsListHasTask ||= list.split(',').some(name => name.trim() === 'task');
      rewritten.push(arg);
      if (arg === '--tools' && i + 1 < argv.length) rewritten.push(argv[++i]);
    } else if (arg === '--append-system-prompt' || arg.startsWith('--append-system-prompt=')) {
      // Preserve the caller's appendix.
      if (arg === '--append-system-prompt') {
        rewritten.push(arg);
        if (i + 1 < argv.length) rewritten.push(argv[++i]);
      } else {
        rewritten.push(arg);
      }
    } else if (arg === '--no-tools=false') {
      // OMP 19.5.1 treats even the explicit false spelling as restricted
      // when validating extensions. Omit it for a normal, guarded launch.
      toolsEnabled = true;
    } else {
      if (arg === '--no-tools' || arg === '--no-tools=true') noTools = true;
      rewritten.push(arg);
    }
  }

  // If no --mode was specified at all, default to rpc-ui
  if (!modeFound) {
    rewritten.unshift('--mode', 'rpc-ui');
  }

  // OMP 19.2+ refuses *all* extensions in a restricted session. Explicit
  // --tools can still enable native task there, without its policy guard.
  const modelPolicy = createSubagentPolicy();
  if (noTools && toolsEnabled) throw new Error('Conflicting --no-tools values');
  if (noTools && modelPolicy.active && toolsListHasTask) {
    throw new Error('--no-tools cannot enforce the subagent model policy: OMP forbids the guard extension. Remove `task` from --tools or drop --no-tools.');
  }
  const routingEnabled = !noTools && !toolsFound && process.env.OMPT3_DELEGATE_TASKS !== '0';
  let requiredHook;
  if (!noTools) {
    appendSystemPrompt(rewritten, modelPolicy.prompt);
    if (routingEnabled) appendSystemPrompt(rewritten, DELEGATION_POLICY);
    const hook = subagentPolicyArgs(modelPolicy, routingEnabled);
    rewritten.push(...hook.args);
    requiredHook = hook.requiredHook;
  }

  // Opt-in native concurrency overlay on the sole final launch.
  const capArgs = subagentCapArgs(process.env.OMPT3_MAX_SUBAGENTS);
  rewritten.push(...capArgs);

  return {
    action: 'proxy',
    ompArgs: rewritten,
    noTools,
    delegation: { routingEnabled, requiredHook }
  };
}

/**
 * Cache path for the shim-managed subagent-concurrency overlay, keyed by
 * the cap value: concurrent shims with the same cap share one immutable
 * file (no last-writer-wins), different caps get different files.
 */
function subagentOverlayPath(max) {
  return path.join(shimCacheDir(), `subagent-limits-${max}.yml`);
}

/**
 * Builds the extra omp argv for the opt-in subagent concurrency cap.
 *
 * omp natively enforces `task.maxConcurrency` — its task-tool semaphore
 * queues excess spawns until a slot frees — and derives the
 * "Max N concurrent subagents; excess queue." line of its own system
 * prompt from the same setting (live-verified against omp 18.12.3: an
 * overlay with maxConcurrency 2 made the model quote that exact line).
 * One repeatable `--config` overlay therefore both enforces the cap and
 * tells the lead agent about it; subagents are in-process tasks sharing
 * omp's single V8 heap, so bounding live children bounds the peak that
 * OOM-killed long fan-out sessions.
 *
 * Returns [] unless `rawValue` is a plain decimal positive integer
 * (`/^\d+$/` — no `0x10`, no `1e3`, no padded whitespace) that also fits
 * in a safe integer — every default
 * launch (and every invalid value, warned about on stderr with the value
 * control-character-sanitized) injects nothing. The overlay is written
 * atomically (temp + rename, so a concurrent reader never sees a torn
 * file and a pre-existing symlink at the target is replaced, not
 * followed); if the cache dir is unwritable the shim warns and launches
 * WITHOUT the cap rather than dying — availability over enforcement.
 * `--config` is repeatable in omp, so this never collides with
 * user-passed overlays.
 * @param {string|undefined} rawValue process.env.OMPT3_MAX_SUBAGENTS
 * @returns {string[]} argv items to append ('--config', <path>)
 */
function subagentCapArgs(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return [];
  if (!/^\d+$/.test(rawValue) || Number(rawValue) < 1 || !Number.isSafeInteger(Number(rawValue))) {
    const shown = String(rawValue).replace(/[\u0000-\u001f\u007f]/g, '?');
    console.error(`[omp-t3] Ignoring OMPT3_MAX_SUBAGENTS='${shown}': expected a plain positive integer (e.g. 5).`);
    return [];
  }
  const max = Number(rawValue);
  try {
    const overlayPath = subagentOverlayPath(max);
    fs.mkdirSync(path.dirname(overlayPath), { recursive: true });
    atomicWriteFileSync(overlayPath, `task:\n  maxConcurrency: ${max}\n`);
    return ['--config', overlayPath];
  } catch (err) {
    console.error(`[omp-t3] OMPT3_MAX_SUBAGENTS=${max} ignored: cannot write the config overlay (${err.message}); launching without the cap.`);
    return [];
  }
}

/**
 * Resolves the path to the real omp executable.
 * @returns {string} Absolute path to omp binary
 */
function resolveOmpPath() {
  if (process.env.OMP_PATH && fs.existsSync(process.env.OMP_PATH)) {
    return process.env.OMP_PATH;
  }

  // Try which/where
  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const resolved = execFileSync(whichCmd, ['omp'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\r?\n/)[0];
    if (resolved && fs.existsSync(resolved)) {
      return resolved;
    }
  } catch {
    // Ignore and fallback to well-known locations
  }

  const commonLocations = [
    '/home/linuxbrew/.linuxbrew/bin/omp',
    '/opt/homebrew/bin/omp',
    '/usr/local/bin/omp',
    '/usr/bin/omp'
  ];

  for (const loc of commonLocations) {
    if (fs.existsSync(loc)) {
      return loc;
    }
  }

  throw new Error('Could not locate "omp" binary in PATH or standard directories. Please set OMP_PATH environment variable.');
}

/**
 * Derives the shim's version identity from package.json.
 *
 * Version scheme: `<pi-major>.<pi-minor>.<pi-patch>-<iteration>` (npm-legal
 * encoding of a 4th iteration level; npm rejects literal `1.3.0.1`). The first
 * three segments track the upstream Pi release this shim iteration targets;
 * the prerelease segment is the shim's own publish counter.
 *
 * T3's provider gate parses only the first `\d+\.\d+\.\d+` token of the
 * `--version` output; the CLI uses the Pi base by default.
 * @param {string} [version] package.json version
 * @returns {{ piBase: string, iteration: string, full: string } | null}
 */
function shimVersionInfo(version = pkg.version) {
  const m = /^(\d+\.\d+\.\d+)(?:-(\d+))?$/.exec(version);
  if (!m) return null;
  return { piBase: m[1], iteration: m[2] || '0', full: version };
}

module.exports = {
  parseArgs,
  resolveOmpPath,
  shimVersionInfo,
  subagentOverlayPath,
  subagentCapArgs,
  DELEGATION_POLICY
};
