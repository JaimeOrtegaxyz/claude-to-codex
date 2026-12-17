---
name: codex
description: >
  Reach OpenAI's Codex from a Claude Code session through its CLI, for whatever the user
  wants from it: a second opinion briefed on this conversation, a quick question, generated
  or edited images, a review, or a task to carry out. Use it every time the user wants
  Codex to do or answer something, with or without the slash, at any point in a message.
  TRIGGER on "/codex", "ask codex", "have codex …", "get codex to …", "what does codex
  think", "codex images", "make these with codex", "openai / gpt image". Do NOT trigger
  when the user names another way to reach it (the ChatGPT app, computer use, the
  browser), when they type /codex-btw, or when they only talk about Codex or this skill.
argument-hint: "<what you want from Codex>"
allowed-tools: Bash(*codex-call *)
metadata:
  version: "3.0.1"
---

# Codex

Request: **$ARGUMENTS**

If that line is empty or only part of the story, take the request from the user's message.

`<skill>` is this skill's folder. `<skill>/scripts/codex-call` is the one way to call Codex.
It handles the CLI flags, the session and the files, so don't research the CLI or call
`codex` directly. The prompt goes in on stdin:

```bash
<skill>/scripts/codex-call ask <<'CODEX_EOF'
…
CODEX_EOF
```

Use a 600000 ms Bash timeout. For more than about four images, or a long task, use
`run_in_background`.

## Pick the shape

| The user wants | Mode | What Codex gets |
|---|---|---|
| An opinion, a review, help with a problem we're on | `ask` | The full briefing below |
| A quick question that stands alone | `once` | One line of context, then the question |
| Images made or edited | `image` | Art direction only, no session briefing |
| Something else done | `once`, or `ask` if they'll want to follow up | The task, the facts it needs, what done looks like |

`ask` keeps one Codex thread per Claude session, so follow-ups remember earlier turns.
`reset` forgets it. `once` and `image` leave no session behind.

Codex can read the folder it runs in (`-C DIR` to change it) but not write to it. Add
`--write` only when the user asked Codex to change or create files. Then leave those files
alone while it runs, and read the diff before reporting. `-i FILE` attaches an image in any
mode.

**Never send secrets** (tokens, keys, cookies, passwords). Redact them.

## Opinion: `ask`

Codex sees the repo and none of our conversation. Unbriefed, it hands back advice we've
already disproven. Send:

- **Goal**: what we're trying to do right now.
- **Symptoms**: the real error text or output, trimmed.
- **Already tried or ruled out.**
- **Findings and decisions**: anything learned at runtime or settled on.
- **Where to look**: files and symbols that matter.
- **The question**, in the user's own words.

Facts, not a transcript. Don't include your own preferred answer unless the user wants it
judged: it anchors the reply. On later turns send only what's new.

Give the user Codex's reply as it came. If it contradicts something we know to be true, add
one line saying so after it; don't rewrite it.

## Images: `image`

```bash
<skill>/scripts/codex-call image --out DIR --name SLUG [-i REF]... <<'CODEX_EOF'
1. hero: <description>. Landscape, 3:2.
2. detail: <description>. Square.
CODEX_EOF
```

- **Describe each image** in plain sentences: subject, setting, light, medium, framing,
  where to leave room for type, any exact text in quotes, and the shape (landscape, square,
  portrait). Keep the user's own words; fill gaps from the project's direction docs, not
  from taste. Number and name them when there's more than one.
- **References and edits:** attach with `-i` and say what each one is for ("image 1 is the
  one to edit: keep everything, make the mug blue"). To edit an earlier result, attach its
  file. There is no session to go back to, and none is needed.
  - `codex-call` tells Codex to hand the attachments to the image model, and prints
    `references passed: N/M` for each file. A warning there means the image was made from
    the text alone: say so, don't report it as based on the references.
  - When the result has to keep a reference's structure, write it as that image with one
    change ("the result must be image 1 with one change, as if traced over it; don't redraw
    it, don't add or remove anything"), then name the change. A description of a new image
    gets a new image. Don't list example parts in brackets: every one gets drawn.
  - Small or transparent references (icon previews): flatten them onto white and enlarge to
    about 1024px before attaching.
  - Before a batch built on references, make three or four and compare each with its
    references.
- **`--out`:** in a project, a folder beside its other generated sources, for example
  `explorations/<x>/codex-images/`. Outside one, leave it off: they go to
  `~/Pictures/codex`. Never a temp folder.
- **Keep every image**, including the ones not picked, until the user says otherwise. The
  `.codex.json` beside them records the request, the prompts sent, the references attached,
  which of them reached the image model for each file, and this Claude session's id.
- **Report** the full path of each file. The user picks; don't open the images to judge
  them unless asked.
- **"That image Codex made the other day":** `codex-call images <words>` searches every
  past run and says where the files are.

More than a handful of images is a batch. Say how many and get a go-ahead first.

## When it fails

`codex-call` prints the end of Codex's log and exits non-zero. Images finished before a
failure are still filed and listed. Not logged in: ask the user to run `codex login`. Usage
limit or refusal: tell the user what it said; don't retry in a loop.
