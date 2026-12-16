# Contributing to claude-to-codex

Thanks for your interest! This repo is intentionally tiny — a skill, its caller script and one slash command — so contributing is simple.

## Trying your change

There's no build or test suite. To test a change, link your clone into Claude Code and use it:

```bash
ln -s "$PWD" ~/.claude/skills/codex
ln -s "$PWD/codex-btw.md" ~/.claude/commands/codex-btw.md
```

Then run `/codex` or `/codex-btw` in Claude Code (requires the [`codex` CLI](https://developers.openai.com/codex/cli) installed and logged in).

## Proposing a change

1. **Open an issue first** for anything non-trivial, so we can agree on the approach.
2. Fork, branch, and keep each pull request to one focused change.
3. In the PR description, say what you tested — e.g. which command you ran and what Codex received.
4. Open the PR against `main`.
