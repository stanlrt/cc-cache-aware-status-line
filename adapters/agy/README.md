# Simple AGY Status Line

A cache-aware footer for Google Antigravity CLI (`agy`).

```text
Gemini (Medium) │ ████████░░ ctx 78% │ hit:87% │ fresh:1.3k │ write:100 │ ⎇ main │ +1 │ ~2 │ ?1 │ ≈$0.1234 │ weekly 62% left ↻1h │ ~/projects/demo
```

## Install

Requires Node.js 18+, Git for the GitHub install and worktree indicators, and an Antigravity CLI with custom status-line support. Tested with the `agy` 1.5.28 installer and status-line payload contract.

```sh
npx -y github:stanlrt/cache-aware-status-line --agent agy
```

Restart `agy`. For the installer flags below, run `node adapters/agy/install.cjs` from the repository root. The installer copies a local renderer beside `~/.gemini/antigravity-cli/settings.json`, configures `statusLine.command`, and backs up the old settings when they change. Running the installer again applies updates or changes the layout.

- `--compact` always shows the compact layout. By default, the footer switches to compact when the full line exceeds the reported terminal width.
- `--full` keeps the full layout at narrow widths. Write `compact` or `full` to `.statusline-mode` beside the installed renderer to override the layout on refresh.
- `--stack` shows the custom line below Antigravity’s built-in line.
- `--dry-run` prints the planned `statusLine` entry without writing it.
- `--config <path>` points the installer at another settings file.

From the repository root, run `node install.cjs --agent agy` to install or `npm test` to test. Use `/statusline disable` in Antigravity to return to the built-in footer.

## Fields

| Field | Meaning |
| --- | --- |
| Context | Context-window percentage reported by the CLI, plus the configured auto-compaction threshold when `AGY_CLI_AUTO_COMPACT_OVERRIDE` is set |
| Cache | Last reported request’s cache-read share and fresh and cache-write token counts. `BUST` signals zero cache reads and more than 200 fresh or cache-write tokens combined. |
| Git | Current branch, staged (`+`), modified (`~`), untracked (`?`), and conflicted (`!`) files, and differences from local upstream refs (`↑`/`↓`) |
| Cost | Session cost reported by Antigravity, with `≈` when marked estimated |
| Quota | Remaining allowance and reset countdown from Antigravity’s quota buckets |
| Directory | Current workspace path |

Unavailable fields are omitted. Compact mode hides the context bar, detailed token and Git counts, and quota countdowns. The working directory stays visible. Antigravity’s payload supplies quota buckets and has no advisor-model field. Its default auto-compaction threshold is visible in Antigravity’s `/context`. [Antigravity status-line documentation](https://antigravity.google/docs/cli/statusline/)

## Caveman badge

The footer shows 🗿, 🗿🗿, or 🗿🗿🗿 for lite, full, or ultra. It also recognizes Caveman 5.x mode names and adds 📜 for classical Chinese. It reads `.caveman-active` beside the installed renderer first, then the shared Claude marker at `~/.claude/.caveman-active` (or under `CLAUDE_CONFIG_DIR`). Use a local marker containing `off` to hide the badge for Antigravity. The badge reflects the marker and does not change agent behavior.
