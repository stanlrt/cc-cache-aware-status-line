'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { parseTOML, getStaticTOMLValue } = require('toml-eslint-parser');

const cli = path.resolve(__dirname, '../install.cjs');

test('auto-detects all three configs and updates them idempotently', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'unified-footer-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const claude = path.join(root, 'claude', 'settings.json');
  const codex = path.join(root, 'codex', 'config.toml');
  const agy = path.join(root, 'agy', 'settings.json');
  for (const file of [claude, codex, agy]) fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(claude, JSON.stringify({
    statusLine: { padding: 2 },
    hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'my-session-hook' }] }] },
  }));
  fs.writeFileSync(codex, '[mcp_servers.simple-codex-status-line]\nargs = ["existing.cjs", "--compact"]\n');
  fs.writeFileSync(agy, '{"statusLine":{"command":"node simple-agy-status-line.cjs --full","padding":1}}');
  const env = { ...process.env, PATH: '', CLAUDE_CONFIG_DIR: path.dirname(claude),
    CODEX_HOME: path.dirname(codex), AGY_STATUSLINE_SETTINGS: agy };
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
  assert.match(run('--dry-run').stdout, /Would configure claude[\s\S]*Would configure codex[\s\S]*Would configure agy/);
  assert.equal(fs.readdirSync(path.dirname(agy)).length, 1);
  assert.doesNotMatch(run('--dry-run', '--agent', 'codex').stdout, /Would configure claude/);

  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const c = JSON.parse(fs.readFileSync(claude, 'utf8'));
  assert.equal(c.statusLine.padding, 2);
  assert.equal(c.hooks.SessionStart.length, 2);
  assert.equal(c.hooks.SessionStart[0].hooks[0].command, 'my-session-hook');
  const x = getStaticTOMLValue(parseTOML(fs.readFileSync(codex, 'utf8')));
  assert.equal(x.tui.status_line_provider.server, 'simple-codex-status-line');
  assert.equal(x.mcp_servers['simple-codex-status-line'].args[1], '--compact');
  const a = JSON.parse(fs.readFileSync(agy, 'utf8'));
  assert.equal(a.statusLine.padding, 1);
  assert.match(a.statusLine.command, /--full/);
  for (const [file, renderer] of [[claude, 'simple-claude-code-status-line.js'],
    [codex, 'simple-codex-status-line.cjs'], [agy, 'simple-agy-status-line.cjs']]) {
    assert.ok(fs.existsSync(path.join(path.dirname(file), renderer)));
  }

  const second = run('update');
  assert.equal(second.status, 0, second.stderr);
  for (const file of [claude, codex, agy]) {
    assert.equal(fs.readdirSync(path.dirname(file)).filter(name => name.startsWith(path.basename(file) + '.bak.')).length, 1);
  }

  fs.writeFileSync(claude, '{');
  const failure = run();
  assert.match(failure.stderr, /Installation failed for: claude/);
  assert.equal(failure.status, 1);
  assert.equal(fs.readFileSync(claude, 'utf8'), '{');
  assert.match(failure.stdout, /Configuring agy/);
});
