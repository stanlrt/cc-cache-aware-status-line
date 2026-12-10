---
name: statusline-setup
description: >
  Set up the simple-claude-code-status-line status bar for Claude Code.
  Copies the statusline script to ~/.claude/ and patches settings.json.
  Use when the user says "set up status line", "install status line", "configure status bar",
  or invokes /statusline-setup.
---

Run the installer bundled with this plugin:

```sh
node "${CLAUDE_PLUGIN_ROOT}/install.cjs" --agent claude
```

Report the settings path and any backup path printed by the installer. Tell the user to restart Claude Code to load the footer.
