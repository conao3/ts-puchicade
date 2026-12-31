import { describe, expect, it } from "vite-plus/test"
import {
  CURRENT_BAND,
  ESCAPE_DEPTH,
  FRENZY_S,
  HOLE_X,
  ICE_BOTTOM,
  LAND_S,
  MAGNET_REACH,
  RISE_SPEED,
  RUSH_S,
  SNAP_S,
  STREAK_S,
  TAP_DEPTH,
  TREASURE_PITY,
  TREASURE_S,
  createFishing,
  depthY,
  fitOf,
  girthOf,
  holeWidth,
  inCurrent,
  isThreat,
  lengthOf,
  potOf,
  startStage,
  stepFishing,
  streakRate,
  touches,
} from "../src/games/ice-fishing/rules.ts"
import type { Fish, FishEvent, Fishing } from "../src/games/ice-fishing/rules.ts"
import { feedFishing } from "../src/games/ice-fishing/effects.ts"
import { drawSeaScene } from "../src/games/ice-fishing/scene.ts"
import { createFx, drawFx } from "../src/games/shared/fx.ts"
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

const wait = (game: Fishing, seconds: number) => {
  for (let step = 0; step < seconds / DT; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
}

/** Compare the hit area with a fish at a part of the drawn distance. */
const hitsAt = (hook: number, fish: number, hole: number, ratio: number) => {
  const game = rising(hook, hole)
  const reach = (girthOf(hook) + lengthOf(fish)) / 2
  return touches(
    game,
    Object.assign(put(game, fish), { x: HOLE_X + reach * ratio, y: game.hook.y }),
  )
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
    expect(grown).toBeLessThan(RISE_SPEED * DT * 1.2)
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
    expect(y - game.hook.y).toBeLessThan(RISE_SPEED * 24 * DT * 0.5)
    for (let step = 0; step < 8; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(game.hook.slow).toBe(0)
  })

  it("scoops points from a smaller fish once in a cast, without slowing down", () => {
    const game = rising(3, 3)
    const fish = put(game, 2, 8)
    const { x, y } = fish
    expect(stepFishing(game, IDLE, DT, seededRng(1))).toMatchObject([{ kind: "nudge", points: 10 }])
    expect(fish.push).toBeGreaterThan(0)
    expect([game.hook.stage, game.hook.slow, game.score]).toEqual([3, 0, 10])
    Object.assign(fish, { x, y, push: 0 })
    expect(stepFishing(game, IDLE, DT, seededRng(1))).toMatchObject([{ kind: "nudge", points: 0 }])
    expect(game.score).toBe(10)
  })

  it("catches a match from farther away than a threat hits", () => {
    expect([hitsAt(2, 2, 2, 0.85), hitsAt(2, 2, 2, 0.87)]).toEqual([true, false])
    expect([hitsAt(2, 1, 2, 0.85), hitsAt(2, 1, 2, 0.87)]).toEqual([true, false])
    expect([hitsAt(2, 4, 2, 0.75), hitsAt(2, 4, 2, 0.77)]).toEqual([true, false])
    // One more match would snap the line, so it counts as a threat.
    expect([hitsAt(3, 3, 2, 0.75), hitsAt(3, 3, 2, 0.77)]).toEqual([true, false])
  })

  it("starts with a bigger bait at a wider hole", () => {
    expect([2, 3, 4, 5, 6].map(startStage)).toEqual([1, 1, 1, 2, 3])
    expect([1, 2, 3, 4, 5, 6].map((stage) => fitOf(stage, 3))).toEqual([
      "fits",
      "fits",
      "fits",
      "smash",
      "snap",
      "snap",
    ])
  })

  it.each([
    [1, 2],
    [2, 2],
    [4, 5],
  ])("lands stage %d cleanly through hole %d and casts again soon", (stage, hole) => {
    const game = rising(stage, hole)
    expect(until(game, "land")).toMatchObject({ stage, bonus: 0 })
    expect(game.score).toBeGreaterThan(0)
    expect([game.hole, game.cracks, game.hook.x]).toEqual([hole, 0, HOLE_X])
    wait(game, LAND_S + 0.01)
    expect(game.hook).toMatchObject({ phase: "ready", stage: startStage(hole), bonus: 0 })
  })

  it.each([
    [3, 2, 120],
    [4, 3, 300],
    [5, 4, 800],
    [6, 5, 3000],
  ])("smashes with stage %d through hole %d and lands at once", (stage, hole, score) => {
    const game = rising(stage, hole)
    const count = game.fish.length
    expect(potOf(game)).toBe(score)
    let events: FishEvent[] = []
    while (game.hook.phase === "rise") events = stepFishing(game, IDLE, DT, seededRng(1))
    expect(events.slice(0, 2)).toEqual([
      { kind: "crack", stage, hole: hole + 1 },
      { kind: "land", stage, bonus: 1, score, streak: 1 },
    ])
    expect(game.fish).toHaveLength(count)
    expect([game.hole, game.cracks, game.score, game.caught]).toEqual([hole + 1, 1, score, 1])
    wait(game, LAND_S + 0.01)
    expect(game.hook).toMatchObject({ phase: "ready", stage: startStage(hole + 1), bonus: 0 })
  })

  it.each([
    [4, 2, 4],
    [6, 4, 5],
  ])("snaps with stage %d at hole %d, and a golden giant escapes", (stage, hole, escaped) => {
    const game = Object.assign(rising(stage, hole), { streak: 3, streakLeft: STREAK_S })
    const known = new Set(game.fish)
    let events: FishEvent[] = []
    while (game.hook.phase === "rise") events = stepFishing(game, IDLE, DT, seededRng(1))
    expect(events).toMatchObject([
      { kind: "crack", stage, hole: hole + 1 },
      { kind: "snap", stage },
    ])
    expect([game.hole, game.cracks, game.score, game.caught]).toEqual([hole + 1, 1, 0, 0])
    expect([game.streak, game.streakLeft, game.hook.phase]).toEqual([0, 0, "snap"])
    const giant = game.fish.find((fish) => fish.gold && !known.has(fish))!
    expect(giant).toMatchObject({ stage: escaped, y: depthY(game, ESCAPE_DEPTH) })
    // It swims away from the middle.
    expect((giant.x - HOLE_X) * giant.vx).toBeGreaterThan(0)
    wait(game, SNAP_S + 0.01)
    expect(game.hook).toMatchObject({ phase: "ready", stage: startStage(hole + 1) })
  })

  it("starts again from hole 3 after the biggest fish fits through the widest hole", () => {
    const game = rising(6, 6)
    expect(until(game, "land")).toMatchObject({ stage: 6, score: 1500 })
    expect(game.hole).toBe(3)
    wait(game, LAND_S + 0.01)
    expect(game.hook.stage).toBe(1)
  })

  it("brings a sardine to the depth of a good cast soon, and keeps every fish in its depths", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const game = createFishing(seededRng(seed), 640)
      const line = depthY(game, (CURRENT_BAND[0] + CURRENT_BAND[1]) / 2)
      const near = () => game.fish.some(({ stage, y }) => stage === 1 && y < line)
      for (let step = 0; step < 14 / DT && !near(); step += 1) {
        stepFishing(game, IDLE, DT, seededRng(step))
      }
      expect(near(), `seed ${seed}`).toBe(true)
      for (const { y } of game.fish) {
        expect(y).toBeGreaterThan(depthY(game, 0.11))
        expect(y).toBeLessThan(depthY(game, 0.95))
      }
    }
  })

  it("leaves the line free until the last stretch, and never jumps", () => {
    const game = rising(1, 2)
    game.hook.x = 20
    game.hook.targetX = 20
    while (game.hook.phase === "rise") {
      const { x } = game.hook
      const top = game.hook.y - lengthOf(1) / 2 - ICE_BOTTOM
      if (top > 40) expect(x).toBeCloseTo(20)
      stepFishing(game, IDLE, DT, seededRng(1))
      expect(Math.abs(game.hook.x - x)).toBeLessThan(6)
    }
    expect(game.hook.x).toBe(HOLE_X)
  })

  it("does not jump into the hole when it grows at the side right below the ice", () => {
    const game = rising(4, 5, 0.3)
    Object.assign(game.hook, { x: 40, targetX: 40 })
    Object.assign(put(game, 4), { x: 60 })
    expect(stepFishing(game, IDLE, DT, seededRng(1))).toMatchObject([{ kind: "eat", stage: 5 }])
    expect([game.hook.phase, game.hook.x]).toEqual(["rise", 40])
    expect(until(game, "land")).toMatchObject({ stage: 5 })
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
    Object.assign(game.hook, { stage: 3, bonus: 0 })
    expect(textsOf(game)).toEqual(["120"])
    Object.assign(game.hook, { stage: 4, bonus: 9 })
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

  it("counts a smash in the streak, and loses the streak when the time is up", () => {
    expect(landAfter(1, STREAK_S, 5)).toMatchObject([{ score: 1000, bonus: 1, streak: 2 }, 2])
    const late = Object.assign(rising(1, 2), { streak: 3, streakLeft: DT })
    stepFishing(late, IDLE, DT, seededRng(1))
    expect([late.streak, late.streakLeft]).toEqual([0, 0])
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
    expect(game.hook).toMatchObject({ phase: "rise", bonus: 1, magnet: true })
    const { y } = game.hook
    for (let step = 0; step < 12; step += 1) stepFishing(game, IDLE, DT, seededRng(1))
    expect(y - game.hook.y).toBeCloseTo(RISE_SPEED * 12 * DT)
  })

  it("draws matching fish to the hook after a perfect cast, but not one too many", () => {
    const pull = (stage: number, dx: number, magnet = true, fish = stage) => {
      const game = rising(stage, 2)
      game.hook.magnet = magnet
      const target = Object.assign(put(game, fish, dx), { y: game.hook.y })
      stepFishing(game, IDLE, DT, seededRng(1))
      return game.hook.x + dx - target.x
    }
    expect(pull(1, 60)).toBeCloseTo(90 * DT, 2)
    expect(pull(1, -60)).toBeCloseTo(-90 * DT, 2)
    expect(pull(1, 60, false)).toBe(0)
    expect(pull(1, MAGNET_REACH + 2)).toBe(0)
    expect(pull(1, 70, true, 2)).toBe(0)
    expect(pull(3, 90)).toBe(0)
  })

  it.each([0.4, 0.8])("leaves a release at the depth %d as it is", (depth) => {
    const { game, events } = castTo(depth)
    expect(events).toEqual([])
    expect(game.hook).toMatchObject({ phase: "rise", bonus: 0, magnet: false })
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
    expect(events).toMatchObject([{ kind: "nudge", points: 0 }])
    expect(game.score).toBe(0)
    expect(fish.push).toBeGreaterThan(0)
    expect(game.hook.slow).toBe(0)
  })

  it("brings more golden fish during a frenzy", () => {
    expect([golden(0), golden(1)]).toEqual([0, 13])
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

  it("names every reward, and keeps the words of a smash apart", () => {
    const words = {
      crack: "C",
      bonk: "B",
      snap: "N",
      jackpot: "J",
      gold: (times: number) => `G${times}`,
      perfect: "P",
      frenzy: "F",
      treasure: "T",
      streak: (count: number) => `S${count}`,
    }
    const feed = (events: FishEvent[]) => {
      const fx = createFx()
      feedFishing(fx, events, 200, words)
      const { ctx } = fakeCanvas()
      drawFx(ctx, fx)
      return fx
    }
    const crack: FishEvent = { kind: "crack", stage: 6, hole: 6 }
    const smash = feed([
      crack,
      { kind: "land", stage: 6, bonus: 1, score: 3000, streak: 2 },
      { kind: "frenzy" },
    ])
    expect(smash.popups.map(({ text }) => text)).toEqual(["C", "J", "S2", "F"])
    expect(new Set(smash.popups.map(({ life }) => life)).size).toBe(1)
    const torn = feed([crack, { kind: "snap", x: HOLE_X, y: 180, stage: 6 }])
    expect(torn.popups.map(({ text }) => text)).toEqual(["C", "N"])
    expect(new Set(torn.popups.map(({ life }) => life)).size).toBe(1)
    const rest = feed([
      { kind: "eat", x: 9, y: 200, stage: 2, gold: true, treasure: true },
      { kind: "perfect", x: 9, y: 300 },
      { kind: "land", stage: 2, bonus: 1, score: 50, streak: 1 },
      { kind: "nudge", x: 9, y: 400, points: 5 },
      { kind: "nudge", x: 9, y: 400, points: 0 },
      { kind: "bonk", x: 9, y: 450 },
      { kind: "splash", x: HOLE_X },
      { kind: "over" },
    ])
    expect(rest.popups.map(({ text }) => text)).toEqual(["T", "P", "G2", "+5", "B"])
    const kinds = new Set([smash, torn, rest].flatMap(({ sparks }) => sparks.map((s) => s.kind)))
    for (const kind of ["bubble", "star", "streak", "shard", "confetti", "orb"]) {
      expect(kinds).toContain(kind)
    }
  })

  it.each([
    [2, false],
    [3, true],
    [4, true],
  ])("draws stage %d at hole 2 with every light", (stage, magnet) => {
    const game = Object.assign(rising(stage, 2), { frenzyLeft: 1 })
    game.hook.magnet = magnet
    game.fish[0]!.treasure = true
    game.fish[1]!.gold = true
    expect(textsOf(game)).toHaveLength(stage === 2 ? 0 : 1)
    Object.assign(put(game, 5, 60), { vx: -30 })
    game.frenzyLeft = 0
    expect(textsOf(game)).toHaveLength(stage === 2 ? 0 : 1)
  })
})
