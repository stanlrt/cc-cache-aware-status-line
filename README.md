# Simple Codex Status Line

A cache-aware footer for Codex CLI, inspired by [Cache-Aware CC Status Line](https://github.com/stanlrt/cc-cache-aware-status-line).

```text
gpt-5.3-codex high  ████████░░ 78% ctx  thread hit 87%  fresh 1.2k  write 4k
⎇ main  +2  ~1  ?3  ↓2  $0.0042  5h 67%  7d 21%  ~/projects/myapp
```

## Install

Requires Node.js 14.17 or newer. The rich footer uses the experimental custom status line verified with Codex CLI 0.175.0. The GitHub install uses Git, and the footer uses Git to show worktree status.

```sh
npx --yes --package git+https://github.com/stanlrt/simple-codex-status-line.git simple-codex-status-line --rich
```

From a local checkout, run `npm ci` and then `node statusline-install.js --rich`.

Restart Codex. The installer enables the custom status line, registers the local MCP provider, and selects it. If you have another footer selected, open `/statusline` and choose **Cache-aware Codex status line**. With a remote app server, install on the app-server host.

Run again with `--rich --compact` for the shorter footer. Add `--title` to configure the terminal title. Use `--dry-run` to preview the TOML or `--config <path>` to target a different file. Existing configs are backed up when they change. To install from a locally packed npm tarball, run `npm pack` and then `npx --yes --package ./simple-codex-status-line-0.1.0.tgz simple-codex-status-line --rich`.

## What the footer shows

| Field | Meaning |
| --- | --- |
| Context bar | Current context-window use as reported by Codex |
| Thread hit, fresh, write | Cumulative cache-read share, uncached input tokens, and cache-write tokens for the current thread. Writes appear when nonzero. |
| Git | Branch plus staged (`+`), modified (`~`), untracked (`?`), and conflicted (`!`) files. Upstream counts use local tracking refs. |
| Cost or credits | The thread's dollar estimate or credit use when Codex supplies it |
| Rate limits | Consumed percentage for the account windows Codex supplies |
| Directory | The current workspace path |

Compact mode keeps the model, context percentage, cache hit rate, branch, cost or credits, and rate limits. It keeps the workspace path in Git worktrees. Write `compact` or `full` to `.statusline-mode` beside the installed renderer to override the layout on refresh. The Codex provider gets no terminal width, so it wraps on narrow terminals.

Codex supplies cumulative cache totals. Its provider payload has no per-request cache counts, advisor model, or effective auto-compaction threshold. Rate-limit percentages come from Codex’s account windows.

## Built-in footer

Run the installer without `--rich` to use the built-in footer with model, reasoning level, context use, used tokens, Git branch, and directory. This also switches back to the built-in display if this package's custom provider is currently selected.

```sh
node statusline-install.js
node statusline-install.js --compact
node statusline-install.js --limits --title
node statusline-install.js --print
```

Restart Codex after making changes.

## Caveman badge

The footer shows 🗿, 🗿🗿, or 🗿🗿🗿 for lite, full, or ultra. It reads `.caveman-active` beside the installed renderer first, then the shared Claude marker at `~/.claude/.caveman-active` (or under `CLAUDE_CONFIG_DIR`). Use a local marker containing `off` to hide the badge for Codex. The badge reflects the marker and does not change agent behavior.
