import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createMachine } from "../src/cabinet/machine.ts"
import type { Play, PlayModule, Reading } from "../src/cabinet/play.ts"
import * as corkPull from "../src/games/cork-pull/play.ts"
import { PLUG_KEY_ID, createPlug } from "../src/games/cork-pull/rules.ts"
import * as iceFishing from "../src/games/ice-fishing/play.ts"
import { seededRng } from "../src/games/shared/random.ts"
import {
  FIELD_TOP,
  STRIP_PX,
  fitView,
  floorFor,
  toField,
  toScreen,
} from "../src/games/shared/view.ts"
import { findGame } from "../src/games/registry.ts"
import * as splitBlade from "../src/games/split-blade/play.ts"
import { BLADE_KEY_ID, createBlade } from "../src/games/split-blade/rules.ts"
import type { World } from "../src/games/stack/world.ts"
import { LANGS } from "../src/site.ts"
import { fakeCanvas } from "./canvas.ts"

const SIZE = { width: 390, height: 582 }
const FRAME = 1 / 60
const SEED = 1
const MODULES = { "split-blade": splitBlade, "ice-fishing": iceFishing, "cork-pull": corkPull }
const START: Reading = {
  score: 0,
  stage: 1,
  maxStage: 7,
  seconds: null,
  danger: 0,
  hint: "",
  over: false,
}
const IDLE = { held: false, keys: new Set<string>() }

const openPlay = (module: PlayModule): Play =>
  module.open({ size: SIZE, seed: SEED, lang: () => "en" })

const run = (play: Play, seconds: number, input = IDLE) => {
  for (let count = 0; count < seconds / FRAME; count += 1) play.step(FRAME, input)
}

/** Where a creature of the first pile is on the canvas. */
function spotOf(open: (rng: () => number, floorY: number) => World, id: number) {
  const floorY = floorFor(SIZE)
  const body = open(seededRng(SEED), floorY).bodies.find((other) => other.id === id)!
  return toScreen(fitView(SIZE, floorY), body)
}
const bladeSpot = () => spotOf(createBlade, BLADE_KEY_ID)
const corkSpot = () => spotOf((rng, floorY) => createPlug(rng, floorY).world, PLUG_KEY_ID)

const dragFrom = (from: { x: number; y: number }) => ({
  from,
  last: from,
  startedAt: performance.now() - 1000,
  mouse: false,
})

describe("moves", () => {
  it("cuts only after a drag that is long enough", () => {
    const play = openPlay(splitBlade)
    const at = bladeSpot()
    play.press(at)
    play.release({ x: at.x, y: at.y + 8 }, dragFrom(at))
    run(play, 1)
    expect(play.read("en").score).toBe(0)
    play.press(at)
    play.release({ x: at.x, y: at.y + 40 }, dragFrom(at))
    run(play, 1)
    expect(play.read("en").score).toBeGreaterThan(0)
  })

  it("cuts on a quick flick before the release", () => {
    const play = openPlay(splitBlade)
    const at = bladeSpot()
    play.press(at)
    play.move({ x: at.x, y: at.y + 70 }, { ...dragFrom(at), startedAt: performance.now() })
    run(play, 1)
    expect(play.read("en").score).toBeGreaterThan(0)
  })

  it("pulls on the press and drops on the next release", () => {
    const play = openPlay(corkPull)
    const pull = play.read("en").hint
    const at = corkSpot()
    play.press(at)
    play.release(at, dragFrom(at))
    const drop = play.read("en").hint
    expect(drop).not.toBe(pull)
    play.press({ x: 90, y: 200 })
    expect(play.read("en").hint).toBe(drop)
    play.release({ x: 90, y: 200 }, dragFrom({ x: 90, y: 200 }))
    expect(play.read("en").hint).toBe(pull)
  })

  it("keeps the creature in the pocket when the press is lost", () => {
    const play = openPlay(corkPull)
    const at = corkSpot()
    play.press(at)
    play.release(at, dragFrom(at))
    const drop = play.read("en").hint
    play.press({ x: 90, y: 200 })
    play.cancel()
    play.release({ x: 90, y: 200 }, dragFrom({ x: 90, y: 200 }))
    expect(play.read("en").hint).toBe(drop)
  })

  it("aims with a mouse that hovers, but drops only on a full press", () => {
    const play = openPlay(corkPull)
    const pull = play.read("en").hint
    const at = corkSpot()
    const mouse = { ...dragFrom(at), mouse: true }
    play.press(at)
    play.move({ x: 90, y: 200 }, mouse)
    play.release({ x: 90, y: 200 }, mouse)
    const drop = play.read("en").hint
    expect(drop).not.toBe(pull)
    play.move({ x: 120, y: 200 }, null)
    play.release({ x: 120, y: 200 }, mouse)
    expect(play.read("en").hint).toBe(drop)
    play.press({ x: 120, y: 200 })
    play.cancel()
    play.move({ x: 130, y: 200 }, null)
    play.release({ x: 130, y: 200 }, mouse)
    expect(play.read("en").hint).toBe(drop)
    play.press({ x: 130, y: 200 })
    play.release({ x: 130, y: 200 }, mouse)
    expect(play.read("en").hint).toBe(pull)
  })

  it("casts on a tap shorter than a frame, and with the keyboard", () => {
    for (const keys of [[], [" "]]) {
      const play = openPlay(iceFishing)
      run(play, 1)
      expect(play.read("en").seconds).toBe(60)
      if (keys.length === 0) play.press({ x: 200, y: 300 })
      run(play, 1.5, { held: false, keys: new Set(keys) })
      expect(play.read("en").seconds).toBeLessThan(60)
    }
  })
})

describe("canvas", () => {
  it.each([
    [390, 564],
    [390, 744],
    [1280, 800],
    [844, 260],
  ])("shows the whole field at %d x %d", (width, height) => {
    const size = { width, height }
    const floorY = floorFor(size)
    const view = fitView(size, floorY)
    expect(toScreen(view, { x: -8, y: 0 }).x).toBeGreaterThanOrEqual(-0.001)
    expect(toScreen(view, { x: 368, y: 0 }).x).toBeLessThanOrEqual(width + 0.001)
    expect(toScreen(view, { x: 0, y: 0 }).y).toBeGreaterThanOrEqual(33.9)
    expect(toScreen(view, { x: 0, y: -FIELD_TOP }).y).toBeGreaterThanOrEqual(STRIP_PX - 0.001)
    expect(toScreen(view, { x: 0, y: 0 }).y).toBeGreaterThan(
      toScreen(view, { x: 0, y: -FIELD_TOP }).y,
    )
    expect(toScreen(view, { x: 0, y: floorY }).y).toBeLessThan(height)
    const { x, y } = toField(view, toScreen(view, { x: 123, y: 45 }))
    expect([x, y]).toEqual([expect.closeTo(123), expect.closeTo(45)])
  })

  it.each(Object.entries(MODULES))("%s draws its pieces without text", (_slug, module) => {
    const { ctx, texts } = fakeCanvas()
    const play = openPlay(module)
    play.draw(ctx, FRAME, false)
    expect(texts).toEqual([])
  })

  it.each(Object.entries(MODULES))("%s draws a busy run", (slug, module) => {
    const { ctx } = fakeCanvas()
    const play = openPlay(module)
    const at = module === splitBlade ? bladeSpot() : corkSpot()
    play.press(at)
    play.move({ x: at.x, y: at.y + 40 }, dragFrom(at))
    play.draw(ctx, FRAME, false)
    play.release({ x: at.x, y: at.y + 40 }, dragFrom(at))
    for (let count = 0; count < 180; count += 1) {
      play.step(FRAME, { held: count < 20, keys: IDLE.keys })
      play.draw(ctx, FRAME, count % 2 === 0)
    }
    expect(Number.isInteger(play.read("en").score)).toBe(true)
    expect(play.read("en").maxStage).toBe(findGame(slug)?.maxStage)
  })

  it.each(Object.entries(MODULES))("%s has a short hint in both languages", (_slug, module) => {
    const play = openPlay(module)
    const hints = LANGS.map((lang) => play.read(lang).hint)
    expect(new Set(hints).size).toBe(LANGS.length)
    expect(hints[1]).toMatch(/^[ -~]+$/)
  })
})

/** A game that scores by presses and records what the machine tells it. */
function fakeGame() {
  const calls: string[] = []
  let score = 0
  let over = false
  const module: PlayModule = {
    keys: new Set(["a"]),
    drawIcon: () => {},
    open: () => {
      calls.push("open")
      score = 0
      over = false
      return {
        resize: () => {},
        press: () => {
          calls.push("press")
          score += 10
        },
        move: (_at, drag) => calls.push(drag ? "drag" : "hover"),
        release: () => calls.push("release"),
        cancel: () => calls.push("cancel"),
        step: (_seconds, input) => calls.push(`step ${input.held} ${[...input.keys].join()}`),
        draw: () => {},
        read: () => ({ ...START, score, over }),
      }
    },
  }
  const starts = vi.fn()
  const finishes = vi.fn()
  const aborts = vi.fn()
  const machine = createMachine("fake", START, "ja", {
    onStart: starts,
    onFinish: finishes,
    onAbort: aborts,
  })
  machine.attach(module)
  calls.length = 0
  const end = () => {
    over = true
  }
  return { machine, module, calls, end, starts, finishes, aborts }
}

describe("machine", () => {
  const stored = new Map<string, string>()
  beforeEach(() => {
    stored.clear()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
      },
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const at = { x: 1, y: 1 }
  const record = () => JSON.parse(stored.get("games.fake.v1") ?? "null") as unknown
  const { ctx } = fakeCanvas()

  it("tells one run from the next, and when somebody plays", () => {
    const { machine, end } = fakeGame()
    const first = machine.runs()
    expect(machine.isActive()).toBe(false)
    machine.pointerDown(1, { x: 1, y: 1 }, false)
    expect(machine.isActive()).toBe(true)
    end()
    machine.frame(ctx, 0.01, false)
    expect(machine.isActive()).toBe(false)
    expect(machine.runs()).toBe(first)
    machine.restart()
    expect(machine.runs()).toBe(first + 1)
    expect(machine.isActive()).toBe(false)
  })

  it("recovers from a press that never ended", () => {
    const { machine, calls } = fakeGame()
    machine.pointerDown(1, at, false)
    machine.pointerDown(2, at, false)
    machine.pointerUp(1, at)
    machine.pointerUp(2, at)
    expect(calls).toEqual(["press", "cancel", "press", "release"])
  })

  it("forgets the press and the keys when the input is lost", () => {
    const { machine, calls } = fakeGame()
    machine.key("a", true)
    machine.pointerDown(1, at, false)
    machine.frame(ctx, FRAME, false)
    machine.pointerLost(9)
    machine.frame(ctx, FRAME, false)
    machine.pointerLost(1)
    machine.frame(ctx, FRAME, false)
    machine.pointerDown(3, at, false)
    machine.pointerUp(3, at)
    machine.pointerLost(3)
    expect(calls).toEqual([
      "press",
      "step true a",
      "step true a",
      "cancel",
      "step false ",
      "press",
      "release",
    ])
  })

  it("saves a run once at its end and ignores canvas taps and keys until restarted", () => {
    const { machine, calls, end } = fakeGame()
    machine.pointerDown(1, at, false)
    machine.pointerUp(1, at)
    end()
    machine.frame(ctx, FRAME, false)
    expect(record()).toMatchObject({ bestScore: 10, plays: 1 })
    expect(machine.hud.state).toMatchObject({ over: true, record: 10 })
    for (let count = 0; count < 40; count += 1) machine.frame(ctx, FRAME, false)
    machine.pointerDown(2, at, false)
    expect(machine.key("enter", true)).toBe(false)
    expect(machine.key(" ", true)).toBe(false)
    expect(machine.key("a", true)).toBe(false)
    expect(calls).not.toContain("open")
    machine.restart()
    expect(calls).toContain("open")
    expect(machine.hud.state).toMatchObject({ over: false, score: 0, record: 10 })
    expect(record()).toMatchObject({ plays: 1 })
  })

  it("reports the first press or key of every run once", () => {
    const { machine, starts } = fakeGame()
    machine.frame(ctx, FRAME, false)
    machine.pointerMove(1, at)
    machine.key("x", true)
    machine.restart()
    expect(starts).not.toHaveBeenCalled()
    machine.pointerDown(1, at, false)
    machine.pointerUp(1, at)
    machine.key("a", true)
    expect(starts).toHaveBeenCalledTimes(1)
    machine.restart()
    expect(starts).toHaveBeenCalledTimes(1)
    machine.key("a", true)
    machine.pointerDown(1, at, false)
    expect(starts).toHaveBeenCalledTimes(2)
  })

  const frames = (machine: ReturnType<typeof fakeGame>["machine"], count: number) => {
    for (let frame = 0; frame < count; frame += 1) machine.frame(ctx, 0.04, false)
  }

  it("measures only the time in which a run is played", () => {
    const { machine, end, finishes } = fakeGame()
    frames(machine, 50)
    expect(machine.activeMs()).toBe(0)
    machine.key("a", true)
    frames(machine, 25)
    expect(machine.activeMs()).toBe(1000)
    // The first frame after a hidden page is long, and counts as one frame.
    machine.frame(ctx, 60, false)
    expect(machine.activeMs()).toBe(1050)
    end()
    frames(machine, 50)
    expect(finishes.mock.calls).toEqual([[{ score: 0, stage: 1, durationMs: 1090 }]])
    machine.restart()
    expect(machine.activeMs()).toBe(0)
  })

  it("tells once how a run ended", () => {
    const { machine, module, end, finishes, aborts } = fakeGame()
    machine.pointerDown(1, at, false)
    frames(machine, 5)
    machine.restart()
    expect(aborts.mock.calls).toEqual([[{ durationMs: 200, reason: "restart" }]])
    machine.pointerDown(1, at, false)
    machine.detach()
    machine.detach()
    machine.attach(module)
    expect(aborts.mock.calls.slice(1)).toEqual([[{ durationMs: 0, reason: "detach" }]])
    expect(finishes).not.toHaveBeenCalled()
    machine.pointerDown(1, at, false)
    end()
    frames(machine, 1)
    machine.restart()
    machine.detach()
    expect(finishes).toHaveBeenCalledTimes(1)
    expect(aborts).toHaveBeenCalledTimes(2)
  })

  it("tells nothing about a run that nobody touched", () => {
    const { machine, end, starts, finishes, aborts } = fakeGame()
    machine.restart()
    end()
    frames(machine, 5)
    machine.restart()
    machine.detach()
    for (const event of [starts, finishes, aborts]) expect(event).not.toHaveBeenCalled()
  })

  it("saves a run that is left early, but not one that nobody played", () => {
    const { machine } = fakeGame()
    machine.restart()
    expect(record()).toBeNull()
    machine.pointerDown(1, at, false)
    machine.commit()
    machine.pointerDown(1, at, false)
    machine.detach()
    expect(record()).toMatchObject({ bestScore: 20, plays: 1 })
  })

  const tap = (machine: ReturnType<typeof fakeGame>["machine"]) => {
    machine.pointerDown(1, at, false)
    machine.pointerUp(1, at)
  }

  it("keeps the best score from before the run for the result", () => {
    const { machine, end } = fakeGame()
    expect(machine.hud.state.prevRecord).toBe(0)
    tap(machine)
    end()
    machine.frame(ctx, FRAME, false)
    expect(machine.hud.state).toMatchObject({ score: 10, record: 10, prevRecord: 0 })
    machine.restart()
    expect(machine.hud.state).toMatchObject({ score: 0, record: 10, prevRecord: 10 })
  })
})
