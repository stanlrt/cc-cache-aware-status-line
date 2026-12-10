#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const SERVER = 'simple-codex-status-line';
const PROVIDER_FILE = SERVER + '.cjs';

const c = (code, s) => `\x1b[${code}m${s}\x1b[0m`;

const DEFAULT_STATUS = [
  'model-with-reasoning',
  'context-used',
  'used-tokens',
  'git-branch',
  'current-dir',
];

const COMPACT_STATUS = [
  'model-with-reasoning',
  'context-used',
  'git-branch',
  'current-dir',
];

const LIMIT_STATUS = [
  'model-with-reasoning',
  'fast-mode',
  'context-used',
  'used-tokens',
  'five-hour-limit',
  'weekly-limit',
  'git-branch',
  'current-dir',
];

const DEFAULT_TITLE = [
  'project',
  'git-branch',
  'model-with-reasoning',
];

function usage() {
  console.log(`Usage: simple-codex-status-line [install] [options]

Installs the closest native Codex TUI status line in ~/.codex/config.toml.

Options:
  --rich           Install the custom cache-aware footer (Codex 0.175+).
  --compact        Use a shorter footer.
  --limits         Include fast mode and rate-limit widgets.
  --title          Also configure the terminal title.
  --dry-run        Print the TOML changes without writing.
  --config <path>  Edit a specific config.toml.
  --print          Print only the status_line TOML value.
  -h, --help       Show this help.
`);
}

function parseArgs(argv) {
  const args = {
    rich: false,
    compact: false,
    limits: false,
    title: false,
    dryRun: false,
    print: false,
    preserveLayout: false,
    configPath: '',
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === 'install' || arg === 'init') continue;
    if (arg === '--rich') args.rich = true;
    else if (arg === '--compact') args.compact = true;
    else if (arg === '--limits') args.limits = true;
    else if (arg === '--title') args.title = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--print') args.print = true;
    else if (arg === '--preserve-layout') args.preserveLayout = true;
    else if (arg === '--config') {
      args.configPath = argv[++i];
      if (!args.configPath || args.configPath.startsWith('--')) throw new Error('--config requires a path.');
    }
    else if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    } else {
      console.error(c(31, 'x') + ` Unknown argument: ${arg}`);
      usage();
      process.exit(1);
    }
  }

  return args;
}

function tomlArray(values) {
  return '[' + values.map(v => JSON.stringify(v)).join(', ') + ']';
}

function codexConfigPath(explicitPath) {
  if (explicitPath) return path.resolve(explicitPath);
  const home = process.env.CODEX_HOME ||
    process.env.HOME ||
    process.env.USERPROFILE ||
    '';
  if (!home) throw new Error('Could not determine home directory. Set CODEX_HOME or pass --config.');
  return process.env.CODEX_HOME
    ? path.join(home, 'config.toml')
    : path.join(home, '.codex', 'config.toml');
}

function setTomlValue(text, section, key, value, parse) {
  const entries = parse(text).body[0].body;
  const keyNames = node => node.key.keys.map(part => part.name ?? part.value);
  const equal = (left, right) => left.length === right.length &&
    left.every((part, index) => part === right[index]);
  const replace = ([start, end], content) => text.slice(0, start) + content + text.slice(end);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const assignment = key + ' = ' + value;

  // Inline tables and dotted assignments are also valid ways to write Codex settings.
  function findAssignment(scope, segments) {
    for (const entry of scope.body) {
      if (entry.type !== 'TOMLKeyValue') continue;
      const names = keyNames(entry);
      if (equal(names, segments)) return replace(entry.value.range, value);
      if (entry.value.type === 'TOMLInlineTable' && names.length < segments.length &&
          equal(names, segments.slice(0, names.length))) {
        const inline = entry.value;
        const remaining = segments.slice(names.length);
        const found = findAssignment(inline, remaining);
        if (found !== undefined) return found;
        const last = inline.body[inline.body.length - 1];
        const at = last ? last.range[1] : inline.range[0] + 1;
        return replace([at, at], (last ? ', ' : '') + remaining.join('.') + ' = ' + value);
      }
    }
  }

  const root = { body: entries };
  const existing = findAssignment(root, [...section, key]);
  if (existing !== undefined) return existing;

  // Pick the closest explicitly defined ancestor, or the document root.
  const table = entries.filter(entry => entry.type === 'TOMLTable' && entry.kind === 'standard' &&
    equal(keyNames(entry), section.slice(0, keyNames(entry).length)))
    .sort((left, right) => keyNames(right).length - keyNames(left).length)[0];
  const prefix = table ? keyNames(table) : [];
  const relative = [...section.slice(prefix.length), key];
  if (table) {
    const found = findAssignment(table, relative);
    if (found !== undefined) return found;
    const end = text.indexOf('\n', table.range[1]);
    return end < 0
      ? text + eol + relative.join('.') + ' = ' + value + eol
      : replace([end + 1, end + 1], relative.join('.') + ' = ' + value + eol);
  }

  if (entries.some(entry => entry.type === 'TOMLKeyValue' && keyNames(entry)[0] === section[0])) {
    const firstTable = entries.find(entry => entry.type === 'TOMLTable');
    const at = firstTable ? text.lastIndexOf('\n', firstTable.range[0] - 1) + 1 : text.length;
    const separator = at && text[at - 1] !== '\n' ? eol : '';
    return replace([at, at], separator + relative.join('.') + ' = ' + value + eol);
  }

  const separator = text ? (text.endsWith('\n') ? eol : eol + eol) : '';
  return text + separator + '[' + section.join('.') + ']' + eol + assignment + eol;
}

function readFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function writeAtomically(file, content, mode) {
  const temp = file + '.tmp.' + randomUUID();
  try {
    fs.writeFileSync(temp, content, { flag: 'wx', mode });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function install(configPath, args, statusItems) {
  const { parseTOML, getStaticTOMLValue } = require('toml-eslint-parser');
  const original = readFile(configPath);
  let updated = original ?? '';
  try {
    parseTOML(updated);
  } catch {
    // The old installer could join the table header and assignment on a reinstall.
    updated = updated.replace(/^([ \t]*\[tui\])[ \t]*(status_line[ \t]*=)/m,
      '$1' + (updated.includes('\r\n') ? '\r\n' : '\n') + '$2');
    parseTOML(updated);
  }

  const current = getStaticTOMLValue(parseTOML(updated));
  const existingArgs = current.mcp_servers?.[SERVER]?.args;
  const compact = args.compact || (args.preserveLayout && Array.isArray(existingArgs) &&
    existingArgs.includes('--compact'));
  if (compact && !args.limits) statusItems = COMPACT_STATUS;

  const set = (section, key, value) => {
    updated = setTomlValue(updated, section, key, value, parseTOML);
  };
  set(['tui'], 'status_line', tomlArray(statusItems));
  if (args.title) set(['tui'], 'terminal_title', tomlArray(DEFAULT_TITLE));

  const dir = path.dirname(configPath);
  const providerPath = path.join(dir, PROVIDER_FILE);
  if (args.rich) {
    set(['tui'], 'status_line_provider', '{ server = "' + SERVER + '", tool = "statusline" }');
    set(['features'], 'tui_extensions_statusline', 'true');
    const server = ['mcp_servers', SERVER];
    set(server, 'command', JSON.stringify(process.execPath));
    set(server, 'args', tomlArray(compact ? [providerPath, '--compact'] : [providerPath]));
    set(server, 'enabled', 'true');
  } else {
    // Only switch off our provider. Leave any independently configured provider selected.
    const selected = current.tui?.status_line_provider;
    if (selected?.server === SERVER) set(['tui'], 'status_line_provider', '"default"');
  }
  parseTOML(updated);
  if (args.dryRun) {
    process.stdout.write(updated);
    return;
  }

  const provider = args.rich ? fs.readFileSync(path.join(__dirname, 'statusline-provider.cjs'), 'utf8') : null;
  fs.mkdirSync(dir, { recursive: true });
  const lock = configPath + '.' + SERVER + '.lock';
  const lockFd = fs.openSync(lock, 'wx', 0o600);
  try {
    if (readFile(configPath) !== original) throw new Error('Config changed during installation. Run the installer again.');
    if (provider !== null && readFile(providerPath) !== provider) {
      writeAtomically(providerPath, provider, 0o600);
    }
    if (updated !== original) {
      if (original !== null) {
        const backup = configPath + '.bak.' + randomUUID();
        fs.copyFileSync(configPath, backup, fs.constants.COPYFILE_EXCL);
        console.log(c(32, '✓') + ` Backed up ${backup}`);
      }
      const mode = original === null ? 0o600 : fs.statSync(configPath).mode & 0o777;
      writeAtomically(configPath, updated, mode);
      console.log(c(32, '✓') + ` Updated ${configPath}`);
    } else {
      console.log(c(32, '✓') + ` Config already up to date at ${configPath}`);
    }
  } finally {
    fs.closeSync(lockFd);
    fs.unlinkSync(lock);
  }
  console.log(c(90, '  Restart Codex to see the new footer.'));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const statusItems = args.limits ? LIMIT_STATUS : args.compact ? COMPACT_STATUS : DEFAULT_STATUS;

  if (args.print) {
    console.log(`status_line = ${tomlArray(statusItems)}`);
    return;
  }

  const configPath = codexConfigPath(args.configPath);
  // Preserve a symlink to a user-managed config when replacing the file atomically.
  const target = fs.existsSync(configPath) ? fs.realpathSync(configPath) : configPath;
  install(target, args, statusItems);
}

try {
  main();
} catch (e) {
  console.error(c(31, 'x') + ` ${e.message}`);
  process.exit(1);
}
