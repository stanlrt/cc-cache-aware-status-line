'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const NAME = 'simple-codex-status-line';
const URI = 'ui://' + NAME + '/footer';
const STATE_KEY = 'com.openai/codex-statusline-state';
const PROTOCOL = '2025-06-18';
const defaultCompact = process.argv.includes('--compact');
let gitCache;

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

function useCompactLayout() {
  try {
    const mode = fs.readFileSync(path.join(__dirname, '.statusline-mode'), 'utf8').trim();
    if (mode === 'compact' || mode === 'full') return mode === 'compact';
  } catch {
    // Use the installer preference if the optional override cannot be read.
  }
  return defaultCompact;
}

function gitStatus(cwd) {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return Promise.resolve(null);
  if (gitCache?.cwd === cwd && Date.now() < gitCache.expires) return gitCache.value;

  const value = new Promise(resolve => {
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
  gitCache = { cwd, expires: Date.now() + 2000, value };
  return value;
}

function safeText(value) {
  return String(value).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 1024);
}

function tokenCount(value) {
  if (value >= 1e6) return Number((value / 1e6).toFixed(1)) + 'm';
  if (value >= 1e3) return Number((value / 1e3).toFixed(1)) + 'k';
  return String(value);
}

function duration(minutes) {
  if (minutes % 1440 === 0) return minutes / 1440 + 'd';
  if (minutes % 60 === 0) return minutes / 60 + 'h';
  return minutes + 'm';
}

function limitColor(percent, normal) {
  if (percent >= 75) return 'red';
  if (percent >= 50) return 'yellow';
  return normal;
}

async function render(state) {
  const compact = useCompactLayout();
  const thread = state?.thread ?? {};
  const model = thread.model ?? {};
  const context = thread.usage?.context ?? {};
  const total = thread.usage?.total;
  const cost = thread.usage?.cost;
  const cwd = thread.workspace?.cwd;
  const git = await gitStatus(cwd);
  const fields = [];
  const add = (value, color) => fields.push({
    type: 'text',
    props: { color },
    children: [safeText(value)],
  });

  const badge = cavemanBadge();
  if (badge) add(badge, 'status-metadata');
  add([model.display_name || model.id || 'Codex', model.reasoning_level].filter(Boolean).join(' '), 'status-model');

  if (Number.isFinite(context.used_percentage)) {
    const percent = context.used_percentage;
    const filled = Math.max(0, Math.min(10, Math.round(percent / 10)));
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
    add(compact ? 'ctx ' + percent + '%' : bar + ' ' + percent + '% ctx', limitColor(percent, 'status-usage'));
  }

  if (total?.total_input_tokens > 0 && Number.isFinite(total.cache_read_input_tokens)) {
    const hit = Math.round(100 * total.cache_read_input_tokens / total.total_input_tokens);
    add('thread hit ' + hit + '%', hit >= 50 ? 'green' : hit > 0 ? 'yellow' : 'red');
    if (!compact) {
      if (Number.isFinite(total.other_input_tokens)) add('fresh ' + tokenCount(total.other_input_tokens), 'status-usage');
      if (total.cache_write_input_tokens > 0) add('write ' + tokenCount(total.cache_write_input_tokens), 'status-usage');
    }
  }

  if (git) {
    add('⎇ ' + git.branch, 'status-branch');
    if (!compact) {
      for (const [prefix, count, color] of [
        ['+', git.staged, 'green'], ['~', git.modified, 'yellow'], ['?', git.untracked, 'status-metadata'],
        ['!', git.conflicts, 'red'], ['↑', git.ahead, 'status-branch'], ['↓', git.behind, 'status-branch'],
      ]) {
        if (count) add(prefix + count, color);
      }
    }
  }

  if (Number.isFinite(cost?.total_cost_usd)) {
    const usd = cost.total_cost_usd;
    add(usd > 0 && usd < 0.0001 ? '<$0.0001' : '$' + usd.toFixed(4), 'status-usage');
  } else if (Number.isFinite(cost?.total_credits)) {
    add(cost.total_credits.toFixed(2) + ' credits', 'status-usage');
  }

  const limits = state?.account?.rate_limits ?? [];
  const limit = limits.find(item => item.limit_id === 'codex') ?? limits[0];
  for (const [window, label] of [[limit?.primary_limit, 'primary'], [limit?.secondary_limit, 'secondary']]) {
    if (!Number.isFinite(window?.used_percent)) continue;
    const name = window.window_minutes > 0 ? duration(window.window_minutes) : label;
    add(name + ' ' + Math.round(window.used_percent) + '%', limitColor(window.used_percent, 'status-limit'));
  }

  if (typeof cwd === 'string' && cwd) {
    const home = os.homedir();
    const isHomePath = cwd === home || cwd.startsWith(home + path.sep);
    add(isHomePath ? '~' + cwd.slice(home.length) : cwd, 'status-path');
  }

  return { type: 'row', props: { gap: 2, wrap: 'wrap' }, children: fields };
}

const tool = {
  name: 'statusline',
  title: 'Cache-aware Codex status line',
  description: 'Shows context, cache usage, Git, cost, and rate limits in the Codex footer.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
};
const resource = { name: 'footer', uri: URI, mimeType: 'application/json' };

async function respond(method, params) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: PROTOCOL,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: NAME, version: '0.1.0' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: [tool] };
    case 'tools/call':
      if (params.name === tool.name) {
        return { content: [{ type: 'text', text: 'Status line resource: ' + URI }] };
      }
      break;
    case 'resources/list':
      return { resources: [resource] };
    case 'resources/templates/list':
      return { resourceTemplates: [] };
    case 'resources/read':
      if (params.uri === URI) {
        const tree = await render(params._meta?.[STATE_KEY]);
        return { contents: [{ uri: URI, mimeType: resource.mimeType, text: JSON.stringify(tree) }] };
      }
      break;
    default:
      throw { code: -32601, message: 'Method not found' };
  }

  throw { code: -32602, message: 'Invalid parameters' };
}

async function handle(line) {
  const reply = { jsonrpc: '2.0', id: null };
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return { ...reply, error: { code: -32700, message: 'Parse error' } };
  }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return { ...reply, error: { code: -32600, message: 'Invalid request' } };
  }
  if (!Object.prototype.hasOwnProperty.call(request, 'id')) return;
  reply.id = request.id;

  try {
    reply.result = await respond(request.method, request.params ?? {});
  } catch (error) {
    reply.error = typeof error.code === 'number' ? error : { code: -32603, message: 'Internal error' };
  }
  return reply;
}

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async line => {
  const reply = await handle(line);
  if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
});
