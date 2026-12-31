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
import { ORIGIN, SITE_BASE } from "../src/site.ts"
import { handleApiRequest } from "../src/worker.ts"
import { memoryD1 } from "../test/d1.ts"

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
/** Every frame plays 4 steps of 48 ms, the longest that a game takes, and only the last one draws. */
const FAST_CLOCK = `{
  const next = requestAnimationFrame.bind(window)
  const waiting = new Map()
  let [id, time, asked, hidden] = [0, 0, false, false]
  for (const name of ["drawImage", "fill", "fillRect", "fillText", "stroke", "strokeText"]) {
    const draw = CanvasRenderingContext2D.prototype[name]
    CanvasRenderingContext2D.prototype[name] = function (...args) { if (!hidden) draw.apply(this, args) }
  }
  const ask = () => {
    if (asked || waiting.size === 0) return
    asked = true
    next(() => {
      asked = false
      for (const step of [1, 2, 3, 4]) {
        hidden = step < 4
        time = Math.max(time, performance.now()) + 48
        const due = [...waiting.values()]
        waiting.clear()
        for (const run of due) run(time)
      }
      ask()
    })
  }
  window.requestAnimationFrame = (run) => { waiting.set(++id, run); ask(); return id }
  window.cancelAnimationFrame = (old) => waiting.delete(old)
};`

/** Count the sounds that start, because nobody listens to this browser. */
const COUNT_SOUNDS = `window.sounds = 0; const startSound = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...args) { window.sounds += 1; return startSound.apply(this, args) };`

/** React Aria waits 80 ms for the click of a tap, and then clicks by itself. Without the wait, the real click is always late. */
const LATE_CLICKS = `const wait = window.setTimeout; window.setTimeout = (run, ms, ...args) => (ms === 80 ? queueMicrotask(run) : wait(run, ms, ...args)); window.late = 0; let byItself = false; addEventListener("pointerdown", () => { byItself = false }, true); addEventListener("click", (e) => { if (!e.isTrusted) byItself = true; else if (byItself) window.late += 1 }, true);`

/** A library with an ad for every break. It keeps what the page asks for, and the test ends the ad. */
const TEST_ADS = `window.breaks = []; window.adConfig = () => {}; window.adBreak = (options) => { window.breaks.push(options.name); options.beforeAd(); window.endAd = () => { options.afterAd(); options.adBreakDone({ breakStatus: "viewed" }) } };`

/** Keep what the result card copies, without needing a clipboard permission. */
const CLIPBOARD = `window.copied = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (value) => { window.copied.push(value); return Promise.resolve() } } });`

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
// Headless Chromium reports no hover and no fine pointer until a mouse is present.
const flags = [
  "--headless=new",
  "--no-first-run",
  "--disable-gpu",
  "--disable-dev-shm-usage",
  "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
]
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

const base64 = (text: string) => Buffer.from(text).toString("base64")

/** Answer the API with the real Worker code and an own database, and load nothing from the ad network. */
async function answer(db: ReturnType<typeof memoryD1>, reports: Reply[], request: Reply) {
  const { pathname, search } = new URL(request.url)
  if (request.method === "POST" && pathname.endsWith("/api/plays")) {
    reports.push(JSON.parse(request.postData))
  }
  if (pathname.endsWith("/adsbygoogle.js")) {
    const headers = { "Content-Type": "text/javascript", "Access-Control-Allow-Origin": "*" }
    return {
      responseCode: 200,
      responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })),
    }
  }
  const path = pathname.slice(pathname.indexOf("/api/") + 1)
  const response = await handleApiRequest(
    new Request(`${ORIGIN}${SITE_BASE}${path}${search}`, {
      method: request.method,
      headers: request.headers,
      body: request.postData,
    }),
    { DB: db },
  )
  return {
    responseCode: response.status,
    responseHeaders: [...response.headers].map(([name, value]) => ({ name, value })),
    body: base64(await response.text()),
  }
}

async function openPage(size: Size, before = "", seed = SEED) {
  const db = memoryD1()
  const { browserContextId } = await call("Target.createBrowserContext")
  const { targetId } = await call("Target.createTarget", { url: "about:blank", browserContextId })
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true })
  const send = (method: string, params: object = {}) => call(method, params, sessionId)
  const problems: string[] = []
  /** The body of every report of plays. */
  const reports: Reply[] = []
  let closed = false
  listeners.set(sessionId, ({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      // The page may be gone before its last answer.
      answer(db, reports, params.request)
        .then((reply) => send("Fetch.fulfillRequest", { requestId: params.requestId, ...reply }))
        .catch((error: unknown) => {
          if (!closed) problems.push(String(error))
        })
    }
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
  await send("Fetch.enable", {
    patterns: ["*/api/*", "https://pagead2.googlesyndication.com/*"].map((urlPattern) => ({
      urlPattern,
    })),
  })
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
    db,
    problems,
    reports,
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
      const text = key.length === 1 ? { text: key } : {}
      await send("Input.dispatchKeyEvent", { type: "keyDown", key, ...text })
      return () => send("Input.dispatchKeyEvent", { type: "keyUp", key })
    },
    shot: async (name: string, full = false) => {
      if (!shots) return
      const { data } = await send("Page.captureScreenshot", { captureBeyondViewport: full })
      await writeFile(join(shots, `${size.name}-${name}.png`), Buffer.from(data, "base64"))
    },
    close: () => {
      closed = true
      return call("Target.disposeBrowserContext", { browserContextId })
    },
  }
}

type Page = Awaited<ReturnType<typeof openPage>>

const rowsOf = ({ db }: Page, table: string): Reply[] =>
  db.sqlite
    .prepare(`SELECT * FROM ${table} ORDER BY slug`)
    .all()
    .map((row) => ({ ...row }))

/** The answer reaches the database a little after the page asks. */
async function untilReports(page: Page, count: number, what: string) {
  const end = performance.now() + 3000
  while (page.reports.length < count && performance.now() < end) await sleep(20)
  // One report too many would come right after.
  await sleep(100)
  assert.equal(page.reports.length, count, `${what}: ${JSON.stringify(page.reports)}`)
}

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

async function playBlade(page: Page, seed = SEED) {
  const { spot, floorY } = await stageOf(page)
  const key = spot(createBlade(seededRng(seed), floorY), BLADE_KEY_ID)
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
      if (size.touch) {
        assert.ok(
          await page.run("document.documentElement.scrollHeight <= innerHeight"),
          `${name} locks the document`,
        )
        assert.equal(await page.run("window.scrollY"), 0, `${name} starts at the top`)
      }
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
      if (size.touch) {
        await page.until(
          `document.querySelector('.game-page[data-sheet="how-to"]') && (() => { const r = document.querySelector("#how-to").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && r.bottom <= innerHeight })()`,
          "the guide link opens the how-to sheet",
        )
        assert.equal(await page.run("window.scrollY"), 0, `${name} keeps the page still`)
        await page.until(
          `document.activeElement?.classList.contains("sheet-close")`,
          "the sheet moves the focus to its close button",
        )
        await page.run(TO_FOOTER)
        await page.until(
          `document.querySelector(".sheet-body").scrollTop > 0 && (({ top, width }) => top < innerHeight && width === document.documentElement.clientWidth)(document.querySelector("footer").getBoundingClientRect())`,
          "the footer is in the sheet",
        )
        await page.until(pictures("img"), `${name} shows every picture`)
        await page.shot(`${slug}-full`, true)
        await page.click(".sheet-close")
        await page.until(`!document.querySelector(".game-page[data-sheet]")`, "the sheet closes")
        assert.equal(await page.run("window.scrollY"), 0, `${name} stays at the top`)
        await page.until(
          `document.activeElement?.className === "stage"`,
          "closing the sheet returns the focus to the game",
        )
        assert.ok(
          await page.run("document.documentElement.scrollHeight <= innerHeight"),
          `${name} stays locked`,
        )
        await page.click(".rank-open")
        await page.until(
          `document.querySelector('.game-page[data-sheet="ranking"]') && (() => { const r = document.querySelector("#ranking").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && r.width > 0 })()`,
          "the rank button opens the ranking sheet",
        )
        await page.click(".sheet-close")
        await page.until(
          `!document.querySelector(".game-page[data-sheet]")`,
          "the ranking sheet closes",
        )
        assert.equal(await page.run("window.scrollY"), 0, `${name} returns to the game`)
      } else {
        await page.until(`scrollY > innerHeight * 0.5`, "the guide link scrolls")
        assert.equal(
          await page.run(`document.querySelector(".game-page[data-sheet]")`),
          null,
          "desktop does not open the sheet",
        )
        await page.run(TO_FOOTER)
        await page.until(
          `(({ top, width }) => top < innerHeight && width === document.documentElement.clientWidth)(document.querySelector("footer").getBoundingClientRect())`,
          "the footer is on the page",
        )
        await page.until(pictures("img"), `${name} shows every picture`)
        await page.shot(`${slug}-full`, true)
      }
    }
    // Every game was restarted once in the middle of a run, and then left by loading another page.
    await untilReports(page, 3, `${size.name} reports once for each game`)
    const device = size.touch ? { mobile_plays: 1 } : { desktop_plays: 1 }
    for (const row of rowsOf(page, "daily_stats")) {
      assert.partialDeepStrictEqual(row, { plays: 1, completed: 0, retries: 1, ...device })
      assert.ok(row.duration_ms > 0, `${row.slug} has a duration`)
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
    assert.deepEqual(page.reports, [], "a run in progress sends nothing")
    await page.click(".back")
    await page.until(
      `document.querySelector(".plays")?.textContent === "累計 1 回プレイ"`,
      "the list counts the run that was just left",
    )
    await untilReports(page, 1, "leaving a run sends one report")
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

/** The point halfway between the top of the canvas and the result. */
const ABOVE_RESULT = `(() => { const stage = document.querySelector(".stage").getBoundingClientRect(); const card = document.querySelector(".result").getBoundingClientRect(); return { x: stage.x + stage.width / 2, y: (stage.y + card.y) / 2 } })()`

/** A run that nobody plays overflows, and only the buttons leave the result. */
async function checkEnd(size: Size): Promise<string> {
  const page = await openPage(size, FAST_CLOCK, SHORT_SEED)
  try {
    await page.goto("split-blade/", PLAYING)
    await page.until(`document.querySelector(".result")`, "the run ends", 25_000)
    await page.shot("split-blade-result")
    await sleep(800)
    await page.click(".result .progress")
    await page.tap(await page.run(ABOVE_RESULT))
    for (const key of ["r", "Enter", " "]) await (await page.key(key))()
    await sleep(100)
    assert.ok(
      await page.run(`document.querySelector(".result") !== null`),
      "taps outside and keys keep the result open",
    )
    await page.click(".replay")
    await page.until(`!document.querySelector(".result")`, "the replay button restarts")
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: the result and the restart work`
}

/** The result waits for the ad, and a second press does nothing. */
async function watchAd(page: Page, name: string) {
  await page.until("window.endAd", "the ad starts")
  const disabled = `[...document.querySelectorAll(".cabinet .again, .replay, .next-game")].map((e) => e.disabled)`
  assert.deepEqual(await page.run(disabled), [true, true, true])
  assert.deepEqual(await page.run("window.breaks"), [name])
  await page.run("window.endAd()")
}

/** The button of the result starts the next run after the ad, and only once. */
async function checkReplay(size: Size): Promise<string> {
  const page = await openPage(size, FAST_CLOCK + TEST_ADS, SHORT_SEED)
  try {
    await page.goto("split-blade/", PLAYING)
    await page.until(`document.querySelector(".result")`, "the run ends", 25_000)
    await sleep(400)
    await page.click(".replay")
    await watchAd(page, "retry")
    await page.until(`!document.querySelector(".result")`, "the next run starts")
    assert.equal(await page.run("document.activeElement.className"), "stage")
    await untilReports(page, 1, "an ad after a run that nobody touched")
    assert.deepEqual(rowsOf(page, "play_stats"), [], "a run that nobody touched is not a play")
    assert.partialDeepStrictEqual(rowsOf(page, "daily_stats"), [
      { plays: 0, completed: 0, retries: 0, duration_ms: 0, ad_viewed: 1 },
    ])

    await playBlade(page, SHORT_SEED)
    await page.until(`document.querySelector(".result")`, "the played run ends", 60_000)
    const score = await page.run(SCORE)
    await sleep(400)
    assert.equal(page.reports.length, 1, "a run sends nothing before its result is left")
    await page.click(".replay")
    await page.until(`!document.querySelector(".result")`, "the run after it starts")
    await untilReports(page, 2, "the replay button reports the run")
    assert.partialDeepStrictEqual(rowsOf(page, "daily_stats"), [
      { plays: 1, completed: 1, retries: 1, next_games: 0, score_sum: score, max_score: score },
    ])
    assert.partialDeepStrictEqual(rowsOf(page, "daily_stats"), [{ ad_viewed: 1, ad_skipped: 1 }])
    assert.partialDeepStrictEqual(rowsOf(page, "daily_stage_stats"), [{ count: 1 }])
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: the replay button works`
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

const CARD = `(() => {
  const box = (e) => e.getBoundingClientRect()
  const card = document.querySelector(".result")
  const stage = box(document.querySelector(".stage"))
  const all = [...card.querySelectorAll("*")].filter((e) => !(e instanceof SVGElement) && e.getClientRects().length)
  const rows = [...card.children].map(box)
  const inner = box(card)
  return {
    wide: document.documentElement.scrollWidth - innerWidth,
    margins: [inner.left - stage.left, stage.right - inner.right, inner.top - stage.top, stage.bottom - inner.bottom].map(Math.round),
    scrolls: card.scrollHeight - card.clientHeight,
    overlap: Math.max(...rows.slice(1).map((r, i) => rows[i].bottom - r.top)),
    out: all.filter((e) => box(e).left < inner.left || box(e).right > inner.right).map((e) => e.className),
    cut: all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && e.tagName !== "INPUT").map((e) => e.textContent),
    small: Math.min(...all.map((e) => parseFloat(getComputedStyle(e).fontSize))),
  }
})()`

const SHARE = `(() => {
  const row = document.querySelector(".result .share-row")
  const link = row?.querySelector(".share-x")
  const copy = row?.querySelector(".share-copy")
  if (!row || !link || !copy) return { row: false }
  const box = (e) => e.getBoundingClientRect()
  const url = new URL(link.href)
  return {
    row: true,
    origin: url.origin,
    path: url.pathname,
    text: url.searchParams.get("text"),
    target: url.searchParams.get("url"),
    blank: link.target,
    rel: link.rel,
    sideBySide: Math.abs(box(link).top - box(copy).top) < 1 && box(link).right <= box(copy).left,
  }
})()`

/** The result fits the canvas in both languages. The page ends in the language that it had. */
async function checkCard(
  page: Page,
  name: string,
  { saved = false, copy = false }: { saved?: boolean; copy?: boolean } = {},
) {
  for (const _ of ["ja", "en"]) {
    const lang = await page.run("document.documentElement.lang")
    const card = await page.run(CARD)
    const where = `${name} ${lang} ${JSON.stringify(card)}`
    assert.ok(card.wide <= 0 && card.scrolls <= 0, `the result overflows: ${where}`)
    assert.ok(Math.min(...card.margins) >= 8, `the result fits the canvas: ${where}`)
    assert.ok(card.overlap <= 0, `overlap: ${where}`)
    assert.deepEqual([card.out, card.cut], [[], []], `text is cut: ${where}`)
    assert.ok(card.small >= 12, `small text: ${where}`)
    const share = await page.run(SHARE)
    const sharedWhere = `${where} ${JSON.stringify(share)}`
    assert.ok(share.row && share.sideBySide, `the share row is side by side: ${sharedWhere}`)
    assert.equal(`${share.origin}${share.path}`, "https://x.com/intent/post", sharedWhere)
    assert.equal(share.blank, "_blank", sharedWhere)
    assert.equal(share.rel, "noopener noreferrer", sharedWhere)
    const route = lang === "en" ? "en/split-blade/" : "split-blade/"
    assert.equal(share.target, `https://s.conao3.com/games/${route}`, sharedWhere)
    const title = lang === "ja" ? "斬撃分裂 [\\d,]+点" : "Split Blade: [\\d,]+ pts"
    const detail = saved
      ? lang === "ja"
        ? "\\(25位 / 25人\\)"
        : "\\(#25 of 25\\)"
      : lang === "ja"
        ? "\\([1-7]段目\\)"
        : "\\(Stage [1-7]\\)"
    assert.match(share.text, new RegExp(`^${title} ${detail} #puchicade$`), sharedWhere)
    await page.shot(`${name}-${lang}`)
    if (copy) {
      const label = lang === "ja" ? "結果をコピー" : "Copy result"
      const copiedLabel = lang === "ja" ? "コピー済み" : "Copied"
      const state = `[Boolean(document.querySelector(".result")), window.breaks.length, location.pathname]`
      const before = await page.run(state)
      const count = await page.run("window.copied.length")
      await page.run(
        `(() => { window.copyFeedbackMs = new Promise((resolve) => {
          const button = document.querySelector(".share-copy")
          let shownAt = null
          const observer = new MutationObserver(() => {
            const text = button.textContent
            if (shownAt === null && text.includes(${JSON.stringify(copiedLabel)})) shownAt = performance.now()
            else if (shownAt !== null && text.includes(${JSON.stringify(label)})) {
              observer.disconnect()
              resolve(performance.now() - shownAt)
            }
          })
          observer.observe(button, { subtree: true, childList: true, characterData: true })
        }) })()`,
      )
      await page.click(".share-copy")
      await page.until(`window.copied.length > ${count}`, "copy writes the result")
      assert.equal(
        await page.run(`window.copied[window.copied.length - 1]`),
        `${share.text}\n${share.target}`,
        `copied text: ${sharedWhere}`,
      )
      await page.until(
        `document.querySelector(".share-copy").textContent.includes(${JSON.stringify(copiedLabel)})`,
        "the copy button shows feedback",
      )
      assert.deepEqual(await page.run(state), before, "copying keeps the result open")
      const elapsed = await page.run("window.copyFeedbackMs")
      assert.ok(
        elapsed >= 1800 && elapsed <= 2800,
        `copy feedback lasts about 2 seconds: ${elapsed} ms ${sharedWhere}`,
      )
    }
    await page.click(".lang")
    await page.until(`document.documentElement.lang !== "${lang}"`, "the language changes")
  }
}

/** Fill the ranking with 24 players that have the longest names and scores. */
function seedRanking({ db }: Page) {
  const plays = db.sqlite.prepare("INSERT INTO play_stats VALUES (?, ?, 1)")
  plays.run("split-blade", 1_234_566)
  plays.run("ice-fishing", 999)
  const entry = db.sqlite.prepare(
    "INSERT INTO leaderboard_entries (slug, player_id, player_name, score, stage, created_at, updated_at) VALUES ('split-blade', ?, ?, ?, 7, 1, 1)",
  )
  const names = ["斬撃分裂の達人になりたいスライム王", "WWWWWWWWWWWWWWWW", "Mio", "ゆうた"]
  for (let place = 0; place < 24; place += 1) {
    entry.run(`player-${place}`, names[place % names.length]!, 10_000_000 - place * 1000)
  }
}

/** From the first press to the ranking, the next game and the list. */
async function checkRanking(size: Size): Promise<string> {
  const page = await openPage(size, FAST_CLOCK + TEST_ADS + CLIPBOARD, SHORT_SEED)
  const result = `document.querySelector(".result")`
  const plays = `document.querySelector("#ranking .plays")?.textContent`
  const rows = `document.querySelectorAll(".rank-row").length`
  try {
    seedRanking(page)
    await page.goto("split-blade/", PLAYING)
    await page.until(`${rows} === 20`, "the ranking is on the page")
    assert.equal(await page.run(plays), "累計 1,234,566 回プレイ", "a visit is not a play")
    await playBlade(page, SHORT_SEED)
    await page.until(result, "the run ends", 60_000)
    const score = await page.run(SCORE)
    assert.ok(score > 0, "the run has a score")
    await sleep(400)
    await checkCard(page, "result-form")

    const input = `document.querySelector(".rank-form input")`
    const disabled = `document.querySelector(".rank-submit").disabled`
    assert.deepEqual(await page.run(`[${input}.value, ${disabled}]`), ["", true])
    await page.click(".rank-form input")
    await page.until(`document.activeElement === ${input}`, "the name gets the focus")
    for (const key of " rR r ") await (await page.key(key))()
    assert.deepEqual(await page.run(`[${input}.value, ${disabled}]`), [" rR r ", false])
    assert.equal(await page.run(SCORE), score, "typing a name does not restart")
    await page.shot("result-name")
    await page.run(
      `{ const real = window.fetch; window.fetch = () => { window.fetch = real; return Promise.reject(new TypeError("offline")) } }`,
    )
    await page.click(".rank-submit")
    await page.until(`document.querySelector(".rank-form [role=alert]")`, "a failure is shown")
    await checkCard(page, "result-error")
    await page.click(".rank-submit")
    await page.until(`document.querySelector(".rank-saved")`, "the score is saved")
    assert.match(
      await page.run(`document.querySelector(".rank-saved").textContent`),
      /25位 \/ 25人記録更新/,
    )
    assert.equal(
      await page.run(`JSON.parse(localStorage.getItem("games.profile.v1")).name`),
      "rR r",
    )
    await checkCard(page, "result-saved", { saved: true, copy: true })

    const own = `document.querySelector('.rank-row[data-self="true"][data-apart="true"]')`
    await page.until(`${rows} === 21 && ${own}`, "the ranking shows the player below the top")
    assert.match(await page.run(`${own}.textContent`), /^25位rR rあなた/)
    await page.click(".rank-saved a")
    if (size.touch) {
      await page.until(
        `document.querySelector('.game-page[data-sheet="ranking"]') && (() => { const r = document.querySelector("#ranking").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && r.width > 0 })()`,
        "the link opens the ranking sheet",
      )
      assert.equal(await page.run("scrollY"), 0, "the ranking sheet keeps the page still")
      await sleep(300)
      assert.deepEqual(
        await page.run(
          `[...document.querySelectorAll(".rank-row, .leaderboard *")].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth - 8 || r.left < -1 }).map((e) => e.textContent)`,
        ),
        [],
        "the ranking fits the sheet",
      )
      await page.shot("ranking")
      await page.run(
        "document.querySelector('.sheet-body .rank-list').lastElementChild.scrollIntoView({ block: 'end', behavior: 'instant' })",
      )
      await page.shot("ranking-self")
      await page.click(".sheet-close")
      await page.until(
        `!document.querySelector(".game-page[data-sheet]") && document.querySelector(".result")`,
        "the ranking sheet closes to the result",
      )
      assert.equal(await page.run("scrollY"), 0, "the result stays at the top")
    } else {
      await page.until("scrollY > innerHeight * 0.5", "the link opens the ranking")
      await sleep(700)
      assert.deepEqual(
        await page.run(
          `[...document.querySelectorAll(".rank-row, .leaderboard *")].filter((e) => e.getBoundingClientRect().right > innerWidth - 8).map((e) => e.textContent)`,
        ),
        [],
        "the ranking fits the page",
      )
      await page.shot("ranking")
      await page.run(
        "document.querySelector('.rank-list').lastElementChild.scrollIntoView({ block: 'end', behavior: 'instant' })",
      )
      await page.shot("ranking-self")
      await page.run("scrollTo({ top: 0, behavior: 'instant' })")
      await sleep(200)
    }

    await page.click(".rank-saved button")
    await page.until(input, "the name can change")
    await page.click(".rank-form input")
    await page.run(`${input}.setSelectionRange(9, 9)`)
    await (
      await page.key("!")
    )()
    await page.click(".rank-submit")
    await page.until(`${own}?.textContent.includes("rR r!")`, "the ranking shows the new name")
    assert.match(await page.run(`document.querySelector(".rank-saved").textContent`), /記録更新/)

    assert.deepEqual(page.reports, [], "a run sends nothing before its result is left")
    await page.click(".next-game")
    await watchAd(page, "next-game")
    await page.until(
      `location.pathname.endsWith("/ice-fishing/") && ${PLAYING}`,
      "the next game opens after the ad",
    )
    await untilReports(page, 1, "the run, the ad and the next game are one report")
    const [day, ...otherDays] = rowsOf(page, "daily_stats")
    assert.deepEqual(otherDays, [])
    assert.partialDeepStrictEqual(day, {
      slug: "split-blade",
      plays: 1,
      completed: 1,
      retries: 0,
      next_games: 1,
      submissions: 2,
      score_sum: score,
      max_score: score,
      mobile_plays: size.touch ? 1 : 0,
      desktop_plays: size.touch ? 0 : 1,
      ja_plays: 1,
      en_plays: 0,
      ad_viewed: 1,
      ad_skipped: 0,
      ad_timeout: 0,
    })
    assert.ok(day.duration_ms > 0, "the run has a duration")
    const [stage, ...otherStages] = rowsOf(page, "daily_stage_stats")
    assert.deepEqual(otherStages, [])
    assert.partialDeepStrictEqual(stage, { slug: "split-blade", count: 1 })
    assert.ok(stage.stage >= 1 && stage.stage <= 7, "the stage is one of the game")
    assert.equal(await page.run("scrollY"), 0)
    await page.until(`${plays} === "累計 999 回プレイ"`, "the next game has its own count")
    await page.until(`document.querySelector(".rank-note")`, "an empty ranking")
    await page.run("document.querySelector('#ranking').scrollIntoView({ behavior: 'instant' })")
    await page.shot("ranking-empty")

    for (const [path, total, champion] of [
      ["", "累計 1,235,566 回プレイ", "1位"],
      ["en/", "1,235,566 total plays", "#1"],
    ] as const) {
      await page.goto(
        path,
        `document.querySelector(".plays") && document.querySelector(".champion")`,
      )
      assert.equal(await page.run(`document.querySelector(".plays").textContent`), total)
      const top = await page.run(`document.querySelector(".champion").textContent`)
      assert.equal(top, `${champion} 斬撃分裂の達人になりたいスライム王 10,000,000`)
      assert.deepEqual(
        await page.run(
          `[...document.querySelectorAll(".card")].filter((card) => [...card.querySelectorAll(".card-stats, .card-stats *")].some((e) => e.getBoundingClientRect().right > card.getBoundingClientRect().right - 8)).map((e) => e.textContent)`,
        ),
        [],
        "the counts fit the card",
      )
      assert.ok(await page.run("document.documentElement.scrollWidth <= innerWidth"))
      await page.shot(path ? "portal-plays-en" : "portal-plays-ja", true)
    }
    assert.deepEqual(page.problems, [])
  } finally {
    await page.close()
  }
  return `${size.name}: the ranking, the play counts and the way to the next game work`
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
    checkReplay(phone),
    checkLateClicks(phone),
    ...SIZES.map(checkRanking),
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
