import type { Rng } from "../shared/random.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec } from "../shared/view.ts"
import {
  addBody,
  createVessel,
  createWorld,
  radiusOf,
  removeBody,
  beginHand,
} from "../stack/world.ts"
import type { Body, Piece, SupplyRule, Vessel, World, WorldEvent } from "../stack/world.ts"

export const EJECT_SPEED = 420
/** A creature within this distance of the finger can be aimed at. */
const LOCK_REACH = 70
const BEVEL = 44

const SUPPLY: SupplyRule = { weights: [0, 3, 4, 4, 2], start: 1.35, end: 0.45, ramp: 75 }

/** Heights are measured from the floor. Any cut of BLADE_KEY_ID starts a chain of 2 or more. */
export const BLADE_LAYOUT: readonly Piece[] = [
  { stage: 3, x: 132.2, h: 31 },
  { stage: 3, x: 206.8, h: 31 },
  { stage: 4, x: 169.5, h: 91.4 },
  { stage: 4, x: 61.9, h: 40 },
  { stage: 2, x: 261.3, h: 24 },
  { stage: 1, x: 308.1, h: 19 },
  { stage: 5, x: 58.2, h: 130.9 },
]
export const BLADE_KEY_ID = 2

export function bladeVessel(floorY: number): Vessel {
  return createVessel(floorY, [
    { x: 0, y: 0 },
    { x: 0, y: floorY - BEVEL },
    { x: BEVEL, y: floorY },
    { x: WIDTH - BEVEL, y: floorY },
    { x: WIDTH, y: floorY - BEVEL },
    { x: WIDTH, y: 0 },
  ])
}

export function createBlade(rng: Rng, floorY: number, layout = BLADE_LAYOUT): World {
  const flip = rng() < 0.5
  const pieces = layout.map((piece) => ({ ...piece, x: flip ? WIDTH - piece.x : piece.x }))
  return createWorld(bladeVessel(floorY), pieces, SUPPLY, rng)
}

export type Touch = { kind: "lock"; id: number } | { kind: "tiny"; id: number } | null

/** Aim at the nearest creature of stage 2 or more. A stage 1 creature cannot be cut. */
export function lockOn(world: World, point: Vec): Touch {
  const gapOf = (body: Body) => Math.hypot(body.x - point.x, body.y - point.y) - body.r
  const tiny = world.bodies.find((body) => body.stage === 1 && gapOf(body) <= 0)
  if (tiny) return { kind: "tiny", id: tiny.id }
  let target: Body | null = null
  let nearest = LOCK_REACH
  for (const body of world.bodies) {
    if (body.stage < 2 || body.fuse !== null || gapOf(body) >= nearest) continue
    target = body
    nearest = gapOf(body)
  }
  return target && { kind: "lock", id: target.id }
}

export function nudgeTiny(world: World, id: number): WorldEvent[] {
  const body = world.bodies.find((other) => other.id === id)
  if (!body) return []
  body.vy -= 190
  body.shake = 0.25
  return [{ kind: "tiny", x: body.x, y: body.y, r: body.r }]
}

/** The unit normal of the cut. */
export function normalOf(dir: Vec): Vec {
  const length = Math.hypot(dir.x, dir.y) || 1
  return { x: -dir.y / length, y: dir.x / length }
}

export type Shot = { from: Vec; to: Vec; hit: number | null }

/** Both shot lines, with the id of the first creature hit when it can merge. */
export function previewShots(world: World, id: number, dir: Vec): Shot[] {
  const target = world.bodies.find((body) => body.id === id)
  if (!target) return []
  const normal = normalOf(dir)
  const childStage = target.stage - 1
  const r = radiusOf(childStage)
  return [1, -1].map((side) => {
    const x = normal.x * side
    const y = normal.y * side
    let reach = target.r + 84
    let hit: number | null = null
    for (const body of world.bodies) {
      if (body === target) continue
      const along = (body.x - target.x) * x + (body.y - target.y) * y
      const across = Math.abs((body.x - target.x) * y - (body.y - target.y) * x)
      const span = body.r + r
      if (along <= 0 || across >= span) continue
      const contact = Math.max(target.r * 0.5, along - Math.sqrt(span ** 2 - across ** 2))
      if (contact >= reach) continue
      reach = contact
      hit = body.stage === childStage ? body.id : null
    }
    const end = Math.max(target.r + 26, reach + r)
    return {
      from: { x: target.x + x * target.r * 0.7, y: target.y + y * target.r * 0.7 },
      to: { x: target.x + x * end, y: target.y + y * end },
      hit,
    }
  })
}

/** Split a stage k creature into two of stage k-1 that fly along the normal. */
export function slash(world: World, id: number, dir: Vec): WorldEvent[] {
  const target = world.bodies.find((body) => body.id === id)
  if (!target || target.stage < 2 || target.fuse !== null || world.over) return []
  if (world.blades <= 0) {
    target.shake = 0.25
    return [{ kind: "dry", x: target.x, y: target.y, r: target.r }]
  }
  world.blades -= 1
  removeBody(world, id)
  beginHand(world)
  const stage = target.stage - 1
  const normal = normalOf(dir)
  const pairId = world.nextPairId
  world.nextPairId += 1
  for (const side of [1, -1]) {
    const x = normal.x * side
    const y = normal.y * side
    const offset = radiusOf(stage) * 0.8
    const piece = addBody(world, stage, target.x + x * offset, target.y + y * offset)
    piece.vx = target.vx * 0.3 + x * EJECT_SPEED
    piece.vy = target.vy * 0.3 + y * EJECT_SPEED
    piece.splitPairId = pairId
    piece.outerPairIds = [...target.outerPairIds, target.splitPairId]
  }
  return [{ kind: "slash", x: target.x, y: target.y, r: target.r, stage: target.stage, dir }]
}
