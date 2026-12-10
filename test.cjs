'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const node = (script, args, options) => execFileSync(process.execPath, [path.join(__dirname, script), ...args],
  { encoding: 'utf8', ...options });

test('installs an executable renderer, preserves settings, and makes one backup', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "agy footer '"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const config = path.join(temp, 'settings.json');
  const original = '{"editor":"vim","statusLine":{"enabled":false,"padding":1}}\n';
  fs.writeFileSync(config, original);
  const args = ['--config', config, '--compact'];
  assert.match(node('install.cjs', [...args, '--dry-run']), /--compact/);
  assert.equal(fs.readFileSync(config, 'utf8'), original);
  assert.deepEqual(fs.readdirSync(temp), ['settings.json']);
  node('install.cjs', args);
  node('install.cjs', args);
  const settings = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.equal(settings.editor, 'vim');
  assert.equal(settings.statusLine.enabled, true);
  assert.equal(settings.statusLine.padding, 1);
  const backups = fs.readdirSync(temp).filter(file => file.startsWith('settings.json.bak.'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(temp, backups[0]), 'utf8'), original);
  if (process.platform !== 'win32') {
    const rendered = execFileSync('sh', ['-c', settings.statusLine.command],
      { input: '{"model":{"display_name":"Test"}}', encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', CLAUDE_CONFIG_DIR: temp } });
    assert.equal(rendered, 'Test\n');
    const shared = path.join(temp, 'claude');
    fs.mkdirSync(shared);
    fs.writeFileSync(path.join(shared, '.caveman-active'), 'caveman');
    const renderBadge = () => execFileSync('sh', ['-c', settings.statusLine.command],
      { input: '{}', encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', CLAUDE_CONFIG_DIR: shared } });
    assert.equal(renderBadge(), '🗿🗿 │ Antigravity\n');
    fs.writeFileSync(path.join(temp, '.caveman-active'), 'wenyan-ultra');
    assert.equal(renderBadge(), '🗿🗿🗿 │ Antigravity\n');
    fs.writeFileSync(path.join(temp, '.caveman-active'), 'off');
    assert.equal(renderBadge(), 'Antigravity\n');
  }
  fs.writeFileSync(config, '{');
  const rejected = spawnSync(process.execPath, [path.join(__dirname, 'install.cjs'), ...args]);
  assert.equal(rejected.status, 1);
  assert.equal(fs.readFileSync(config, 'utf8'), '{');
});

test('formats Antigravity payloads and switches layouts with terminal width', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-git-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'test-branch');
  fs.writeFileSync(path.join(repo, 'staged'), 'one');
  git('add', 'staged');
  fs.appendFileSync(path.join(repo, 'staged'), 'two');
  fs.writeFileSync(path.join(repo, 'untracked'), '');
  const input = {
    workspace: { current_dir: repo },
    model: { display_name: 'Gemini (Medium)', effort: 'medium' },
    context_window: { context_window_size: 100000, used_percentage: 78,
      current_usage: { cache_read_input_tokens: 8700, cache_creation_input_tokens: 100, input_tokens: 1300 } },
    cost: { total_usd: 0.1234, estimated: true },
    quota: { 'gemini-weekly': { remaining_fraction: 0.62, reset_in_seconds: 3600 } },
  };
  const render = (width, args = []) => node('statusline.cjs', args, {
    input: JSON.stringify({ ...input, terminal_width: width }),
    env: { ...process.env, NO_COLOR: '1', CLAUDE_CONFIG_DIR: repo },
  }).trim();
  assert.equal(render(220), 'Gemini (Medium) │ ████████░░ ctx 78% │ hit:87% │ fresh:1.3k │ write:100 │ ' +
    '⎇ test-branch │ +1 │ ~1 │ ?1 │ ≈$0.1234 │ weekly 62% left ↻1h │ ' + repo);
  assert.equal(render(80), 'Gemini (Medium) │ ctx 78% │ hit:87% │ ⎇ test-branch │ ≈$0.1234 │ weekly 62% left');
  assert.equal(render(80, ['--full']), render(220));
  assert.equal(render(220, ['--compact']), render(80));
  assert.equal(node('statusline.cjs', [], { input: '{' }), '');
});
