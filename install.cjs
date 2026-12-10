#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');

function onPath(name) {
  const extensions = process.platform === 'win32'
    ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';')
    : [''];
  return (process.env.PATH || '').split(path.delimiter).some(dir => extensions.some(ext => {
    if (!dir) return false;
    try {
      const file = path.join(dir.replace(/^"(.*)"$/, '$1'), name + ext);
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  }));
}

function main() {
  const { values, positionals } = parseArgs({
    options: {
      agent: { type: 'string', multiple: true },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('Usage: cache-aware-status-line [install|update] [--agent claude|codex|agy|all] [--dry-run]');
    return;
  }
  if (positionals.length > 1 || (positionals.length && !['install', 'update'].includes(positionals[0]))) {
    throw new Error('Expected install or update. See --help.');
  }

  const home = os.homedir();
  const agySettings = process.env.AGY_STATUSLINE_SETTINGS ||
    path.join(home, '.gemini', 'antigravity-cli', 'settings.json');
  const agents = {
    claude: {
      settings: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'settings.json'),
      args: ['statusline-command.js', 'init'],
    },
    codex: {
      settings: path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'config.toml'),
      args: ['adapters/codex/statusline-install.js', '--rich', '--preserve-layout'],
    },
    agy: {
      settings: agySettings,
      args: ['adapters/agy/install.cjs', '--config', agySettings, '--preserve-layout'],
    },
  };
  const names = Object.keys(agents);
  const requested = values.agent || [];
  for (const name of requested) {
    if (name !== 'all' && !names.includes(name)) throw new Error('Unknown agent: ' + name);
  }
  const selected = requested.includes('all') ? names : requested.length
    ? [...new Set(requested)]
    : names.filter(name => onPath(name) || fs.existsSync(agents[name].settings));

  if (!selected.length) throw new Error('No supported CLI found. To choose a target, use --agent claude, codex, agy, or all.');

  const failures = [];
  for (const name of selected) {
    const { settings, args: [script, ...args] } = agents[name];
    console.log((values['dry-run'] ? 'Would configure ' : 'Configuring ') + name + ' at ' + settings);
    if (values['dry-run']) continue;
    const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { stdio: 'inherit' });
    if (result.status !== 0) {
      failures.push(name);
      if (result.error) console.error(result.error.message);
    }
  }
  if (failures.length) throw new Error('Installation failed for: ' + failures.join(', '));
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
