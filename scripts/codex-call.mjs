// One way to reach the Codex CLI from a Claude Code session. The prompt comes on stdin.
//
//   codex-call ask   [opts]                      opinion; remembers this Claude session's thread
//   codex-call once  [opts]                      one-off; nothing saved
//   codex-call image [--out DIR] [--name SLUG]   generate images, file them with a sidecar
//   codex-call images [TEXT]                     find images made before
//   codex-call reset                             forget this Claude session's thread
//
//   opts: -C DIR (default: here) · -i FILE (repeatable) · --write (let Codex edit files) · -m MODEL
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const CODEX_HOME = process.env.CODEX_HOME || path.join(HOME, '.codex')
const STATE = path.join(process.env.XDG_STATE_HOME || path.join(HOME, '.local/state'), 'claude-to-codex')
const LEDGER = path.join(STATE, 'images.jsonl')
const CLAUDE_SID = process.env.CLAUDE_CODE_SESSION_ID || `ppid-${process.ppid}`
const THREAD = path.join(STATE, 'threads', CLAUDE_SID)

const die = (msg, code = 1) => { console.error(msg); process.exit(code) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const [mode, ...rest] = process.argv.slice(2)
const o = { cwd: process.cwd(), refs: [], write: false, words: [] }
for (let i = 0; i < rest.length; i++) {
  const a = rest[i]
  const val = () => rest[++i] ?? die(`${a} needs a value`)
  if (a === '-C') o.cwd = path.resolve(val())
  else if (a === '-i') o.refs.push(path.resolve(val()))
  else if (a === '-m') o.model = val()
  else if (a === '--write') o.write = true
  else if (a === '--out') o.out = path.resolve(val())
  else if (a === '--name') o.name = val()
  else if (a.startsWith('-')) die(`unknown option ${a}`)
  else o.words.push(a)
}
for (const r of o.refs) if (!fs.existsSync(r)) die(`no such file: ${r}`)
fs.mkdirSync(path.join(STATE, 'threads'), { recursive: true })

function readPrompt() {
  const p = process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8').trim()
  return p || die('no prompt on stdin')
}

let child, interrupted = false
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { interrupted = true; child?.kill('SIGTERM') })

// Runs codex with the prompt on stdin. Resolves to { code, sid, reply, log }.
function codex(args, prompt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-call-'))
  const last = path.join(dir, 'last.txt')
  const sandbox = o.write ? 'workspace-write' : 'read-only'
  const common = ['--skip-git-repo-check', '-c', `sandbox_mode="${sandbox}"`, '-c', 'approval_policy="never"', '-o', last]
  if (o.model) common.push('-m', o.model)
  for (const r of o.refs) common.push('-i', r)
  return new Promise((resolve) => {
    let log = ''
    child = spawn('codex', ['exec', ...args, ...common, '-'], { cwd: o.cwd })
    child.on('error', (e) => die(e.code === 'ENOENT' ? 'codex is not on PATH. Install the Codex CLI and run `codex login`.' : String(e)))
    child.stdout.on('data', (d) => { log += d })
    child.stderr.on('data', (d) => { log += d })
    child.stdin.on('error', () => {})
    child.stdin.end(prompt)
    child.on('close', (code) => {
      const reply = fs.existsSync(last) ? fs.readFileSync(last, 'utf8').trim() : ''
      fs.rmSync(dir, { recursive: true, force: true })
      resolve({ code: code ?? 1, sid: log.match(/session id: ([0-9a-f-]{36})/)?.[1], reply, log })
    })
  })
}

const imagesOf = (sid) => {
  const dir = path.join(CODEX_HOME, 'generated_images', sid || 'none')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).map((f) => path.join(dir, f))
    .sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs)
}

function finish(r) {
  if (r.reply) console.log(r.reply)
  const imgs = imagesOf(r.sid)
  if (imgs.length) console.log(`\n[codex-call] images from this run or thread:\n${imgs.join('\n')}`)
  if (r.code || !r.reply) die(`[codex-call] codex exited ${r.code}\n${r.log.slice(-3000)}`, r.code || 1)
}

async function ask() {
  const prompt = readPrompt()
  const lock = `${THREAD}.lock`
  // Calls in one Claude session share a thread, so they take turns. A dead holder's lock is ignored.
  for (;;) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break } catch {
      try { process.kill(Number(fs.readFileSync(lock, 'utf8')), 0); await sleep(500) } catch { fs.rmSync(lock, { force: true }) }
    }
  }
  process.on('exit', () => fs.rmSync(lock, { force: true }))
  const prev = fs.existsSync(THREAD) ? fs.readFileSync(THREAD, 'utf8').trim() : ''
  let r
  if (prev) {
    r = await codex(['resume', prev], prompt)
    if (r.code && !interrupted && /no (rollout|session|thread|conversation)|not found/i.test(r.log)) {
      console.error('[codex-call] the earlier Codex thread is gone; starting a new one')
      r = null
    }
  }
  if (!r) {
    r = await codex(['--color', 'never'], prompt)
    if (r.sid) fs.writeFileSync(THREAD, r.sid)
  }
  finish(r)
}

const once = async () => finish(await codex(['--ephemeral', '--color', 'never'], readPrompt()))

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

function size(file) {
  const b = Buffer.alloc(24), fd = fs.openSync(file, 'r')
  fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd)
  return b.toString('latin1', 1, 4) === 'PNG' ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : ''
}

function move(from, to) {
  try { fs.renameSync(from, to) } catch (e) {
    if (e.code !== 'EXDEV') throw e
    fs.copyFileSync(from, to); fs.unlinkSync(from)
  }
}

async function image() {
  const prompt = readPrompt()
  const base = slug(o.name) || 'image'
  const out = o.out || path.join(HOME, 'Pictures/codex')
  fs.mkdirSync(out, { recursive: true })
  const schema = path.join(os.tmpdir(), `codex-call-schema-${process.pid}.json`)
  const str = { type: 'string' }
  fs.writeFileSync(schema, JSON.stringify({
    type: 'object', additionalProperties: false, required: ['images', 'note'],
    properties: {
      note: str,
      images: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'path', 'prompt', 'references'], properties: { name: str, path: str, prompt: str, references: { type: 'array', items: str } } } },
    },
  }))
  // Attaching an image shows it to Codex, not to the image model: image_gen only gets the
  // pictures Codex names in the call. Unasked, Codex sends the text alone.
  const refNote = o.refs.length ? `The attached images are references or edit targets, in the order attached: image 1 is the first, and so on. The description says what each is for. Their files:
${o.refs.map((f, i) => `  image ${i + 1}: ${f}`).join('\n')}
  The image model does not see attachments by itself. In every image_gen call, pass the reference images that image's description uses as the tool's input images (referenced_image_paths, with the absolute paths above, in the order above); if the description doesn't single any out, pass all of them. Never make a prompt-only call for an image that has references.` : 'There are no reference images.'
  const r = await codex(['--ephemeral', '--color', 'never', '--output-schema', schema], `Generate the image or images described below with your built-in image_gen tool.

- One image_gen call per image. Make exactly the images asked for; no extras, no retries for taste.
- The description is finished art direction. Pass it on as written; don't add style, props or text of your own.
- ${refNote}
- Don't move, copy or edit files. The caller collects them.
- Reply with one entry per image: a short lowercase name (use the one given, if any), the absolute path image_gen saved to, the exact prompt you sent, and references: the file paths you passed to image_gen as input images for that call (empty when none). Put refusals or failures in note, otherwise leave it empty.

=== IMAGES ===
${prompt}`)
  fs.rmSync(schema, { force: true })

  // File whatever landed, even if the run failed or was cut short.
  const made = imagesOf(r.sid)
  let said = { images: [], note: '' }
  try { said = JSON.parse(r.reply) } catch {}
  const run = (r.sid || '').slice(-8)
  const files = made.map((src, i) => {
    const info = said.images.find((x) => path.basename(x.path) === path.basename(src))
    const own = slug(info?.name)
    const stem = made.length === 1 ? base : [o.name ? base : '', own || (o.name ? '' : base)].filter(Boolean).join('-')
    let to, n = 0
    do { to = path.join(out, `${stem}-${run}${n || (made.length > 1 && !own) ? `-${n || i + 1}` : ''}${path.extname(src)}`); n = n ? n + 1 : 2 } while (fs.existsSync(to))
    move(src, to)
    return { file: to, size: size(to), prompt: info?.prompt || '', references: info?.references || [] }
  })
  if (made.length) {
    try { fs.rmdirSync(path.dirname(made[0])) } catch {}
    const rec = {
      created: new Date().toISOString(), run, request: prompt, refs: o.refs, files,
      model: r.log.match(/^model: (.+)$/m)?.[1], claudeSession: CLAUDE_SID, cwd: o.cwd,
    }
    fs.writeFileSync(path.join(out, `${base}-${run}.codex.json`), JSON.stringify(rec, null, 2) + '\n')
    fs.appendFileSync(LEDGER, JSON.stringify(rec) + '\n')
    for (const f of files) console.log(`${f.file}  ${f.size}${o.refs.length ? `  references passed: ${f.references.length}/${o.refs.length}` : ''}`)
    console.log(`sidecar: ${path.join(out, `${base}-${run}.codex.json`)}`)
    const blind = files.filter((f) => !f.references.length)
    if (o.refs.length && blind.length) console.log(`[codex-call] warning: ${blind.length} image(s) were made without the image model seeing any reference:\n${blind.map((f) => `  ${f.file}`).join('\n')}`)
  }
  if (said.note) console.log(`note: ${said.note}`)
  if (r.code || !made.length) die(`[codex-call] codex exited ${r.code}, ${made.length} image(s) filed\n${r.log.slice(-3000)}`, r.code || 1)
}

function images() {
  const q = o.words.join(' ').toLowerCase()
  const rows = fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
  const hits = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)).slice(-20)
  if (!hits.length) return console.log('no matching images')
  for (const r of hits) {
    console.log(`${r.created.slice(0, 16).replace('T', ' ')}  claude session ${r.claudeSession}\n  ${r.request.replace(/\s+/g, ' ').slice(0, 140)}`)
    for (const f of r.files) console.log(`  ${f.file}${fs.existsSync(f.file) ? '' : '  (moved or deleted)'}`)
  }
}

const modes = { ask, once, image, images, reset: () => fs.rmSync(THREAD, { force: true }) }
if (!Object.hasOwn(modes, mode ?? '')) die('usage: codex-call ask|once|image|images|reset  (prompt on stdin; see the top of this file)', 2)
await modes[mode]()
