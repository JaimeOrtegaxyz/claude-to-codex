# claude-to-codex

A Claude Code skill for reaching [Codex](https://developers.openai.com/codex/cli) without leaving your session. Ask for an opinion, a quick answer, a few images or a piece of work, as `/codex …` or just "have codex …", and Claude already knows how to make the call and what Codex needs to hear for that kind of request.

## How it works

- **One caller.** `scripts/codex-call` holds the CLI flags, the sandbox and the file handling, so Claude doesn't work out how to reach Codex every time.
- **The brief fits the request.** An opinion gets a briefing on the live session: the goal, the errors, what's been ruled out. Images get art direction and nothing else. A quick question gets one line.
- **Opinions remember.** Each Claude session keeps its own Codex thread, including after you close and resume it.
- **Images are kept once.** A saved Codex session embeds several copies of every image it makes. Here the session isn't saved: the image moves into your project (or `~/Pictures/codex`) with a `.codex.json` beside it recording the request, the prompts and the Claude session it came from. `codex-call images <words>` finds old ones.
- **Read-only by default.** Codex can change files only when you asked it to.

`/codex-btw <question>` is also here: a one-shot aside with a line of context and no memory, like Claude Code's `/btw`.

## Install

Requires Node 18+ and the `codex` CLI on your `PATH`, logged in (`codex login`).

```bash
git clone https://github.com/JaimeOrtegaxyz/claude-to-codex.git ~/.claude/skills/codex
cp ~/.claude/skills/codex/codex-btw.md ~/.claude/commands/
```

Coming from v2, delete `~/.claude/commands/codex.md`. The full method is in [`SKILL.md`](SKILL.md).

## Versions

- **v3.0.1**: Reference images now reach the image model. Before, `-i` showed them to Codex only, and the image was made from the text alone. Each file reports how many references were passed.
- **v3.0.0**: `/codex` is a skill and takes any request, images included, instead of only opinions. `/codex-btw` no longer saves a session.
- **v2.0.0**: Commands brief Codex with conversation context before asking.
- **v1.0.0**: Initial release, a transparent passthrough to `codex exec`.

MIT.
