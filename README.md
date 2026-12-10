# Cache-Aware Status Line

One installer for Claude Code, Codex CLI, and Google Antigravity CLI (`agy`). The footers show cache usage, context, Git, cost, and quota as reported by each host.

## Install or update

With Node.js 18.3+ and Git on your PATH, run:

```sh
npx -y github:stanlrt/cache-aware-status-line
```

With npm 12+, add `--allow-git=root` before `-y`.

The installer detects `claude`, `codex`, and `agy` on PATH or by an existing settings file, and configures every match. Run that same command to migrate an older install or get updates. Restart the affected CLIs. For a CLI attached to a remote app server, run the installer on that host.

- Preview the targets with `npx -y github:stanlrt/cache-aware-status-line --dry-run`.
- Select a target with `--agent claude`, `--agent codex`, or `--agent agy`. Repeat the flag to select multiple targets, or pass `--agent all` for all three.
- The installer honors `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. To point the installer at another AGY settings file, set `AGY_STATUSLINE_SETTINGS` to its path.
- From a checkout, run `npm ci` and then `node install.cjs`. Run `npm test` to verify the adapters.

| CLI | Where to find details |
| --- | --- |
| Claude Code | [Claude features](#claude-code) |
| Codex CLI | [Codex adapter](adapters/codex/README.md) |
| Google Antigravity CLI | [AGY adapter](adapters/agy/README.md) |

## Claude Code

## Preview

- On a normal turn:

  Normal
  <img width="2250" height="127" alt="image" src="https://github.com/user-attachments/assets/15b78ef6-e27c-4f80-8ff5-91da700c1ca5" />

  Compact
  <img width="1536" height="131" alt="image" src="https://github.com/user-attachments/assets/0f66503e-3301-4d34-bd54-88874bad5ac3" />


- On a cache miss/bust turn:

  Normal
  <img width="2491" height="121" alt="image" src="https://github.com/user-attachments/assets/b1e9d6b7-30eb-4fa9-b259-338df59f2e02" />

  Compact 
  <img width="1503" height="131" alt="image" src="https://github.com/user-attachments/assets/6f99d77e-d186-4aa5-a7ca-e8f39d367731" />


## Claude plugin

```text
/plugin marketplace add https://github.com/stanlrt/cache-aware-status-line.git
/plugin install simple-claude-code-status-line@simple-claude-code-status-line
```

Run `/statusline-setup` to install the Claude footer from the plugin. In an existing installation, `/update-status-line` refreshes the Claude renderer. Use the unified command above to update all three CLIs.

## Normal mode

### Symbols

| Symbol              | Meaning                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `🗿🗿` / `🗿🗿🗿` / `🗿🗿📜`  | Caveman mode, read per session: caveman / ultracave / megacave (pre-5.x: `🗿` lite, `🗿🗿` full, `🗿🗿🗿` ultra; `📜` marks wenyan) (requires [caveman plugin](https://github.com/JuliusBrussee/caveman), optional but recommended) |
| `Claude Sonnet 4.6` | Current model                                                                                                     |
| `▸ opus`            | Advisor model (if configured via `/advisor`)                                                 |
| `████████░░ 78%`    | Context window usage bar, see below                                                                              |
| `hit:87%`           | Cache hit rate this turn                                                     |
| `fresh:1.2k`        | Uncached input tokens this turn; what you pay full price for                                                     |
| `write:46.3k`       | Tokens written to cache this turn (only shown when nonzero). Spikes on first turn or after a bust                 |
| `BUST`              | Cache miss detected. Appears when `hit:0%` and input is substantial                                         |
| `⎇ main`            | Current git branch                                                                                                |
| `+2`                | Staged files (green)                                                                                             |
| `~1`                | Modified files (yellow)                                                                                           |
| `?3`                | Untracked files (gray)                                                                                            |
| `↓2`                | Commits behind remote (purple)                                                                                    |
| `$0.0042`           | Estimated cumulative session cost                                                                          |
| `5h:67%`            | Tokens used in current 5-hour billing block vs your historical max (via [ccusage](https://ccusage.com)). Green <50%, yellow <75%, red ≥75%. Hidden if no data. |
| `~/projects/myapp`  | Current working directory                                                                                         |

### Context window bar

The entire bar represents your model's context window (100% means it is fully saturated). 

| Usage  | Color    | Example          |
| ------ | -------- | ---------------- |
| 0–50%  | White    | `████░░░░░░ 40%` |
| 50–75% | 🟡 Yellow | `██████░░░░ 60%` |
| 75%+   | 🔴 Red    | `████████░░ 80%` |

The `|` marker indicates the point on the bar where Claude Code will auto-compact.

```
████░░|░░░░  60% used, below autocompact threshold
████████|█░  80% used, past autocompact → will auto-compact at end of turn
```

The marker's position is derived from two independent inputs, matching how Claude Code decides when to compact:

1. **The auto-compact window** — a token budget (100K–1M). Set it with `/autocompact 500k`, which saves the [`autoCompactWindow`](https://code.claude.com/docs/en/settings) setting, or with the [`CLAUDE_CODE_AUTO_COMPACT_WINDOW`](https://code.claude.com/docs/en/env-vars) env var (plain integer). **The env var wins over the setting** (Claude's precedence is env var → `--autocompact` flag → setting). The status line reads the env var and the `autoCompactWindow` key in your `~/.claude/settings.json`.
2. **`CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`** — a percentage (1–100) of that window at which compaction actually fires. Lower values compact earlier.

The bar itself is scaled to the model's full context window (200K or 1M), so the marker sits at `(window ÷ full context window) × pct`. If neither a window nor an override is set, no marker is shown — the model compacts at its default limit. Examples in `~/.claude/settings.json`:

```json
{
  "autoCompactWindow": "500k",
  "env": {
    "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "70"
  }
}
```

## Compact mode

### How to enable

In native terminals (Mac/Linux CLI), the status line auto-switches to a compact layout. You can also toggle it manually:

- Set `COMPACT_STATUS_LINE_THRESHOLD` env var to `0` in your `~/.claude/settings.json` (default `140`).
- Run `/status-line-compact` to switch compact mode on/off.
- Set `.statusline-mode` file to `compact` or `full` in your `~/.claude` directory.

### Symbols

<img width="1536" height="131" alt="image" src="https://github.com/user-attachments/assets/0f66503e-3301-4d34-bd54-88874bad5ac3" />

| Symbol                              | Meaning                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `O`/`S`/`H` + version, optional `+` | Current model (**O**pus/**S**onnet/**H**aiku) + version; `+` suffix for 1M context                |
| lowercase letter                    | Advisor model                                                                                     |
| `78%`, `(50)` when shown            | Context window usage; auto-compact threshold in parentheses only when a custom window or percentage is set |
| `h87%`, `BUST`                      | Cache hit rate during last turn, or cache bust                                                    |
| `⎇ main`                            | Current git branch — no staged / modified / untracked counts                                      |
| `$0.0`                              | Estimated cumulative session cost in USD                                                          |
| `67%` (after `$cost`)               | 5-hour block usage % (no `5h:` prefix in compact). Hidden if no data.                             |

## Understanding cache

### What are the metrics?

Claude Code caches your context (system prompt, conversation history) server-side. Each turn the API reports:

- **`cache_read_input_tokens`** — tokens served from cache, not inferred again **(-90% cheaper)**
- **`cache_creation_input_tokens`** — tokens written to cache **(125% more expensive)**
- **`input_tokens`** — uncached tokens processed **(100%, normal price)**

**hit%** = `cache_read / (cache_read + input_tokens)` — higher is better.

### What causes a cache BUST?

- Switching models (each model has its own KV cache namespace)
- Cache TTL expiry (5 min default, up to 1 hr with extended cache)

## 5-hour block usage

Shows `5h:NN%` next to the cost (just `NN%` in compact). Computed from your active 5-hour billing block tokens vs the highest block ever seen (via `ccusage blocks --token-limit max`).

- Cached at `~/.claude/.statusline-5h-cache.json`, refreshed in a detached background process every 60s
- Render never blocks on it — first render after install is empty until the background refresh writes the cache (~5–15s npx cold start)
- Requires Node + npx on PATH (no install needed; `npx -y ccusage` fetches on demand)
- Hidden entirely when no data is available
- Starting a new session
- Running `/clear`
- Context compaction (Claude Code rewrites the context prefix)
- System prompt changes (editing `CLAUDE.md`, toggling plugins, or changing settings mid-session)
