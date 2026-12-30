import { describe, expect, it } from "vite-plus/test"
import {
  PLUG_KEY_ID,
  PLUG_LAYOUT,
  createPlug,
  plugVessel,
  tapPlug,
} from "../src/games/cork-pull/rules.ts"
import type { Plug } from "../src/games/cork-pull/rules.ts"
import { seededRng } from "../src/games/shared/random.ts"
import { STEP_S, createWorld, nearMisses, stepWorld } from "../src/games/stack/world.ts"
import type { Piece, WorldEvent } from "../src/games/stack/world.ts"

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
