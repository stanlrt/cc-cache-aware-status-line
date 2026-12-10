'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function cavemanBadge() {
  const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const directories = [__dirname, claudeDir];
  for (const dir of directories) {
    let mode;
    try {
      mode = fs.readFileSync(path.join(dir, '.caveman-active'), 'utf8').trim().toLowerCase();
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      return '';
    }
    const badges = {
      lite: '🗿', full: '🗿🗿', caveman: '🗿🗿',
      ultra: '🗿🗿🗿', ultracave: '🗿🗿🗿',
      'wenyan-lite': '🗿📜', wenyan: '🗿🗿📜', 'wenyan-full': '🗿🗿📜', megacave: '🗿🗿📜',
      'wenyan-ultra': '🗿🗿🗿📜',
    };
    return Object.prototype.hasOwnProperty.call(badges, mode) ? badges[mode] : '';
  }
  return '';
}

function gitStatus(cwd) {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return Promise.resolve(null);
  return new Promise(resolve => {
    const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
    execFile('git', ['-c', 'core.fsmonitor=false', 'status', '--porcelain=v1', '-bz',
      '--untracked-files=normal'], { cwd, env, timeout: 800, maxBuffer: 1024 * 1024, windowsHide: true },
    (error, output) => {
      if (error || !output.startsWith('## ')) return resolve(null);
      const [header, ...entries] = output.split('\0');
      const [name, upstream] = header.slice(3).replace(/^No commits yet on |^Initial commit on /, '').split('...');
      const details = {
        branch: name === 'HEAD (no branch)' ? 'detached HEAD' : name,
        ahead: Number(upstream?.match(/\bahead (\d+)/)?.[1] ?? 0),
        behind: Number(upstream?.match(/\bbehind (\d+)/)?.[1] ?? 0),
        staged: 0,
        modified: 0,
        untracked: 0,
        conflicts: 0,
      };
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[index];
        if (!entry) continue;
        const code = entry.slice(0, 2);
        if (code === '??') details.untracked++;
        else if (/^(DD|AU|UD|UA|DU|AA|UU)$/.test(code)) details.conflicts++;
        else {
          if (code[0] !== ' ') details.staged++;
          if (code[1] !== ' ') details.modified++;
          // Porcelain -z puts the original path in a separate record.
          if (/[RC]/.test(code)) index++;
        }
      }
      resolve(details);
    });
  });
}

function safeText(value) {
  return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 1024);
}

function tokenCount(value) {
  if (value >= 1e6) return Number((value / 1e6).toFixed(1)) + 'm';
  if (value >= 1e3) return Number((value / 1e3).toFixed(1)) + 'k';
  return String(value);
}

function percent(value) {
  return Math.round(Math.max(0, Math.min(100, value)));
}

function configuredCompactionPercent(windowSize) {
  const value = process.env.AGY_CLI_AUTO_COMPACT_OVERRIDE?.trim();
  if (!value) return null;
  const match = /^(\d+(?:\.\d+)?)([%km])?$/i.exec(value);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  const tokens = amount * (unit === 'k' ? 1000 : unit === 'm' ? 1e6 : 1);
  const fraction = unit === '%' ? amount : 100 * tokens / windowSize;
  return Number.isFinite(fraction) && fraction > 0 && fraction <= 100 ? fraction : null;
}

function layoutPreference() {
  try {
    const mode = fs.readFileSync(path.join(__dirname, '.statusline-mode'), 'utf8').trim();
    if (mode === 'compact' || mode === 'full') return mode;
  } catch {
    // Use flags or the terminal width if the optional override cannot be read.
  }
  if (process.argv.includes('--compact')) return 'compact';
  if (process.argv.includes('--full')) return 'full';
  return 'auto';
}

function resetTime(seconds) {
  if (!Number.isFinite(seconds)) return '';
  const minutes = Math.ceil(Math.max(0, seconds) / 60);
  if (minutes < 60) return minutes + 'm';
  const hours = Math.ceil(minutes / 60);
  return hours < 48 ? hours + 'h' : Math.ceil(hours / 24) + 'd';
}

function color(code, text) {
  if (!code || process.env.NO_COLOR !== undefined) return text;
  return '\x1b[' + code + 'm' + text + '\x1b[0m';
}

function render(state, git, compact, badge) {
  const items = [];
  const add = (value, code) => items.push({ text: safeText(value), code });
  if (badge) add(badge);
  const model = state.model?.display_name || state.model?.id || 'Antigravity';
  const effort = state.model?.effort;
  add(effort && !model.toLowerCase().endsWith('(' + effort.toLowerCase() + ')') ? model + ' ' + effort : model, 36);

  const context = state.context_window;
  const contextPercent = context?.used_percentage ??
    (Number.isFinite(context?.remaining_percentage) ? 100 - context.remaining_percentage : null);
  if (Number.isFinite(contextPercent) && context.context_window_size !== 0) {
    const used = percent(contextPercent);
    const blocks = Math.round(used / 10);
    const bar = '█'.repeat(blocks) + '░'.repeat(10 - blocks);
    const threshold = configuredCompactionPercent(context.context_window_size);
    const thresholdLabel = threshold === null ? '' : ' (auto ' + percent(threshold) + '%)';
    const warning = used >= 75 || (threshold !== null && contextPercent >= threshold);
    add((compact ? 'ctx ' : bar + ' ctx ') + used + '%' + thresholdLabel,
      warning ? 31 : used >= 50 ? 33 : 37);
  }

  const usage = context?.current_usage;
  if (Number.isFinite(usage?.cache_read_input_tokens)) {
    const reads = usage.cache_read_input_tokens;
    const fresh = usage.input_tokens;
    const writes = usage.cache_creation_input_tokens;
    const bust = reads === 0 && (fresh ?? 0) + (writes ?? 0) > 200;
    if (bust) add('BUST', 31);
    if ((!compact || !bust) && Number.isFinite(fresh) && reads + fresh > 0) {
      const hit = percent(100 * reads / (reads + fresh));
      add((compact ? 'h' : 'hit:') + hit + '%', hit >= 50 ? 32 : hit > 0 ? 33 : 31);
    }
    if (!compact && Number.isFinite(fresh)) add('fresh:' + tokenCount(fresh), 90);
    if (!compact && writes > 0) add('write:' + tokenCount(writes), 90);
  }

  if (git) {
    add('⎇ ' + git.branch, 36);
    if (!compact) {
      const changes = [
        ['+', git.staged, 32], ['~', git.modified, 33], ['?', git.untracked, 90],
        ['!', git.conflicts, 31], ['↑', git.ahead, 35], ['↓', git.behind, 35],
      ];
      for (const [prefix, count, code] of changes) if (count) add(prefix + count, code);
    }
  }

  const dollars = state.cost?.total_usd;
  if (Number.isFinite(dollars) && dollars >= 0) {
    const amount = dollars > 0 && dollars < 0.0001 ? '<$0.0001' : '$' + dollars.toFixed(4);
    add((state.cost.estimated ? '≈' : '') + amount, 35);
  }

  for (const [id, bucket] of Object.entries(state.quota ?? {})) {
    if (!bucket || bucket.disabled) continue;
    const name = id.replace(/^gemini-/, '');
    const reset = resetTime(bucket.reset_in_seconds);
    const countdown = reset && !compact ? ' ↻' + reset : '';
    if (Number.isFinite(bucket.remaining_fraction)) {
      const remaining = percent(bucket.remaining_fraction * 100);
      add(name + ' ' + remaining + '% left' + countdown, remaining <= 10 ? 31 : remaining <= 25 ? 33 : 32);
    } else if (Number.isFinite(bucket.remaining_amount)) {
      add(name + ' ' + tokenCount(bucket.remaining_amount) + ' left' + countdown, 32);
    }
  }

  const cwd = state.workspace?.current_dir || state.cwd;
  if (typeof cwd === 'string' && cwd) {
    const home = os.homedir();
    add(cwd === home || cwd.startsWith(home + path.sep) ? '~' + cwd.slice(home.length) : cwd, 34);
  }
  return items;
}

async function main() {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    return;
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) return;
  const cwd = state.workspace?.current_dir || state.cwd;
  const git = state.vcs?.type && state.vcs.type !== 'git' ? null : await gitStatus(cwd);
  const width = state.terminal_width || 120;
  const badge = cavemanBadge();
  const layout = layoutPreference();
  let fields = render(state, git, layout === 'compact', badge);
  const extraBadgeColumns = Array.from(badge).length;
  const length = fields.reduce((size, field) => size + Array.from(field.text).length, extraBadgeColumns) +
    (fields.length - 1) * 3;
  if (layout === 'auto' && length > width - 2) {
    fields = render(state, git, true, badge);
  }
  console.log(fields.map(field => color(field.code, field.text)).join(' │ '));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
