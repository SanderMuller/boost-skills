## Agent Session Line in a PR Body

When you open a PR as an agent, end the PR body with one line that names your session. Many sessions can run in parallel, and the line lets the author find the session that opened the PR. Put the line under the last template section, above any attribution footer. It records the values at PR creation.

Collect up to two values. Each one is optional:

- **Claude Code peer name and ref.** Call the `ListAgents` tool. Its first line reads `This session is <name> [<ref>]`. In a subagent it reads `This process's main session is <name> [<ref>]`: use that main session. Only the tool prints the ref. The ref identifies the session, and it is not a `SendMessage` address.
  - When you are Claude Code and the tool is not available or prints no such line, read only the name: `jq -r '.name // empty' ~/.claude/sessions/"$CLAUDE_PID".json 2>/dev/null`. When the output is empty, skip the value. Another agent skips this value, because it can inherit `CLAUDE_PID` from a Claude Code session that started it, and the name would then be that session's.
- **Workspace**, the checkout that you work in. Use the first one that applies:
  - Nexus: `PATH="$HOME/Library/Application Support/Nexus/bin:$PATH" nexus workspace info --json 2>/dev/null | jq -r '.name // empty'`. It prints nothing in the main checkout.
  - Polyscope: when `git rev-parse --show-toplevel` is `~/.polyscope/clones/<repo-id>/<workspace>`, use `<workspace>`.

  Take the workspace from these commands, not from the branch name, because the PR flow can rename the branch. In the main checkout, skip the value.

Write only the values you found:

```markdown
Agent: Claude Code peer `shop-brave-otter` [1a2b3c] · Nexus workspace `brave-otter`
```

For a Polyscope clone, write `Polyscope workspace` in place of `Nexus workspace`. When you found no value, leave out the line. Do not add the model, the session UUID, paths or other runtime details.
