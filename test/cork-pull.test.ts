import { describe, expect, it } from "vite-plus/test"
import {
  PLUG_KEY_ID,
  PLUG_LAYOUT,
  canPull,
  createPlug,
  dropMatch,
  keyCorks,
  plugVessel,
  stepPlug,
  tapPlug,
} from "../src/games/cork-pull/rules.ts"
import type { Plug } from "../src/games/cork-pull/rules.ts"
import { drawCorkScene } from "../src/games/cork-pull/scene.ts"
import { createFx } from "../src/games/shared/fx.ts"
import { seededRng } from "../src/games/shared/random.ts"
import { STEP_S, createWorld, nearMisses, stepWorld } from "../src/games/stack/world.ts"
import type { Piece, WorldEvent } from "../src/games/stack/world.ts"
import { fitView } from "../src/games/shared/view.ts"
import { fakeCanvas } from "./canvas.ts"

const FLOOR = 520
const QUIET = { weights: [1], start: 1e6, end: 1e6, ramp: 1 }

const plugOf = (pieces: readonly Piece[]): Plug => ({
  world: createWorld(plugVessel(FLOOR), pieces, QUIET, seededRng(1)),
  pocket: null,
})

function run({ world }: Plug, seconds: number): WorldEvent[] {
  const events: WorldEvent[] = []
  for (let step = 0; step < seconds / STEP_S; step += 1) events.push(...stepWorld(world, null))
  return events
}

/** Play with the rules of the pocket. */
function runPlug(plug: Plug, seconds: number): WorldEvent[] {
  const events: WorldEvent[] = []
  for (let step = 0; step < seconds / STEP_S; step += 1) events.push(...stepPlug(plug, null))
  return events
}

const NOTCH: Piece[] = [
  { stage: 1, x: 180, h: 19.6 },
  { stage: 4, x: 131.6, h: 53.6 },
  { stage: 4, x: 228.4, h: 53.6 },
]

describe("cork pull", () => {
  it.each([1, 2, 3, 4, 5, 6])("lets only small creatures out: stage %d", (stage) => {
    const plug = plugOf([{ stage, x: 180, h: 100 }])
    const [event] = tapPlug(plug, { x: 180, y: FLOOR - 100 })
    expect(event!.kind).toBe(stage <= 2 ? "pull" : "heavy")
    expect(plug.pocket).toBe(stage <= 2 ? stage : null)
    expect(plug.world.bodies).toHaveLength(stage <= 2 ? 0 : 1)
  })

  it("merges the two big creatures when their cork is pulled", () => {
    const plug = plugOf(NOTCH)
    expect(run(plug, 3).some(({ kind }) => kind === "merge")).toBe(false)
    expect(nearMisses(plug.world).map((pair) => pair.map(({ stage }) => stage))).toEqual([[4, 4]])
    const [key] = plug.world.bodies
    tapPlug(plug, key!)
    const events = run(plug, 1)
    expect(events.filter(({ kind }) => kind === "merge")).toMatchObject([{ stage: 5, chain: 1 }])
    expect(plug.world.bodies.map(({ stage }) => stage)).toEqual([5])
  })

  it("drops the creature in the pocket where the player chooses", () => {
    const plug = plugOf(NOTCH)
    tapPlug(plug, plug.world.bodies[0]!)
    const [event] = tapPlug(plug, { x: 300, y: 200 })
    expect(event).toMatchObject({ kind: "drop", stage: 1, x: 300 })
    expect(plug.pocket).toBeNull()
    expect(plug.world.bodies).toHaveLength(3)
    tapPlug(plug, plug.world.bodies.at(-1)!)
    expect(tapPlug(plug, { x: -50, y: 200 })[0]).toMatchObject({ x: 20 })
  })

  it("starts still, and chains 4 from the first tap", () => {
    const idle = plugOf(PLUG_LAYOUT)
    expect(run(idle, 3).some(({ kind }) => kind === "merge")).toBe(false)
    for (const floorY of [500, 520, 640]) {
      for (const seed of [1, 2, 3, 4]) {
        const rng = seededRng(seed)
        const plug = createPlug(rng, floorY)
        for (let step = 0; step < 0.8 / STEP_S; step += 1) stepWorld(plug.world, rng)
        tapPlug(
          plug,
          plug.world.bodies.find(({ id }) => id === PLUG_KEY_ID)!,
        )
        for (let step = 0; step < 1.4 / STEP_S; step += 1) stepWorld(plug.world, rng)
        expect(plug.world.bestChain).toBeGreaterThanOrEqual(4)
      }
    }
  })

  it("supplies stages 1 to 4 faster and faster from 1.5 seconds", () => {
    const rng = seededRng(5)
    const plug = createPlug(rng, FLOOR)
    expect(plug.world.supply.interval).toBeCloseTo(1.5)
    const stages: number[] = []
    for (let step = 0; step < 12.8 / STEP_S; step += 1) {
      for (const event of stepWorld(plug.world, rng)) {
        if (event.kind === "supply") stages.push(event.stage)
      }
    }
    expect(stages.length).toBeGreaterThanOrEqual(8)
    expect(Math.max(...stages)).toBeLessThanOrEqual(4)
    plug.world.time = 200
    plug.world.supply.left = 0
    stepWorld(plug.world, rng)
    expect(plug.world.supply.interval).toBeCloseTo(0.52)
  })
})

const STACK: Piece[] = [
  { stage: 2, x: 180, h: 30 },
  { stage: 2, x: 60, h: 100 },
  { stage: 4, x: 60, h: 164 },
]

const scoreAfter = (late: boolean) => {
  const plug = plugOf(STACK.slice(0, 1))
  plug.pocket = 2
  tapPlug(plug, { x: 180, y: 0 })
  const dropped = plug.world.bodies.at(-1)!
  expect(dropped.directDropLeft).toBe(1.15)
  if (late) dropped.directDropLeft = 0.1
  const [event] = run(plug, 0.9).filter(({ kind }) => kind === "merge")
  expect(event).toMatchObject({ stage: 3, direct: !late, risk: false })
  return plug.world.score
}

describe("cork pull timing", () => {
  it("lets stage 3 out only during a fever", () => {
    const plug = plugOf([{ stage: 3, x: 180, h: 100 }])
    const [body] = plug.world.bodies
    expect([canPull(body!), canPull(body!, plug.world)]).toEqual([false, false])
    expect(tapPlug(plug, body!)[0]!.kind).toBe("heavy")
    plug.world.feverLeft = 1
    expect(canPull(body!, plug.world)).toBe(true)
    expect(canPull({ ...body!, stage: 4 }, plug.world)).toBe(false)
    expect(tapPlug(plug, body!)[0]!.kind).toBe("pull")
    expect(plug.pocket).toBe(3)
    plug.world.feverLeft = 0
    expect(tapPlug(plug, { x: 180, y: 0 })[0]).toMatchObject({ kind: "drop", stage: 3 })
  })

  it("marks the small creature that holds a pair apart", () => {
    const { world } = plugOf([...NOTCH, { stage: 1, x: 40, h: 300 }])
    expect([...keyCorks(world)]).toEqual([0])
    world.bodies = world.bodies.filter(({ id }) => id !== 2)
    expect(keyCorks(world).size).toBe(0)
  })

  it("finds a match only when it is the first creature in the column", () => {
    const { world } = plugOf(STACK)
    expect(dropMatch(world, 2, 180)?.id).toBe(0)
    expect(dropMatch(world, 1, 180)).toBeNull()
    expect(dropMatch(world, 2, 60)).toBeNull()
    expect(dropMatch(world, 2, 320)).toBeNull()
  })

  it("pays 1.5 times when a drop merges at once, but not later", () => {
    expect([scoreAfter(false), scoreAfter(true)]).toEqual([60, 40])
  })

  it("keeps a star through the pocket", () => {
    const plug = plugOf([{ stage: 1, x: 180, h: 100 }])
    plug.world.bodies[0]!.star = true
    tapPlug(plug, plug.world.bodies[0]!)
    expect(plug.pocketStar).toBe(true)
    tapPlug(plug, { x: 100, y: 0 })
    expect([plug.world.bodies[0]!.star, plug.pocketStar]).toEqual([true, false])
  })

  it("draws the aim of a drop, the rings and the pocket", () => {
    const { ctx, texts } = fakeCanvas()
    const plug = plugOf([...NOTCH, { stage: 3, x: 300, h: 200 }])
    plug.world.feverLeft = 1
    const view = fitView({ width: 390, height: 582 }, FLOOR)
    const scene = { view, plug, flight: null, invite: false }
    drawCorkScene(ctx, { ...scene, dropX: null }, createFx(), 1 / 60)
    Object.assign(plug, { pocket: 3, pocketStar: true })
    for (const dropX of [null, 100, 300]) {
      drawCorkScene(ctx, { ...scene, dropX }, createFx(), 1 / 60)
    }
    expect(texts).toEqual([])
  })
})

/** Two stage 3 creatures with a whole stage 2 cork between them, too far apart for a near miss. */
const WIDE: Piece[] = [
  { stage: 2, x: 180, h: 200 },
  { stage: 3, x: 124, h: 200 },
  { stage: 3, x: 236, h: 200 },
]

const always4 = () => 0.999

describe("corks", () => {
  it("finds a cork that keeps a pair a whole creature apart", () => {
    const { world } = plugOf(WIDE)
    expect(nearMisses(world)).toEqual([])
    expect([...keyCorks(world)]).toEqual([0])
  })

  it("ignores pairs that are too far apart, and small creatures beside the gap", () => {
    const [cork, a, b] = WIDE
    expect(keyCorks(plugOf([cork!, { ...a!, x: 100 }, b!]).world).size).toBe(0)
    expect(keyCorks(plugOf([{ ...cork!, h: 260 }, a!, b!]).world).size).toBe(0)
    expect(keyCorks(plugOf([{ ...cork!, stage: 3, h: 210 }, a!, b!]).world).size).toBe(0)
    expect(keyCorks(plugOf([cork!, { ...a!, stage: 4 }, b!]).world).size).toBe(0)
  })

  it("pulls the neighbors into the hole, and a held pair even harder", () => {
    const plug = plugOf([...WIDE, { stage: 5, x: 180, h: 285 }, { stage: 1, x: 20, h: 500 }])
    tapPlug(plug, plug.world.bodies[0]!)
    const [a, b, above, far] = plug.world.bodies
    expect([a!.vx, b!.vx]).toEqual([expect.closeTo(373.4, 0), expect.closeTo(-373.4, 0)])
    expect(above!.vy).toBeCloseTo(268.7, 0)
    expect([far!.vx, far!.vy]).toEqual([0, 0])
    expect(run(plug, 0.4).some(({ kind }) => kind === "merge")).toBe(true)
  })

  it("supplies a small creature whenever fewer than 2 can be pulled", () => {
    const plug = createPlug(seededRng(1), FLOOR, [])
    const { world } = plug
    const supplied: number[] = []
    for (let count = 0; count < 6; count += 1) {
      world.supply.left = 0
      for (const event of stepPlug(plug, always4)) {
        if (event.kind === "supply") supplied.push(event.stage)
      }
      expect(world.supply.stage <= 2 || world.bodies.filter((b) => canPull(b)).length >= 2).toBe(
        true,
      )
    }
    expect(supplied.slice(0, 2).every((stage) => stage <= 2)).toBe(true)
    expect(supplied).toContain(4)
    // The creature that already waits changes too when the small ones are gone.
    world.supply.stage = 4
    world.supply.left = 1
    world.bodies = []
    stepPlug(plug, always4)
    expect(world.supply.stage).toBeLessThanOrEqual(2)
    expect(world.supply.left).toBeLessThan(1)
  })
})

describe("pocket star", () => {
  it("turns the creature in the pocket into a star on a chain of 2, once", () => {
    const plug = plugOf(PLUG_LAYOUT)
    run(plug, 0.8)
    tapPlug(
      plug,
      plug.world.bodies.find(({ id }) => id === PLUG_KEY_ID)!,
    )
    expect(plug.pocketStar).toBe(false)
    const events = runPlug(plug, 1.4)
    expect(plug.world.bestChain).toBeGreaterThanOrEqual(3)
    expect(events.filter(({ kind }) => kind === "charge")).toMatchObject([{ stage: 1 }])
    expect(plug.pocketStar).toBe(true)
    tapPlug(plug, { x: 180, y: 0 })
    expect(plug.world.bodies.at(-1)).toMatchObject({ star: true, stage: 1, vy: 420 })
    expect(plug.pocketStar).toBe(false)
  })

  it("needs a chain that the pull started", () => {
    const single = plugOf(NOTCH)
    tapPlug(single, single.world.bodies[0]!)
    expect(runPlug(single, 1).filter(({ kind }) => kind === "merge")).toHaveLength(1)
    expect(single.pocketStar).toBe(false)

    const pair: Piece[] = [
      { stage: 3, x: 150, h: 200 },
      { stage: 3, x: 211, h: 200 },
    ]
    const charged = (pocket: number | null, handLeft: number) => {
      const plug = plugOf(pair)
      plug.pocket = pocket
      Object.assign(plug.world, { chain: 1, comboLeft: 1, handLeft })
      return runPlug(plug, 0.02).some(({ kind }) => kind === "charge")
    }
    expect([charged(1, 1), charged(null, 1), charged(1, 0)]).toEqual([true, false, false])
  })

  it("pays for the star and the direct drop together", () => {
    const plug = plugOf(STACK.slice(0, 1))
    Object.assign(plug, { pocket: 2, pocketStar: true })
    tapPlug(plug, { x: 180, y: 0 })
    const [event] = run(plug, 0.9).filter(({ kind }) => kind === "merge")
    expect(event).toMatchObject({ stage: 3, star: true, direct: true })
    expect(plug.world.score).toBe(180)
  })
})
