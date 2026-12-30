import { describe, expect, it } from "vite-plus/test"
import {
  CURRENT_BAND,
  FRENZY_S,
  HOLE_X,
  ICE_BOTTOM,
  KNOCK_DEPTH,
  RUSH_S,
  STREAK_S,
  TAP_DEPTH,
  TREASURE_PITY,
  TREASURE_S,
  createFishing,
  depthY,
  girthOf,
  holeWidth,
  inCurrent,
  isThreat,
  lengthOf,
  potOf,
  stepFishing,
  streakRate,
} from "../src/games/ice-fishing/rules.ts"
import type { Fish, FishEvent, Fishing } from "../src/games/ice-fishing/rules.ts"
import { feedFishing } from "../src/games/ice-fishing/effects.ts"
import { drawSeaScene } from "../src/games/ice-fishing/scene.ts"
import { createFx } from "../src/games/shared/fx.ts"
import { seededRng } from "../src/games/shared/random.ts"
import { fitView } from "../src/games/shared/view.ts"
import { fakeCanvas } from "./canvas.ts"

const DT = 1 / 120
const FLOOR = 520
const IDLE = { hold: false, steer: 0 } as const
const HOLD = { hold: true, steer: 0 } as const

function rising(stage: number, hole: number, depth = 0.6): Fishing {
  const game = createFishing(seededRng(1), FLOOR)
  for (const fish of game.fish) fish.calm = 1e6
  Object.assign(game.hook, { phase: "rise", stage, x: HOLE_X, y: depthY(game, depth) })
  game.hole = hole
  game.started = true
  return game
}

function put(game: Fishing, stage: number, dx = 0): Fish {
  const fish = game.fish.find((other) => other.stage === stage)!
  return Object.assign(fish, { x: game.hook.x + dx, y: game.hook.y - 20, vx: 0, calm: 0 })
}

/** Run until the event happens, without touching any new fish. */
function until(game: Fishing, kind: FishEvent["kind"], input: typeof IDLE | typeof HOLD = IDLE) {
  for (let step = 0; step < 12 / DT; step += 1) {
    const known = new Set(game.fish)
    const events = stepFishing(game, input, DT, seededRng(step))
    for (const fish of game.fish) if (!known.has(fish)) fish.calm = 1e6
    const found = events.find((event) => event.kind === kind)
    if (found) return found
  }
  throw new Error(`no ${kind} event`)
}

describe("ice fishing", () => {
  it("makes the hole as wide as the fish of the same stage", () => {
    const game = createFishing(seededRng(1), FLOOR)
    for (const hole of [2, 3, 4, 5, 6]) {
      expect(holeWidth({ ...game, hole })).toBe(girthOf(hole))
      expect(girthOf(hole)).toBeGreaterThan(girthOf(hole - 1))
      expect(lengthOf(hole)).toBeGreaterThan(lengthOf(hole - 1))
    }
    expect(game.hole).toBe(2)
  })

  it("grows and speeds up when it meets the same fish", () => {
    const game = rising(1, 2)
    put(game, 1)
    stepFishing(game, IDLE, DT, seededRng(1))
    expect([game.hook.stage, game.hook.merges]).toEqual([2, 1])
    const { y } = game.hook
    stepFishing(game, IDLE, DT, seededRng(1))
    const grown = y - game.hook.y
    const plain = rising(1, 2)
    const from = plain.hook.y
    stepFishing(plain, IDLE, DT, seededRng(1))
    expect(grown).toBeGreaterThan(from - plain.hook.y)
  })

  it("bounces off a bigger fish and slows down for 0.25 seconds", () => {
    const game = rising(1, 2)
    put(game, 3, 12)
    const [event] = stepFishing(game, IDLE, DT, seededRng(1))
    expect([event!.kind, game.hook.stage]).toEqual(["bonk", 1])
    const { x, y } = game.hook
    for (let step = 0; step < 24; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook.x).toBeLessThan(x - 30)
    expect(y - game.hook.y).toBeLessThan(165 * 24 * DT * 0.5)
    for (let step = 0; step < 8; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook.slow).toBe(0)
  })

  it("shoves a smaller fish aside without slowing down", () => {
    const game = rising(3, 3)
    const fish = put(game, 1, 8)
    stepFishing(game, IDLE, DT, seededRng(1))
    expect(fish.push).toBeGreaterThan(0)
    expect([game.hook.stage, game.hook.slow]).toEqual([3, 0])
  })

  it.each([
    [1, 2],
    [2, 2],
    [4, 5],
  ])("lands stage %d through hole %d and casts again after 0.22 seconds", (stage, hole) => {
    const game = rising(stage, hole)
    const event = until(game, "land")
    expect(event).toMatchObject({ stage })
    expect(game.score).toBeGreaterThan(0)
    expect(game.hole).toBe(hole)
    for (let step = 0; step < 0.23 / DT; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook).toMatchObject({ phase: "ready", stage: 1, frayed: false })
  })

  it("cracks hole 2 with a shark, then lands the tuna", () => {
    const game = rising(4, 2)
    const before = game.fish.length
    until(game, "crack")
    expect([game.hole, game.hook.stage, game.hook.frayed]).toEqual([3, 3, true])
    const other = game.fish.at(-1)!
    expect(game.fish).toHaveLength(before + 1)
    expect(other).toMatchObject({ stage: 3, gold: true })
    for (let step = 0; step < 0.35 / DT; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook.y).toBeCloseTo(depthY(game, KNOCK_DEPTH), -1)
    const event = until(game, "land")
    expect(event).toMatchObject({ stage: 3, bonus: 1, score: 120 })
  })

  it("cracks hole 3 with a shark, then lands a golden shark after a merge", () => {
    const game = rising(4, 3)
    until(game, "crack")
    expect([game.hole, game.hook.stage]).toEqual([4, 3])
    Object.assign(game.fish.at(-1)!, { x: HOLE_X, y: depthY(game, 0.3), vx: 0, vy: 0, calm: 0 })
    until(game, "eat")
    expect([game.hook.stage, game.hook.bonus]).toEqual([4, 2])
    expect(until(game, "land")).toMatchObject({ stage: 4, score: 450 })
  })

  it("snaps a frayed line that jams again", () => {
    const game = rising(4, 2)
    until(game, "crack")
    Object.assign(game.fish.at(-1)!, { x: HOLE_X, y: depthY(game, 0.3), vx: 0, vy: 0, calm: 0 })
    until(game, "eat")
    expect(until(game, "snap")).toMatchObject({ stage: 4 })
    expect([game.score, game.hole, game.hook.phase]).toEqual([0, 3, "snap"])
    for (let step = 0; step < 0.71 / DT; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook).toMatchObject({ phase: "ready", stage: 1, frayed: false })
  })

  it("shrinks the hole to stage 4 after the biggest fish", () => {
    const game = rising(6, 6)
    expect(until(game, "land")).toMatchObject({ stage: 6, score: 1500 })
    expect(game.hole).toBe(4)
  })

  it("dives to 78% on a tap, or to the depth where a hold ends", () => {
    const tap = createFishing(seededRng(2), FLOOR)
    stepFishing(tap, HOLD, DT, seededRng(1))
    while (tap.hook.phase === "dive") {
      expect(stepFishing(tap, IDLE, DT, seededRng(1))).toEqual([])
    }
    expect(tap.hook.y).toBeCloseTo(depthY(tap, TAP_DEPTH))
    const held = createFishing(seededRng(2), FLOOR)
    for (let step = 0; step < 0.4 / DT; step += 1) stepFishing(held, HOLD, DT, seededRng(1))
    stepFishing(held, IDLE, DT, seededRng(1))
    expect(held.hook.phase).toBe("rise")
    expect(held.hook.y).toBeGreaterThan(ICE_BOTTOM + 200)
    expect(held.hook.y).toBeLessThan(tap.hook.y)
  })

  it("counts 60 seconds from the first cast", () => {
    const game = createFishing(seededRng(4), FLOOR)
    const rng = seededRng(4)
    for (let step = 0; step < 2 / DT; step += 1) stepFishing(game, IDLE, DT, rng)
    expect(game.timeLeft).toBe(RUSH_S)
    for (let step = 0; step < 60.1 / DT; step += 1) {
      // A treasure would add time.
      for (const fish of game.fish) fish.treasure = false
      stepFishing(game, HOLD, DT, rng)
    }
    expect([game.timeLeft, game.over]).toEqual([0, true])
    expect(game.caught).toBeGreaterThan(5)
  })
})

const VIEW = fitView({ width: 390, height: 582 }, FLOOR)
const textsOf = (game: Fishing): string[] => {
  const { ctx, texts } = fakeCanvas()
  drawSeaScene(ctx, VIEW, game, createFx())
  return texts
}

const landAfter = (streak: number, streakLeft: number, stage: number) => {
  const game = Object.assign(rising(stage, 4), { streak, streakLeft })
  const event = until(game, "land")
  expect(Number.isInteger(game.score)).toBe(true)
  return [event, game.streak] as const
}

describe("ice fishing streak and pot", () => {
  it("shows the points at stake only while something is at stake", () => {
    const game = rising(1, 2)
    expect(textsOf(game)).toEqual([])
    game.hook.bonus = 1
    expect(textsOf(game)).toEqual(["10"])
    Object.assign(game.hook, { stage: 4, bonus: 9, frayed: true })
    expect(potOf(game)).toBe(1500)
    expect(textsOf(game)).toEqual(["1,500"])
    game.hook.phase = "land"
    expect(textsOf(game)).toEqual([])
  })

  it("raises the rate with every catch in time, up to 2 times", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(streakRate)).toEqual([1, 1, 1.25, 1.5, 1.75, 2, 2])
    expect(landAfter(0, 0, 3)).toMatchObject([{ score: 60, streak: 1 }, 1])
    expect(landAfter(1, STREAK_S, 3)).toMatchObject([{ score: 75, streak: 2 }, 2])
    expect(landAfter(1, STREAK_S, 1)).toMatchObject([{ score: 6 }, 2])
    expect(landAfter(7, STREAK_S, 3)).toMatchObject([{ score: 120, streak: 8 }, 8])
  })

  it("loses the streak when the time is up or the line snaps", () => {
    const late = Object.assign(rising(1, 2), { streak: 3, streakLeft: DT })
    stepFishing(late, IDLE, DT, seededRng(1))
    expect([late.streak, late.streakLeft]).toEqual([0, 0])
    const torn = Object.assign(rising(4, 3), { streak: 3, streakLeft: STREAK_S })
    torn.hook.frayed = true
    until(torn, "snap")
    expect([torn.streak, torn.streakLeft]).toEqual([0, 0])
  })

  it("draws the streak with its rate", () => {
    const game = Object.assign(rising(1, 2), { streak: 1, streakLeft: 5 })
    expect(textsOf(game)).toEqual([])
    game.streak = 3
    expect(new Set(textsOf(game))).toEqual(new Set(["x1.5"]))
  })
})

/** Hold until the hook is at the depth, then let go. */
const castTo = (depth: number) => {
  const game = createFishing(seededRng(2), FLOOR)
  for (const fish of game.fish) fish.calm = 1e6
  const y = depthY(game, depth)
  while (game.hook.y < y) stepFishing(game, HOLD, DT, seededRng(1))
  return { game, events: stepFishing(game, IDLE, DT, seededRng(1)) }
}

describe("ice fishing casts", () => {
  it("rewards a release inside the current", () => {
    const { game, events } = castTo(CURRENT_BAND[0] + 0.03)
    expect(events.map(({ kind }) => kind)).toEqual(["perfect"])
    expect(game.hook).toMatchObject({ phase: "rise", bonus: 1 })
    const { y } = game.hook
    for (let step = 0; step < 12; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(y - game.hook.y).toBeGreaterThan(165 * 12 * DT * 2)
  })

  it.each([0.4, 0.8])("leaves a release at the depth %d as it is", (depth) => {
    const { game, events } = castTo(depth)
    expect([events, game.hook.phase, game.hook.bonus]).toEqual([[], "rise", 0])
  })

  it("gives nothing for a tap or for the sea floor", () => {
    const tap = createFishing(seededRng(2), FLOOR)
    stepFishing(tap, HOLD, DT, seededRng(1))
    const bottom = createFishing(seededRng(2), FLOOR)
    for (const [game, input] of [
      [tap, IDLE],
      [bottom, HOLD],
    ] as const) {
      do stepFishing(game, input, DT, seededRng(1))
      while (game.hook.phase === "dive")
      expect(game.hook.bonus).toBe(0)
    }
    expect(inCurrent(tap, depthY(tap, 0.6))).toBe(true)
  })

  it("warns only about bigger fish that come closer", () => {
    const game = rising(2, 2)
    const big = Object.assign(put(game, 4, 90), { vx: -30 })
    expect(isThreat(game, big)).toBe(true)
    expect(isThreat(game, { ...big, vx: 30 })).toBe(false)
    expect(isThreat(game, { ...big, calm: 0.5 })).toBe(false)
    expect(isThreat(game, { ...big, x: game.hook.x + 111 })).toBe(false)
    expect(isThreat(game, { ...big, y: game.hook.y - 76 })).toBe(false)
    expect(isThreat(game, { ...big, stage: 2 })).toBe(false)
    expect(isThreat({ ...game, frenzyLeft: 1 }, big)).toBe(false)
    expect(textsOf(game)).toEqual([])
  })
})

const landWith = (stage: number, state: Partial<Fishing>) => {
  const game = Object.assign(rising(stage, 5), { streakLeft: STREAK_S }, state)
  until(game, "land")
  return game.frenzyLeft
}

const golden = (frenzyLeft: number) => {
  const game = Object.assign(rising(1, 2), { frenzyLeft })
  game.fish = []
  stepFishing(game, IDLE, DT, () => 0.2)
  return game.fish.filter(({ gold, treasure }) => gold && !treasure).length
}

describe("ice fishing luck", () => {
  it("starts a frenzy with a giant or the third catch in a row, after its cooldown", () => {
    expect(landWith(5, {})).toBe(FRENZY_S)
    expect(landWith(1, { streak: 2 })).toBe(FRENZY_S)
    expect(landWith(1, { streak: 1 })).toBe(0)
    expect(landWith(5, { frenzyCooldown: 9 })).toBe(0)
  })

  it("pushes bigger fish aside during a frenzy", () => {
    const game = Object.assign(rising(1, 2), { frenzyLeft: 1 })
    const fish = put(game, 3, 12)
    const events = stepFishing(game, IDLE, DT, seededRng(1))
    expect(events.map(({ kind }) => kind)).toEqual(["nudge"])
    expect(fish.push).toBeGreaterThan(0)
    expect(game.hook.slow).toBe(0)
  })

  it("brings more golden fish during a frenzy", () => {
    expect([golden(0), golden(1)]).toEqual([0, 11])
  })

  it("brings treasure only after the first cast, and never too late", () => {
    const game = createFishing(() => 0, FLOOR)
    expect(game.fish.some(({ treasure }) => treasure)).toBe(false)
    const unlucky = rising(1, 2)
    let count = 0
    while (!unlucky.fish.some(({ treasure }) => treasure)) {
      unlucky.fish = unlucky.fish.slice(1)
      stepFishing(unlucky, IDLE, DT, () => 0.99)
      count += 1
    }
    expect(count).toBe(TREASURE_PITY + 1)
    expect([unlucky.restockCount, unlucky.treasurePity]).toEqual([count, 0])
    expect(unlucky.fish.find(({ treasure }) => treasure)!.gold).toBe(true)
  })

  it("adds 2 to the bonus and 5 seconds for a treasure, up to the full time", () => {
    for (const [timeLeft, expected] of [
      [30, 30 + TREASURE_S],
      [58, RUSH_S],
    ] as const) {
      const game = Object.assign(rising(1, 2), { timeLeft })
      Object.assign(put(game, 1), { gold: true, treasure: true })
      const [event] = stepFishing(game, IDLE, DT, seededRng(1))
      expect(event).toMatchObject({ kind: "eat", treasure: true })
      expect(game.hook.bonus).toBe(2)
      expect(game.timeLeft).toBeCloseTo(expected, 1)
    }
  })

  it("names every reward, and draws the frenzy", () => {
    const words = {
      crack: "C",
      snap: "N",
      jackpot: "J",
      gold: (times: number) => `G${times}`,
      perfect: "P",
      frenzy: "F",
      treasure: "T",
      streak: (count: number) => `S${count}`,
    }
    const fx = createFx()
    const events: FishEvent[] = [
      { kind: "eat", x: 9, y: 200, stage: 2, gold: true, treasure: true },
      { kind: "perfect", x: 9, y: 200 },
      { kind: "land", stage: 2, bonus: 1, score: 50, streak: 2 },
      { kind: "frenzy" },
    ]
    feedFishing(fx, events, 200, words)
    expect(fx.popups.map(({ text }) => text)).toEqual(["T", "P", "G2", "S2", "F"])
    const game = Object.assign(rising(1, 2), { frenzyLeft: 1 })
    game.fish[0]!.treasure = true
    expect(textsOf(game)).toEqual([])
  })
})
