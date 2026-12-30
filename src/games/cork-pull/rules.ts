import type { Rng } from "../shared/random.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec } from "../shared/view.ts"
import {
  SPAWN_Y,
  addBody,
  clampX,
  createVessel,
  createWorld,
  removeBody,
  beginHand,
  nearMisses,
  radiusOf,
} from "../stack/world.ts"
import type { Body, Piece, SupplyRule, Vessel, World, WorldEvent } from "../stack/world.ts"

export const PULL_MAX_STAGE = 2
/** A fever lets one more size out. */
const FEVER_PULL_STAGE = 3
/** A creature this close to the middle of an almost touching pair holds it apart. */
const KEY_REACH = 26
/** A dropped creature that merges this soon counts as a direct drop. */
const DIRECT_S = 0.9
const BOWL_RISE = 46
const TAP_SLACK = 13
const PULL_REACH = 145
const PULL_SPEED = 175

/** The pocket that holds the pulled creature. */
export const POCKET = { x: WIDTH / 2, y: 42, r: 27 } as const

const SUPPLY: SupplyRule = { weights: [2, 3, 4, 4], start: 1.5, end: 0.52, ramp: 72, aside: 34 }

/** A stage 1 cork holds two stage 4 creatures apart. Pulling it starts a chain of 4. */
export const PLUG_LAYOUT: readonly Piece[] = [
  { stage: 1, x: 174.6, h: 21 },
  { stage: 4, x: 126.5, h: 55 },
  { stage: 4, x: 224.3, h: 52.6 },
  { stage: 5, x: 309, h: 85.6 },
  { stage: 2, x: 85.8, h: 104.3 },
  { stage: 2, x: 62.5, h: 54.8 },
  { stage: 3, x: 31, h: 99.8 },
]
export const PLUG_KEY_ID = 0

export type Plug = {
  world: World
  pocket: number | null
  /** The creature in the pocket is a star. */
  pocketStar?: boolean
}

export function plugVessel(floorY: number): Vessel {
  return createVessel(floorY, [
    { x: 0, y: 0 },
    { x: 0, y: floorY - BOWL_RISE },
    { x: WIDTH / 2, y: floorY },
    { x: WIDTH, y: floorY - BOWL_RISE },
    { x: WIDTH, y: 0 },
  ])
}

export function createPlug(rng: Rng, floorY: number, layout = PLUG_LAYOUT): Plug {
  const flip = rng() < 0.5
  const pieces = layout.map((piece) => ({ ...piece, x: flip ? WIDTH - piece.x : piece.x }))
  return { world: createWorld(plugVessel(floorY), pieces, SUPPLY, rng), pocket: null }
}

export const canPull = (body: Body, world?: World): boolean =>
  body.stage <= (world && world.feverLeft > 0 ? FEVER_PULL_STAGE : PULL_MAX_STAGE)

/** The creatures to pull first: they hold two of the same size apart. */
export function keyCorks(world: World): Set<number> {
  const keys = new Set<number>()
  for (const [a, b] of nearMisses(world)) {
    const x = (a.x + b.x) / 2
    const y = (a.y + b.y) / 2
    for (const body of world.bodies) {
      if (body === a || body === b || !canPull(body, world)) continue
      if (Math.hypot(body.x - x, body.y - y) <= body.r + KEY_REACH) keys.add(body.id)
    }
  }
  return keys
}

/** The creature that a drop at x lands on, when the two can merge. */
export function dropMatch(world: World, stage: number, x: number): Body | null {
  const at = clampX(stage, x)
  const r = radiusOf(stage)
  let first: Body | null = null
  let highest = Infinity
  for (const body of world.bodies) {
    const span = body.r + r
    const across = Math.abs(body.x - at)
    if (across >= span || body.y <= SPAWN_Y) continue
    const y = body.y - Math.sqrt(span ** 2 - across ** 2)
    if (y >= highest) continue
    highest = y
    first = body
  }
  return first?.stage === stage ? first : null
}

/** Prefer the creature under the finger, then a small one nearby. */
export function bodyUnder(world: World, point: Vec): Body | null {
  const gapOf = (body: Body) => Math.hypot(body.x - point.x, body.y - point.y) - body.r
  const inside = world.bodies.find((body) => gapOf(body) <= 0)
  if (inside && canPull(inside, world)) return inside
  const [near] = world.bodies
    .filter((body) => canPull(body, world) && gapOf(body) <= TAP_SLACK)
    .toSorted((a, b) => gapOf(a) - gapOf(b))
  if (near && (!inside || gapOf(inside) > -TAP_SLACK)) return near
  return inside ?? null
}

function pull(plug: Plug, body: Body): WorldEvent[] {
  const { world } = plug
  removeBody(world, body.id)
  beginHand(world)
  plug.pocket = body.stage
  plug.pocketStar = body.star
  for (const other of world.bodies) {
    const dx = body.x - other.x
    const dy = body.y - other.y
    const distance = Math.hypot(dx, dy) || 1e-6
    const gap = Math.max(0, distance - other.r - body.r)
    if (gap >= PULL_REACH) continue
    const speed = PULL_SPEED * (1 - gap / PULL_REACH)
    other.vx += (dx / distance) * speed
    other.vy += (dy / distance) * speed
  }
  return [{ kind: "pull", x: body.x, y: body.y, r: body.r, stage: body.stage }]
}

function drop(plug: Plug, stage: number, x: number): WorldEvent[] {
  plug.pocket = null
  beginHand(plug.world)
  const body = addBody(plug.world, stage, clampX(stage, x), SPAWN_Y)
  body.vy = 260
  body.star = plug.pocketStar ?? false
  body.directDropLeft = DIRECT_S
  plug.pocketStar = false
  return [{ kind: "drop", x: body.x, y: body.y, r: body.r, stage }]
}

/** Pull a small creature, or drop the one in the pocket. */
export function tapPlug(plug: Plug, point: Vec): WorldEvent[] {
  if (plug.world.over) return []
  if (plug.pocket !== null) return drop(plug, plug.pocket, point.x)
  const body = bodyUnder(plug.world, point)
  if (!body) return []
  if (canPull(body, plug.world)) return pull(plug, body)
  body.shake = 0.35
  return [{ kind: "heavy", x: body.x, y: body.y, r: body.r }]
}
