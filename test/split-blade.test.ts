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
  MAX_BLADES,
  OVERFLOW_LIMIT_S,
  RADII,
  SIBLING_GUARD_S,
  STEP_S,
  beginHand,
  createWorld,
  stepWorld,
} from "../src/games/stack/world.ts"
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
