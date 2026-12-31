import { describe, expect, it } from "vite-plus/test"
import {
  BLADE_KEY_ID,
  BLADE_LAYOUT,
  EJECT_SPEED,
  bladeVessel,
  createBlade,
  lockOn,
  nudgeTiny,
  previewShots,
  slash,
} from "../src/games/split-blade/rules.ts"
import { seededRng } from "../src/games/shared/random.ts"
import {
  BLADE_REGEN_S,
  BREATHER_S,
  FEVER_S,
  MAX_BLADES,
  OVERFLOW_LIMIT_S,
  RADII,
  SIBLING_GUARD_S,
  STAR_FROM,
  STAR_PITY,
  STEP_S,
  beginHand,
  comboDuration,
  createWorld,
  stepWorld,
} from "../src/games/stack/world.ts"
import { createFx } from "../src/games/shared/fx.ts"
import { fitView } from "../src/games/shared/view.ts"
import { drawBladeScene } from "../src/games/split-blade/scene.ts"
import { feedWorld } from "../src/games/stack/effects.ts"
import { fakeCanvas } from "./canvas.ts"
import type { Piece, World, WorldEvent } from "../src/games/stack/world.ts"

const FLOOR = 520
const QUIET = { weights: [1], start: 1e6, end: 1e6, ramp: 1 }

const worldOf = (pieces: Piece[]) => createWorld(bladeVessel(FLOOR), pieces, QUIET, seededRng(1))

function run(world: World, seconds: number): WorldEvent[] {
  const events: WorldEvent[] = []
  for (let step = 0; step < seconds / STEP_S; step += 1) events.push(...stepWorld(world, null))
  return events
}

const merges = (events: WorldEvent[]) => events.filter((event) => event.kind === "merge")

/** Throw the two pieces at each other. */
function throwTogether(world: World): void {
  const [a, b] = world.bodies
  const x = (a!.x + b!.x) / 2
  a!.x = x - a!.r - 1
  b!.x = x + b!.r + 1
  a!.y = b!.y
  a!.vx = 200
  b!.vx = -200
  a!.vy = 0
  b!.vy = 0
}

const chainScore = (byHand: boolean) => {
  const world = worldOf([
    { stage: 3, x: 100, h: 31 },
    { stage: 3, x: 161, h: 31 },
    { stage: 4, x: 200, h: 90 },
  ])
  if (byHand) beginHand(world)
  run(world, 0.7)
  expect(world.bestChain).toBe(2)
  return world.score
}

describe("split blade", () => {
  it("frees some area on every merge", () => {
    for (const [index, r] of RADII.slice(1).entries()) {
      const small = RADII[index]!
      expect(r / small).toBeLessThan(Math.SQRT2)
      expect(r ** 2).toBeLessThan(2 * small ** 2)
    }
  })

  it("splits only the target into two smaller pieces along the normal", () => {
    const world = worldOf([
      { stage: 4, x: 180, h: 200 },
      { stage: 5, x: 60, h: 41 },
    ])
    slash(world, 0, { x: 0, y: 1 })
    expect(world.bodies.map(({ stage }) => stage).toSorted((a, b) => a - b)).toEqual([3, 3, 5])
    const [a, b] = world.bodies.filter(({ stage }) => stage === 3)
    expect(a!.vx).toBeCloseTo(-EJECT_SPEED)
    expect(b!.vx).toBeCloseTo(EJECT_SPEED)
    expect([a!.vy, b!.vy]).toEqual([0, 0])
    expect(a!.x).toBeLessThan(b!.x)
    expect(a!.splitPairId).not.toBeNull()
    expect(a!.splitPairId).toBe(b!.splitPairId)
  })

  it("aims at the nearest creature of stage 2 or more in a crowd", () => {
    const world = worldOf([
      { stage: 3, x: 100, h: 25 },
      { stage: 4, x: 158, h: 32 },
      { stage: 1, x: 250, h: 15 },
    ])
    expect(lockOn(world, { x: 150, y: FLOOR - 32 })).toEqual({ kind: "lock", id: 1 })
    expect(lockOn(world, { x: 252, y: FLOOR - 15 })).toEqual({ kind: "tiny", id: 2 })
    expect(slash(world, 2, { x: 1, y: 0 })).toEqual([])
    nudgeTiny(world, 2)
    expect(world.bodies).toHaveLength(3)
    expect(world.bodies[2]!.vy).toBeLessThan(0)
  })

  it("marks a shot only when the first creature in line can merge", () => {
    const world = worldOf([
      { stage: 4, x: 180, h: 32 },
      { stage: 3, x: 90, h: 25 },
      { stage: 5, x: 270, h: 41 },
    ])
    expect(previewShots(world, 0, { x: 0, y: 1 }).map(({ hit }) => hit)).toEqual([1, null])
  })

  it("keeps siblings apart for 0.4 seconds", () => {
    const world = worldOf([{ stage: 4, x: 180, h: 32 }])
    slash(world, 0, { x: 0, y: 1 })
    throwTogether(world)
    expect(merges(run(world, SIBLING_GUARD_S - 0.02))).toHaveLength(0)
    expect(world.bodies).toHaveLength(2)
  })

  it("gives nothing when siblings merge back", () => {
    const world = worldOf([
      { stage: 4, x: 180, h: 32 },
      { stage: 2, x: 262, h: 19 },
    ])
    slash(world, 0, { x: 0, y: 1 })
    run(world, SIBLING_GUARD_S + 0.02)
    throwTogether({ ...world, bodies: world.bodies.filter(({ stage }) => stage === 3) })
    const bystander = world.bodies.find(({ stage }) => stage === 2)!
    bystander.x = 262
    bystander.vx = 0
    const [event] = merges(run(world, 0.03))
    expect(event).toMatchObject({ stage: 4, silent: true })
    expect(bystander.vx).toBe(0)
    expect([world.score, world.chain, world.comboLeft]).toEqual([0, 0, 0])
  })

  it("gives a score and a shock when other creatures merge", () => {
    const world = worldOf([
      { stage: 3, x: 150, h: 25 },
      { stage: 3, x: 199, h: 25 },
      { stage: 2, x: 262, h: 19 },
    ])
    const [event] = merges(run(world, 0.03))
    expect(event).toMatchObject({ stage: 4, silent: false, chain: 1 })
    expect(world.score).toBeGreaterThan(0)
    expect(world.bodies.find(({ stage }) => stage === 2)!.vx).toBeGreaterThan(20)
  })

  it("gives no score for undoing nested cuts", () => {
    const world = worldOf([{ stage: 4, x: 180, h: 32 }])
    slash(world, 0, { x: 0, y: 1 })
    const [first, uncle] = world.bodies
    const outer = uncle!.splitPairId
    slash(world, first!.id, { x: 0, y: 1 })
    const small = world.bodies.filter(({ stage }) => stage === 2)
    for (const body of world.bodies) body.age = 1
    uncle!.x = 330
    throwTogether({ ...world, bodies: small })
    run(world, 0.03)
    const restored = world.bodies.find((body) => body !== uncle)!
    expect([restored.stage, restored.splitPairId]).toEqual([3, outer])
    restored.age = 1
    throwTogether(world)
    run(world, 0.03)
    expect(world.bodies.map(({ stage }) => stage)).toEqual([4])
    expect([world.score, world.bodies[0]!.splitPairId]).toEqual([0, null])
  })

  it("bursts stage 7 and pushes the others away", () => {
    const world = worldOf([
      { stage: 6, x: 110, h: 52 },
      { stage: 6, x: 213, h: 52 },
      { stage: 2, x: 300, h: 170 },
    ])
    const early = run(world, 0.2)
    expect(merges(early)).toHaveLength(1)
    const giant = world.bodies.find(({ stage }) => stage === 7)!
    expect(giant.r).toBeGreaterThan(RADII[6])
    const before = world.score
    const late = run(world, 0.14)
    expect(late.some(({ kind }) => kind === "burst")).toBe(true)
    expect(world.bodies.map(({ stage }) => stage)).toEqual([2])
    expect(world.bodies[0]!.vx).toBeGreaterThan(100)
    expect(world.score - before).toBeGreaterThanOrEqual(2000)
  })

  it("starts with a pile that holds by itself", () => {
    const world = worldOf([...BLADE_LAYOUT])
    expect(merges(run(world, 3))).toHaveLength(0)
    expect(world.bodies).toHaveLength(7)
  })

  it.each([500, 520, 640])("chains 2 or more from any first cut on floor %d", (floorY) => {
    let tried = 0
    for (const seed of [1, 2, 3, 4]) {
      for (const wait of [0.1, 0.9, 1.9]) {
        for (let turn = 0; turn < 12; turn += 1) {
          const rng = seededRng(seed)
          const world = createBlade(rng, floorY)
          for (let step = 0; step < wait / STEP_S; step += 1) stepWorld(world, rng)
          if (!world.bodies.some(({ id }) => id === BLADE_KEY_ID)) continue
          tried += 1
          const angle = (turn / 12) * Math.PI
          world.chain = 0
          world.bestChain = 0
          slash(world, BLADE_KEY_ID, { x: Math.cos(angle), y: Math.sin(angle) })
          for (let step = 0; step < 1.6 / STEP_S; step += 1) stepWorld(world, rng)
          expect(world.bestChain, `${seed} ${wait} ${turn}`).toBeGreaterThanOrEqual(2)
        }
      }
    }
    expect(tried).toBe(144)
  })

  it("multiplies only the chains that a move starts", () => {
    expect(chainScore(false)).toBe(80 + 160)
    expect(chainScore(true)).toBe(80 + 160 * 2)
  })

  it("shrinks the supply interval from 1.35 to 0.45 seconds", () => {
    const rng = seededRng(3)
    const world = createBlade(rng, FLOOR)
    expect(world.supply.interval).toBeCloseTo(1.35)
    world.time = 500
    world.supply.left = 0
    stepWorld(world, rng)
    expect(world.supply.interval).toBeCloseTo(0.45)
    expect(world.bodies.at(-1)!.stage).toBeGreaterThanOrEqual(2)
  })

  it("reloads a blade at once on a merge, but not for siblings", () => {
    const world = worldOf([
      { stage: 5, x: 70, h: 180 },
      { stage: 5, x: 180, h: 180 },
      { stage: 5, x: 290, h: 180 },
      { stage: 4, x: 320, h: 40 },
    ])
    expect(world.blades).toBe(MAX_BLADES)
    slash(world, 0, { x: 1, y: 0 })
    slash(world, 1, { x: 1, y: 0 })
    slash(world, 2, { x: 1, y: 0 })
    expect(world.blades).toBe(0)
    expect(slash(world, 3, { x: 1, y: 0 })).toMatchObject([{ kind: "dry" }])

    const pair = world.bodies.filter((b) => b.splitPairId === 1)
    for (const b of pair) b.age = 1
    throwTogether({ ...world, bodies: pair })
    run(world, 0.03)
    expect(world.blades).toBe(0)

    const a = world.bodies.find((b) => b.splitPairId === 2)!
    const other = world.bodies.find((b) => b.id === 3)!
    a.age = 1
    other.age = 1
    throwTogether({ ...world, bodies: [a, other] })
    run(world, 0.03)
    expect(world.blades).toBe(1)
    world.bodies = []
    run(world, BLADE_REGEN_S + 0.05)
    expect(world.blades).toBe(2)
  })

  it("ends after 2.5 seconds over the line, unless the pile sinks in time", () => {
    const pile = worldOf([{ stage: 3, x: 180, h: 25 }])
    const [body] = pile.bodies
    const hold = (seconds: number, y: number) => {
      for (let step = 0; step < seconds / STEP_S; step += 1) {
        body!.y = y
        body!.vy = 0
        stepWorld(pile, null)
      }
    }
    hold(2, pile.vessel.lineY)
    expect(pile.danger).toBeGreaterThan(1.9)
    hold(1, FLOOR - 25)
    expect([pile.danger, pile.over]).toEqual([0, false])
    hold(OVERFLOW_LIMIT_S + 0.02, pile.vessel.lineY)
    expect(pile.over).toBe(true)
  })
})

/** Two stage 3 creatures that touch, at a height over the floor. */
const pairAt = (h: number): Piece[] => [
  { stage: 3, x: 150, h },
  { stage: 3, x: 211, h },
]
const LOW = 31
const HIGH = FLOOR - 200

const starsWith = (roll: number) => {
  const world = worldOf([])
  const stars: number[] = []
  for (let count = 1; count <= 60; count += 1) {
    world.supply.left = 0
    world.bodies = []
    stepWorld(world, () => roll)
    if (world.bodies[0]!.star) stars.push(count)
  }
  return stars
}

describe("chains, risk and stars", () => {
  it("gives less time for every step of a chain", () => {
    expect([1, 2, 6].map(comboDuration)).toEqual([2.4, expect.closeTo(2.28), expect.closeTo(1.8)])
    expect(comboDuration(40)).toBe(1.15)
    const world = worldOf(pairAt(LOW))
    run(world, 0.03)
    expect([world.chain, world.comboMax]).toEqual([1, 2.4])
    expect(world.comboLeft).toBeGreaterThan(2.3)
  })

  it("carries a living chain into the next move, and drops it when the time is up", () => {
    const world = worldOf([...pairAt(LOW), { stage: 5, x: 60, h: 300 }])
    run(world, 0.03)
    beginHand(world)
    expect(world.chain).toBe(1)
    const at = world.bodies.at(-1)!
    world.bodies.push({ ...at, id: 90, x: at.x + at.r * 2, age: 1 })
    at.age = 1
    run(world, 0.03)
    expect(world.chain).toBe(2)
    world.bodies = []
    run(world, 2.4)
    expect([world.chain, world.comboLeft]).toEqual([0, 0])
    beginHand(world)
    expect(world.chain).toBe(0)
  })

  it("caps the chain multiplier at 10 while still counting higher chains", () => {
    const world = worldOf(pairAt(LOW))
    Object.assign(world, { chain: 11, comboLeft: 1, feverCooldown: 10 })
    beginHand(world)
    run(world, 0.02)
    expect([world.chain, world.score]).toEqual([12, 800])
  })

  it("pays 1.5 times for a merge near the overflow line", () => {
    const [low, high] = [LOW, HIGH].map((h) => {
      const world = worldOf(pairAt(h))
      const [event] = merges(run(world, 0.02))
      return [world.score, event]
    })
    expect(low).toMatchObject([80, { risk: false }])
    expect(high).toMatchObject([120, { risk: true }])
  })

  it("pays 3 times for a star, and gives one more blade", () => {
    const world = worldOf(pairAt(LOW))
    world.bodies[0]!.star = true
    world.blades = 0
    const [event] = merges(run(world, 0.02))
    expect(event).toMatchObject({ star: true, silent: false })
    expect([world.score, world.blades, world.bodies[0]!.star]).toEqual([240, 2, false])
  })

  it("leaves the star with one half of a cut, and with siblings that merge back", () => {
    const world = worldOf([{ stage: 4, x: 180, h: 32 }])
    world.bodies[0]!.star = true
    slash(world, 0, { x: 0, y: 1 })
    expect(world.bodies.map(({ star }) => star)).toEqual([true, false])
    for (const body of world.bodies) body.age = 1
    throwTogether(world)
    const [event] = merges(run(world, 0.03))
    expect(event).toMatchObject({ silent: true, star: false })
    expect([world.bodies[0]!.star, world.score]).toEqual([true, 0])
  })

  it("supplies stars only after the first ones, and never too late", () => {
    expect(starsWith(0)[0]).toBe(STAR_FROM + 1)
    const unlucky = starsWith(0.99)
    expect(unlucky[0]).toBe(STAR_FROM + STAR_PITY + 1)
    expect(unlucky[1]! - unlucky[0]!).toBe(STAR_PITY + 1)
  })
})

const fifth = (byHand: boolean, cooldown: number) => {
  const world = worldOf(pairAt(LOW))
  Object.assign(world, { chain: 4, comboLeft: 1, feverCooldown: cooldown })
  if (byHand) beginHand(world)
  const events = run(world, 0.02)
  expect(world.chain).toBe(5)
  return events.some(({ kind }) => kind === "fever")
}

describe("fever", () => {
  it("starts on a burst, doubles the scores, and lets the supply breathe after it", () => {
    const world = worldOf([
      { stage: 6, x: 110, h: 65 },
      { stage: 6, x: 238, h: 65 },
    ])
    const kinds = run(world, 0.5).map(({ kind }) => kind)
    expect(kinds).toEqual(["merge", "burst", "fever"])
    expect(world.feverLeft).toBeGreaterThan(FEVER_S - 0.3)
    const { score } = world
    world.comboLeft = 0
    world.bodies = worldOf(pairAt(LOW)).bodies
    run(world, 0.02)
    expect(world.score - score).toBe(160)

    world.bodies = []
    world.feverLeft = STEP_S / 2
    run(world, STEP_S)
    expect([world.feverLeft, world.breatherLeft]).toEqual([0, BREATHER_S])
    const { interval } = world.supply
    world.supply.left = 1
    for (let step = 0; step < 240; step += 1) stepWorld(world, seededRng(1))
    expect(world.supply.left).toBeCloseTo(0.45, 1)
    expect(world.supply.interval).toBe(interval)
    run(world, BREATHER_S)
    expect(world.breatherLeft).toBe(0)
  })

  it("starts at a chain of 5 by hand, and not again during the cooldown", () => {
    expect([fifth(true, 0), fifth(false, 0), fifth(true, 5)]).toEqual([true, false, false])
  })

  it("cuts without using blades", () => {
    const world = worldOf([
      { stage: 5, x: 90, h: 200 },
      { stage: 5, x: 260, h: 200 },
    ])
    world.feverLeft = 1
    slash(world, 0, { x: 1, y: 0 })
    expect(world.blades).toBe(MAX_BLADES)
    world.blades = 0
    expect(slash(world, 1, { x: 1, y: 0 })[0]!.kind).toBe("slash")
    expect(world.blades).toBe(0)
  })
})

describe("perfect timing", () => {
  const LOCKED: Piece[] = [
    { stage: 4, x: 180, h: 100 },
    { stage: 3, x: 90, h: 100 },
    { stage: 3, x: 270, h: 100 },
  ]
  const DOWN = { x: 0, y: 1 }

  it("pays 150 and returns the blade when both halves have a match", () => {
    const world = worldOf(LOCKED)
    const events = slash(world, 0, DOWN)
    expect(events.map(({ kind }) => kind)).toEqual(["slash", "perfect"])
    expect(events[1]).toMatchObject({ label: "double" })
    expect([world.score, world.blades]).toEqual([150, MAX_BLADES])
    const half = worldOf(LOCKED.slice(0, 2))
    expect(slash(half, 0, DOWN)).toHaveLength(1)
    expect([half.score, half.blades]).toEqual([0, MAX_BLADES - 1])
  })

  it.each([
    [0.1, true, 0],
    [0.12, true, 100],
    [0.36, true, 100],
    [0.38, true, 0],
    [0.2, false, 0],
  ])("pays for a cut at the age %d, merged %s: %d", (age, freshMerge, score) => {
    const world = worldOf([{ stage: 4, x: 180, h: 100 }])
    Object.assign(world.bodies[0]!, { age, freshMerge })
    const events = slash(world, 0, DOWN)
    expect(world.score).toBe(score)
    expect(world.blades).toBe(score > 0 ? MAX_BLADES : MAX_BLADES - 1)
    expect(events.at(-1)).toMatchObject(score > 0 ? { label: "just" } : { kind: "slash" })
  })

  it("shines only after a merge that scores", () => {
    const world = worldOf(pairAt(LOW))
    run(world, 0.02)
    expect(world.bodies[0]!.freshMerge).toBe(true)
    slash(world, world.bodies[0]!.id, DOWN)
    for (const body of world.bodies) body.age = 1
    throwTogether(world)
    run(world, 0.03)
    expect(world.bodies.map(({ stage, freshMerge }) => [stage, freshMerge])).toEqual([[4, false]])
  })
})

describe("stack effects", () => {
  const WORDS = {
    burst: "B",
    chain: (count: number) => `${count}C`,
    fever: "F",
    risk: "R",
    star: "S",
    direct: "D",
  }

  it("names the bonuses, and draws every state", () => {
    const world = worldOf([...BLADE_LAYOUT, { stage: 2, x: 180, h: FLOOR - 60 }])
    Object.assign(world, { feverLeft: 1, comboLeft: 1, comboMax: 2, chain: 6, danger: 1 })
    world.supply.star = true
    Object.assign(world.bodies[0]!, { star: true, freshMerge: true, age: 0.2 })
    const { ctx, texts } = fakeCanvas()
    const fx = createFx()
    const scene = {
      view: fitView({ width: 390, height: 582 }, FLOOR),
      world,
      aim: { id: 2, from: { x: 0, y: 0 }, to: { x: 0, y: 60 } },
      invite: false,
      minDragPx: 12,
    }
    drawBladeScene(ctx, scene, fx, 1 / 60)
    expect(texts).toEqual([])
    const flags = { silent: false, risk: true, star: false, direct: false }
    const merge = { kind: "merge", x: 9, y: 90, r: 9, stage: 3, chain: 1 } as const
    feedWorld(fx, [{ ...merge, ...flags }], WORDS)
    feedWorld(fx, [{ ...merge, ...flags, star: true }], WORDS)
    feedWorld(fx, [{ ...merge, ...flags, direct: true }], WORDS)
    feedWorld(fx, [{ kind: "fever", x: 9, y: 90, r: 9 }], WORDS)
    expect(fx.popups.map(({ text }) => text)).toEqual(["R", "S", "D", "F"])
  })
})
