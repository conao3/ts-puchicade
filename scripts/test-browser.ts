// Play the built site in Chromium at the published path.
// Usage: node scripts/test-browser.ts [SCREENSHOT_DIRECTORY]
// Set SITE_URL to test a running server instead of dist/.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { PLUG_KEY_ID, createPlug } from "../src/games/cork-pull/rules.ts"
import { seededRng } from "../src/games/shared/random.ts"
import { fitView, floorFor, toScreen } from "../src/games/shared/view.ts"
import type { Vec } from "../src/games/shared/view.ts"
import { BLADE_KEY_ID, createBlade } from "../src/games/split-blade/rules.ts"
import type { World } from "../src/games/stack/world.ts"
import { ROUTES, routePath } from "../src/routes.ts"
import { SITE_BASE } from "../src/site.ts"

type Size = { name: string; width: number; height: number; scale: number; touch: boolean }
const SIZES: readonly Size[] = [
  { name: "360x640", width: 360, height: 640, scale: 2, touch: true },
  { name: "390x664", width: 390, height: 664, scale: 2, touch: true },
  { name: "390x844", width: 390, height: 844, scale: 2, touch: true },
  { name: "1280x900", width: 1280, height: 900, scale: 1, touch: false },
]
/** A page gets a fixed seed, so that the first pile is known. */
const SEED = 1
/** An untouched pile of this seed overflows early. */
const SHORT_SEED = 38
/** Game frames may take 50 ms at most, so 3 times faster frames play the same steps. */
const FAST_CLOCK = `const next = requestAnimationFrame.bind(window); window.requestAnimationFrame = (draw) => next((now) => draw(now * 3));`

/** Count the sounds that start, because nobody listens to this browser. */
const COUNT_SOUNDS = `window.sounds = 0; const startSound = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...args) { window.sounds += 1; return startSound.apply(this, args) };`

/** React Aria waits 80 ms for the click of a tap, and then clicks by itself. Without the wait, the real click is always late. */
const LATE_CLICKS = `const wait = window.setTimeout; window.setTimeout = (run, ms, ...args) => (ms === 80 ? queueMicrotask(run) : wait(run, ms, ...args)); window.late = 0; let byItself = false; addEventListener("pointerdown", () => { byItself = false }, true); addEventListener("click", (e) => { if (!e.isTrusted) byItself = true; else if (byItself) window.late += 1 }, true);`

const dist = join(import.meta.dirname, "../dist")
const shots = process.argv[2]
if (shots) await mkdir(shots, { recursive: true })

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
}
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost")
  const path = pathname.startsWith(SITE_BASE) ? pathname.slice(SITE_BASE.length) : "outside"
  const file = path === "" || path.endsWith("/") ? `${path}index.html` : path
  readFile(join(dist, file)).then(
    (body) => {
      const type = TYPES[extname(file)] ?? "application/octet-stream"
      response.writeHead(200, { "Content-Type": type }).end(body)
    },
    () => response.writeHead(404).end(),
  )
})
server.listen(0, "127.0.0.1")
await once(server, "listening")
const address = server.address()
assert.ok(address && typeof address === "object")
const site = process.env.SITE_URL ?? `http://127.0.0.1:${address.port}${SITE_BASE}`

// oxlint-disable-next-line typescript/no-explicit-any -- replies of the DevTools protocol
type Reply = any

const profile = await mkdtemp(join(tmpdir(), "puchicade-"))
const flags = ["--headless=new", "--no-first-run", "--disable-gpu", "--disable-dev-shm-usage"]
const chrome = spawn(
  process.env.CHROMIUM ?? "chromium",
  [...flags, "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"] },
)

async function connect(): Promise<WebSocket> {
  let log = ""
  for await (const chunk of chrome.stderr) {
    log += String(chunk)
    const url = /ws:\/\/\S+/.exec(log)?.[0]
    if (!url) continue
    const socket = new WebSocket(url)
    await once(socket, "open")
    chrome.stderr.resume()
    return socket
  }
  throw new Error(`Chromium did not start: ${log}`)
}

const socket = await connect()
const waiting = new Map<number, (message: Reply) => void>()
const listeners = new Map<string, (message: Reply) => void>()
let nextId = 0
socket.addEventListener("message", ({ data }) => {
  const message: Reply = JSON.parse(String(data))
  if (message.id) waiting.get(message.id)?.(message)
  else listeners.get(message.sessionId)?.(message)
})

function call(method: string, params: object = {}, sessionId?: string): Promise<Reply> {
  nextId += 1
  const id = nextId
  socket.send(JSON.stringify({ id, method, params, sessionId }))
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 20_000)
    waiting.set(id, ({ result, error }) => {
      clearTimeout(timer)
      waiting.delete(id)
      if (error) reject(new Error(`${method}: ${JSON.stringify(error)}`))
      else resolve(result)
    })
  })
}

async function openPage(size: Size, before = "", seed = SEED) {
  const { browserContextId } = await call("Target.createBrowserContext")
  const { targetId } = await call("Target.createTarget", { url: "about:blank", browserContextId })
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true })
  const send = (method: string, params: object = {}) => call(method, params, sessionId)
  const problems: string[] = []
  listeners.set(sessionId, ({ method, params }) => {
    if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails
      problems.push(exception?.description ?? text)
    }
    if (method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(params.type)) {
      problems.push(params.args.map((arg: Reply) => arg.value ?? arg.description).join(" "))
    }
    if (method === "Log.entryAdded" && ["error", "warning"].includes(params.entry.level)) {
      problems.push(`${params.entry.text} ${params.entry.url ?? ""}`)
    }
  })
  await Promise.all(["Runtime", "Log", "Page"].map((domain) => send(`${domain}.enable`)))
  const source = `crypto.getRandomValues = (list) => list.fill(${seed});${before}`
  await send("Page.addScriptToEvaluateOnNewDocument", { source })
  await send("Emulation.setDeviceMetricsOverride", {
    width: size.width,
    height: size.height,
    deviceScaleFactor: size.scale,
    mobile: size.touch,
  })
  await send("Emulation.setTouchEmulationEnabled", { enabled: size.touch })
  await send("Emulation.setFocusEmulationEnabled", { enabled: true })

  const run = async (expression: string): Promise<Reply> => {
    const reply = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    const failed = reply.exceptionDetails
    if (failed) throw new Error(failed.exception?.description ?? failed.text)
    return reply.result.value
  }
  const until = async (expression: string, what: string, limitMs = 3000) => {
    const end = performance.now() + limitMs
    while (!(await run(`Boolean(${expression})`))) {
      if (performance.now() > end) throw new Error(`${size.name}: ${what}`)
      await sleep(20)
    }
  }
  const pointer = async (type: "down" | "move" | "up", at: Vec) => {
    if (size.touch) {
      const name = { down: "touchStart", move: "touchMove", up: "touchEnd" }[type]
      const touchPoints = type === "up" ? [] : [at]
      await send("Input.dispatchTouchEvent", { type: name, touchPoints })
    } else {
      const name = { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" }[type]
      await send("Input.dispatchMouseEvent", { type: name, ...at, button: "left", clickCount: 1 })
    }
  }
  const tap = async (at: Vec) => {
    await pointer("down", at)
    await pointer("up", at)
  }
  return {
    problems,
    run,
    until,
    pointer,
    tap,
    goto: async (path: string, ready: string) => {
      await send("Page.navigate", { url: site + path })
      await until(`document.readyState === "complete" && (${ready})`, `${path} did not load`, 8000)
    },
    click: async (selector: string) => {
      const at: Vec = await run(
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "nearest", behavior: "instant" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`,
      )
      await tap(at)
    },
    key: async (key: string) => {
      const text = key === " " ? { text: " " } : {}
      await send("Input.dispatchKeyEvent", { type: "keyDown", key, ...text })
      return () => send("Input.dispatchKeyEvent", { type: "keyUp", key })
    },
    shot: async (name: string, full = false) => {
      if (!shots) return
      const { data } = await send("Page.captureScreenshot", { captureBeyondViewport: full })
      await writeFile(join(shots, `${size.name}-${name}.png`), Buffer.from(data, "base64"))
    },
    close: () => call("Target.disposeBrowserContext", { browserContextId }),
  }
}

type Page = Awaited<ReturnType<typeof openPage>>

const SCORE = `Number(document.querySelector(".score").lastChild.data.replaceAll(",", ""))`
const HINT = `document.querySelector(".hint").textContent`
const PLAYING = `${HINT} !== ""`
const record = (slug: string) => `JSON.parse(localStorage.getItem("games.${slug}.v1"))`

/** A lazy picture loads when it comes near the screen, so scroll to the footer before all of them. */
const pictures = (selector: string) =>
  `[...document.querySelectorAll('${selector}')].every((image) => image.complete && image.naturalWidth > 0)`
const TO_FOOTER = `document.querySelector("footer").scrollIntoView({ behavior: "instant" })`

const LAYOUT = `(() => {
  const root = document.documentElement
  const box = (e) => e.getBoundingClientRect()
  const stage = document.querySelector(".stage")
  const rows = [".bar", ".status", ".hints"].map((name) => [...document.querySelector(name).children].map(box))
  const texts = [...document.querySelectorAll(".cabinet *")].filter((e) => !e.closest(".sr-only") && e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
  return {
    wide: root.scrollWidth - innerWidth,
    cabinet: box(document.querySelector(".cabinet")).height - innerHeight,
    bottom: box(stage).bottom - innerHeight,
    share: box(stage).height / innerHeight,
    touch: getComputedStyle(stage).touchAction,
    gap: Math.min(...rows.flatMap((row) => row.slice(1).map((r, i) => r.left - row[i].right))),
    out: Math.max(...rows.flat().map((r) => r.right)) - innerWidth,
    cut: texts.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.textContent),
    small: Math.min(...texts.map((e) => parseFloat(getComputedStyle(e).fontSize))),
  }
})()`

async function checkLayout(page: Page, name: string) {
  const layout = await page.run(LAYOUT)
  const where = `${name} ${JSON.stringify(layout)}`
  assert.ok(layout.wide <= 0, `horizontal scroll: ${where}`)
  assert.ok(Math.abs(layout.cabinet) < 1 && Math.abs(layout.bottom) < 1, `first view: ${where}`)
  assert.ok(layout.share >= 0.82, `canvas height: ${where}`)
  assert.equal(layout.touch, "none", where)
  assert.ok(layout.gap >= 0 && layout.out <= 0, `overlap: ${where}`)
  assert.deepEqual(layout.cut, [], `text is cut: ${where}`)
  assert.ok(layout.small >= 12, `small text: ${where}`)
  return Number(layout.share)
}

/** The canvas box, and where a creature of the first pile is on the page. */
async function stageOf(page: Page) {
  const box: Vec & { width: number; height: number } = await page.run(
    `(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(".stage").getBoundingClientRect())`,
  )
  const floorY = floorFor(box)
  return {
    box,
    spot: (world: World, id: number): Vec => {
      const body = world.bodies.find((other) => other.id === id)
      assert.ok(body)
      const at = toScreen(fitView(box, floorY), body)
      return { x: box.x + at.x, y: box.y + at.y }
    },
    floorY,
  }
}

async function playBlade(page: Page) {
  const { spot, floorY } = await stageOf(page)
  const key = spot(createBlade(seededRng(SEED), floorY), BLADE_KEY_ID)
  await page.pointer("down", { x: key.x, y: key.y - 30 })
  await page.pointer("move", { x: key.x, y: key.y })
  await sleep(220)
  await page.pointer("move", { x: key.x, y: key.y + 30 })
  await page.shot("split-blade-aim")
  await page.pointer("up", { x: key.x, y: key.y + 30 })
  await sleep(200)
  await page.shot("split-blade-chain")
  await page.until(`${SCORE} >= 240`, "a cut starts a chain")
}

async function playCork(page: Page) {
  const { box, spot, floorY } = await stageOf(page)
  const pull = await page.run(HINT)
  await page.tap(spot(createPlug(seededRng(SEED), floorY).world, PLUG_KEY_ID))
  await page.until(`${HINT} !== ${JSON.stringify(pull)}`, "a tap pulls the cork")
  await sleep(250)
  await page.shot("cork-pull-chain")
  await page.until(`${SCORE} >= 1000`, "the pile falls")
  await page.tap({ x: box.x + box.width / 2 - 90, y: box.y + box.height * 0.4 })
  await page.until(`${HINT} === ${JSON.stringify(pull)}`, "a tap drops the cork")
}

async function playFishing(page: Page, touch: boolean) {
  const { box } = await stageOf(page)
  const at = { x: box.x + box.width / 2, y: box.y + box.height * 0.8 }
  const seconds = `parseInt(document.querySelector(".time").textContent.replace(/\\D/g, ""))`
  assert.equal(await page.run(seconds), 60)
  const ready = await page.run(HINT)
  if (touch) await page.pointer("down", at)
  const release = touch ? () => page.pointer("up", at) : await page.key(" ")
  await page.until(`${HINT} !== ${JSON.stringify(ready)}`, "a hold dives")
  await sleep(400)
  await release()
  await sleep(500)
  await page.shot("ice-fishing-rise")
  await page.until(`${seconds} < 60`, "the clock runs")
  assert.equal(await page.run("scrollY"), 0, "play does not scroll the page")
}

/** The button keeps the layout, gives the focus back to the game and is remembered. */
async function checkSound(page: Page, name: string) {
  const pressed = `document.querySelector(".sound").getAttribute("aria-pressed")`
  const label = `document.querySelector(".sound").getAttribute("aria-label")`
  const soundLabel = await page.run(label)
  assert.ok(soundLabel.length > 0)
  for (const on of ["false", "true"]) {
    await page.click(".sound")
    await page.until(`${pressed} === "${on}"`, `the sound button turns to ${on}`)
    assert.equal(await page.run(label), soundLabel, `${name} keeps a steady toggle label`)
    await page.until(`document.activeElement.className === "stage"`, `${name} focus`)
    const { muted } = await page.run(`JSON.parse(localStorage.getItem("games.sound.v1"))`)
    assert.equal(muted, on === "false", `${name} saves the sound choice`)
    await checkLayout(page, `${name} sound ${on}`)
  }
}

const retry = async (page: Page) => {
  await page.click(".again")
  await page.until(`${SCORE} === 0 && !document.querySelector(".result")`, "retry clears the score")
}

async function checkGames(size: Size): Promise<string> {
  const page = await openPage(size, COUNT_SOUNDS)
  const shares: number[] = []
  try {
    for (const { lang, slug } of ROUTES) {
      if (!slug) continue
      const name = `${size.name} ${lang} ${slug}`
      await page.goto(routePath({ lang, slug }), PLAYING)
      shares.push(await checkLayout(page, name))
      await page.shot(`${slug}-${lang}`)
      await page.until(pictures("img:not([loading])"), `${name} shows its pictures`)
      if (lang === "en") continue
      await checkSound(page, name)
      if (slug === "split-blade") await playBlade(page)
      if (slug === "cork-pull") await playCork(page)
      if (slug === "ice-fishing") await playFishing(page, size.touch)
      await page.until("window.sounds > 0", `${name} plays sounds`)
      await retry(page)
      const saved = await page.run(record(slug))
      assert.equal(saved.plays, 1, `${name} counts the run`)
      if (slug !== "ice-fishing") assert.ok(saved.bestScore >= 240, `${name} saves the score`)

      await page.click(".how")
      await page.until(`scrollY > innerHeight * 0.5`, "the guide link scrolls")
      await page.run(TO_FOOTER)
      await page.until(
        `(({ top, width }) => top < innerHeight && width === document.documentElement.clientWidth)(document.querySelector("footer").getBoundingClientRect())`,
        "the footer is on the page",
      )
      await page.until(pictures("img"), `${name} shows every picture`)
      await page.shot(`${slug}-full`, true)
    }
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: canvas ${(Math.min(...shares) * 100).toFixed(1)}% of the height`
}

async function checkPortal(size: Size): Promise<string> {
  const page = await openPage(size)
  try {
    for (const path of ["", "en/"]) {
      await page.goto(path, `document.querySelectorAll(".card").length === 4`)
      assert.ok(
        await page.run("document.documentElement.scrollWidth <= innerWidth"),
        "no side scroll",
      )
      await page.run(TO_FOOTER)
      await page.until(pictures("img"), "every picture of the list is shown")
      await page.run("scrollTo({ top: 0, behavior: 'instant' })")
      await page.shot(path ? "home-en" : "home-ja", true)
    }
    // Move between pages without loading them again.
    await page.run("window.stays = true")
    await page.click('a[href$="/en/cork-pull/"]')
    await page.until(`location.pathname.endsWith("/en/cork-pull/") && ${PLAYING}`, "a card opens")
    assert.match(await page.run("document.title"), /^Cork Pull: /)
    await playCork(page)
    await page.click(".lang")
    await page.until(`document.documentElement.lang === "ja"`, "the language changes")
    assert.ok((await page.run(SCORE)) > 0, "the run goes on in the other language")
    await page.click(".back")
    await page.until(`document.querySelector(".best")`, "the best score is on the card")
    await page.run("history.go(-3)")
    await page.until(
      `location.pathname.endsWith("/en/") && document.querySelector(".best")`,
      "back",
    )
    assert.equal(await page.run("document.documentElement.lang"), "en")
    assert.equal(await page.run("window.stays"), true)
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: the list, both languages and history work`
}

/** Lost input, a hidden page and stored data that cannot be read. */
async function checkRecovery(size: Size): Promise<string> {
  const broken = "{broken"
  const page = await openPage(
    size,
    ["games.cork-pull.v1", "games.sound.v1"]
      .map((key) => `localStorage.setItem("${key}", ${JSON.stringify(broken)});`)
      .join(""),
  )
  try {
    await page.goto("cork-pull/", PLAYING)
    const { spot, floorY } = await stageOf(page)
    const cork = spot(createPlug(seededRng(SEED), floorY).world, PLUG_KEY_ID)
    const pull = await page.run(HINT)
    const stage = `document.querySelector(".stage")`
    for (const lost of [
      `window.dispatchEvent(new Event("blur"))`,
      `document.dispatchEvent(new Event("visibilitychange"))`,
      ...["pointercancel", "lostpointercapture"].map(
        (type) =>
          `${stage}.dispatchEvent(new PointerEvent("${type}", { bubbles: true, pointerId: window.last }))`,
      ),
    ]) {
      await retry(page)
      await page.run(
        `${stage}.addEventListener("pointerdown", (e) => { window.last = e.pointerId })`,
      )
      await page.tap(cork)
      await page.until(`${HINT} !== ${JSON.stringify(pull)}`, `a tap works before ${lost}`)
      await page.pointer("down", { x: 100, y: 300 })
      await sleep(40)
      await page.run(lost)
      await sleep(40)
      await page.pointer("up", { x: 100, y: 300 })
      assert.notEqual(await page.run(HINT), pull, `a lost press does not drop after ${lost}`)
      await page.tap({ x: 100, y: 300 })
      await page.until(`${HINT} === ${JSON.stringify(pull)}`, `the next tap works after ${lost}`)
    }
    await retry(page)
    await page.click(".sound")
    await page.until(
      `document.querySelector(".sound").getAttribute("aria-pressed") === "false"`,
      "the sound turns off without storage",
    )
    for (const key of ["games.cork-pull.v1", "games.sound.v1"]) {
      assert.equal(await page.run(`localStorage.getItem("${key}")`), broken)
      assert.equal(await page.run(`localStorage.getItem("${key}.original")`), null)
    }
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: lost input and broken records are handled`
}

/** A run that nobody plays overflows, and a tap starts the next one. */
async function checkEnd(size: Size): Promise<string> {
  const page = await openPage(size, FAST_CLOCK, SHORT_SEED)
  try {
    await page.goto("split-blade/", PLAYING)
    await page.until(`document.querySelector(".result")`, "the run ends", 25_000)
    await page.shot("split-blade-result")
    await sleep(800)
    await page.click(".stage")
    await page.until(`!document.querySelector(".result") && ${SCORE} === 0`, "a tap restarts")
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: the result and the restart work`
}

/** One tap presses once, even when the browser is slow to send its click. */
async function checkLateClicks(size: Size): Promise<string> {
  const page = await openPage(size, LATE_CLICKS)
  try {
    await page.goto("en/cork-pull/", PLAYING)
    for (const [selector, state, expected] of [
      [".sound", `document.querySelector(".sound").getAttribute("aria-pressed")`, "false"],
      [".lang", "document.documentElement.lang", "ja"],
    ] as const) {
      await page.run("window.late = 0")
      await page.click(selector)
      await page.until("window.late === 1", `${selector} gets a late click`)
      await sleep(100)
      assert.equal(await page.run(state), expected, `one tap on ${selector} presses once`)
    }
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: a late click does not press twice`
}

const started = performance.now()
try {
  const phone = SIZES[2]!
  const desktop = SIZES[3]!
  const reports = await Promise.all([
    ...SIZES.map(checkGames),
    checkPortal(phone),
    checkPortal(desktop),
    checkRecovery(phone),
    checkEnd(phone),
    checkLateClicks(phone),
  ])
  console.log(reports.join("\n"))
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  console.log(`Chromium: no console errors or hydration warnings (${seconds} s)`)
} finally {
  socket.close()
  chrome.kill()
  await once(chrome, "exit")
  server.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
}
