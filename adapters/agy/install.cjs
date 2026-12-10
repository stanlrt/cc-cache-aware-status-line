#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { parseArgs } = require('node:util');

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function write(file, contents) {
  const temp = file + '.tmp.' + randomUUID();
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function commandFor(args) {
  if (process.platform === 'win32') {
    // The outer pair is consumed by cmd.exe; the inner pairs protect paths.
    if (args.some(arg => /["%!\r\n]/.test(arg))) {
      throw new Error('Node and the renderer must have paths usable by cmd.exe.');
    }
    return '"' + args.map(arg => '"' + arg + '"').join(' ') + '"';
  }
  return args.map(arg => "'" + arg.replaceAll("'", "'\\''") + "'").join(' ');
}

function main() {
  const { values, positionals } = parseArgs({
    options: {
      compact: { type: 'boolean' },
      full: { type: 'boolean' },
      stack: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      'preserve-layout': { type: 'boolean' },
      config: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('Usage: simple-agy-status-line [install] [--compact | --full] [--stack] [--dry-run] [--config <path>]');
    return;
  }
  if (positionals.length > 1 || (positionals.length && positionals[0] !== 'install')) {
    throw new Error('Expected the install command. See --help.');
  }
  if (values.compact && values.full) throw new Error('Choose either --compact or --full.');

  const requested = path.resolve(values.config ?? path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json'));
  const config = fs.existsSync(requested) ? fs.realpathSync(requested) : requested;
  const dir = path.dirname(config);
  const renderer = path.join(dir, 'simple-agy-status-line.cjs');
  if (config === renderer) throw new Error('The config path must differ from the renderer path.');
  const original = read(config);
  const settings = original === null ? {} : JSON.parse(original.replace(/^\uFEFF/, ''));
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('Expected a JSON settings object in ' + config);
  }
  const previous = settings.statusLine;
  const args = [process.execPath, renderer];
  if (values.compact) args.push('--compact');
  if (values.full) args.push('--full');
  if (values['preserve-layout'] && !values.compact && !values.full &&
      typeof previous?.command === 'string' && previous.command.includes('simple-agy-status-line.cjs')) {
    const layout = previous.command.match(/["' ](--compact|--full)(?=["' ]|$)/)?.[1];
    if (layout) args.push(layout);
  }
  const statusLine = { type: 'command', command: commandFor(args), enabled: true };
  if (values.stack) statusLine.stack_with_default = true;
  const updated = {
    ...(previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {}),
    ...statusLine,
  };
  settings.statusLine = updated;
  if (values['dry-run']) {
    console.log(JSON.stringify({ statusLine: updated }, null, 2));
    return;
  }

  const source = fs.readFileSync(path.join(__dirname, 'statusline.cjs'), 'utf8');
  fs.mkdirSync(dir, { recursive: true });
  const lock = config + '.simple-agy-status-line.lock';
  const descriptor = fs.openSync(lock, 'wx', 0o600);
  try {
    if (read(config) !== original) throw new Error('Settings changed during installation. Run the installer again.');
    if (read(renderer) !== source) write(renderer, source);
    if (JSON.stringify(previous) !== JSON.stringify(updated)) {
      if (original !== null) {
        const backup = config + '.bak.' + randomUUID();
        fs.writeFileSync(backup, original, { flag: 'wx', mode: 0o600 });
        console.log('Backed up ' + backup);
      }
      write(config, JSON.stringify(settings, null, 2) + '\n');
    }
    console.log('Installed the status line in ' + config + '. Restart agy to see it.');
  } finally {
    fs.closeSync(descriptor);
    fs.unlinkSync(lock);
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
