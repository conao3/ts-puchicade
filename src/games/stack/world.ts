import type { Rng } from "../shared/random.ts"

import { WIDTH } from "../shared/view.ts"
import type { Vec } from "../shared/view.ts"

/** Neighbors differ by less than a factor of √2, so every merge frees some area. */
export const RADII = [19, 24, 31, 40, 51, 65, 82] as const
export const TOP_STAGE = 7
/** Overflow line for the shallowest vessel. Deeper vessels have a slightly lower line. */
const LINE_BASE = 96
const LINE_FLOOR = 512
const LINE_SINK = 0.6
export const SPAWN_Y = 42
export const OVERFLOW_LIMIT_S = 2.5
export const BURST_FUSE_S = 0.32
export const SIBLING_GUARD_S = 0.4
export const NEAR_MISS_RATIO = 1.32
export const MAX_BLADES = 3
export const BLADE_REGEN_S = 2.4
export const STEP_S = 1 / 240

const GRAVITY = 1500
const AIR_DRAG = 0.55
const MAX_SPEED = 1100
const RESTITUTION = 0.24
const BOUNCE_SPEED = 70
/** Friction between creatures. It makes piles jam until the player acts. */
const GRIP = 1
const SOLVER_PASSES = 8
/** Largest push of one solver pass, so that fresh pieces do not explode apart. */
const MAX_PUSH = 1.6
const TOUCH_RATIO = 1.012
const GROW_S = 0.1
/** Pause before a merged creature can merge again, so that chains can be followed. */
const MERGE_REST_S = 0.07
const COMBO_S = 2.4
const COMBO_MIN_S = 1.15
/** Every step of a chain leaves this much less time for the next one. */
const COMBO_TIGHTEN_S = 0.12
/** Merges in this upper part of the space under the overflow line pay more. */
const RISK_DEPTH = 0.35
const RISK_RATE = 1.5
const DIRECT_RATE = 1.5
const STAR_RATE = 3
const FEVER_RATE = 2
const MAX_CHAIN_RATE = 10
export const FEVER_S = 6
export const FEVER_CHAIN = 5
const FEVER_COOLDOWN_S = 18
/** The supply slows down for a while after a fever. */
export const BREATHER_S = 3
const BREATHER_PACE = 0.55
/** Supplies before the first star may come. */
export const STAR_FROM = 4
const STAR_CHANCE = 0.07
/** After this many supplies without a star, the next one is a star. */
export const STAR_PITY = 18
/** Give the first move some time before the supply starts. */
const FIRST_SUPPLY_S = 2.2
const SUPPLY_TRIES = 6
/** Only chains that start this soon after a move get the multiplier. */
const HAND_S = 1.2
const SHOCK_REACH = 58
const SHOCK_SPEED = 60
const BURST_REACH = 250
const BURST_SPEED = 350
/** Time to fall before a supplied creature counts as overflowing. */
const FALL_GRACE_S = 0.95
const DANGER_RELIEF = 3

/** The inside is where x * nx + y * ny >= offset. */
export type Plane = { nx: number; ny: number; offset: number }
export type Vessel = { floorY: number; lineY: number; planes: Plane[]; outline: Vec[] }

export type Body = {
  id: number
  stage: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  age: number
  /** Shared only by the two pieces of one cut. */
  splitPairId: number | null
  /** splitPairId of the parents, restored when siblings merge back. */
  outerPairIds: (number | null)[]
  /** Time left before a stage 7 creature bursts. */
  fuse: number | null
  /** Time left of the shake that means it cannot be moved. */
  shake: number
  /** Pays more when it merges. */
  star: boolean
  /** Made by a merge that scored. */
  freshMerge: boolean
  /** Time left in which a merge counts as a direct drop. */
  directDropLeft: number
}

export type WorldEvent =
  | {
      kind: "merge"
      x: number
      y: number
      r: number
      stage: number
      chain: number
      silent: boolean
      /** Merged near the overflow line. */
      risk: boolean
      star: boolean
      direct: boolean
    }
  | { kind: "burst"; x: number; y: number; r: number; chain: number }
  | { kind: "slash"; x: number; y: number; r: number; stage: number; dir: Vec }
  | { kind: "tiny"; x: number; y: number; r: number }
  | { kind: "dry"; x: number; y: number; r: number }
  | { kind: "heavy"; x: number; y: number; r: number }
  | { kind: "pull"; x: number; y: number; r: number; stage: number }
  | { kind: "drop"; x: number; y: number; r: number; stage: number }
  | { kind: "charge"; x: number; y: number; r: number; stage: number }
  | { kind: "supply"; x: number; y: number; r: number; stage: number }
  | { kind: "fever"; x: number; y: number; r: number }
  | { kind: "perfect"; x: number; y: number; r: number; label: "double" | "just" }
  | { kind: "over" }

export type Supply = {
  stage: number
  x: number
  left: number
  interval: number
  star: boolean
}

export type SupplyRule = {
  weights: readonly number[]
  start: number
  end: number
  /** Seconds until the interval has shrunk from start to end. */
  ramp: number
  /** Distance to keep free around the center, for the pocket. */
  aside?: number
  /** While the pile is short of something, the next creature comes from these weights. */
  rescue?: { weights: readonly number[]; short: (world: World) => boolean }
}

export type World = {
  vessel: Vessel
  bodies: Body[]
  nextId: number
  nextPairId: number
  time: number
  score: number
  best: number
  chain: number
  bestChain: number
  comboLeft: number
  /** comboLeft right after the last merge. */
  comboMax: number
  /** While this is 0, a merge counts as one that happened by itself. */
  handLeft: number
  blades: number
  bladeRegen: number
  danger: number
  over: boolean
  /** While this is above 0, scores double and the rules of the game loosen. */
  feverLeft: number
  /** Time until a chain can start the next fever. */
  feverCooldown: number
  breatherLeft: number
  supply: Supply
  supplyCount: number
  /** Supplies since the last star. */
  starPity: number
  rule: SupplyRule
}

export type Piece = { stage: number; x: number; h: number }

export const comboDuration = (chain: number): number =>
  Math.max(COMBO_MIN_S, COMBO_S - (chain - 1) * COMBO_TIGHTEN_S)

/** Merges above this height pay the risk bonus. */
export const riskY = ({ lineY, floorY }: Vessel): number => lineY + (floorY - lineY) * RISK_DEPTH

export const radiusOf = (stage: number): number => RADII[stage - 1]!

function planeThrough(a: Vec, b: Vec): Plane {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const nx = (b.y - a.y) / length
  const ny = -(b.x - a.x) / length
  return { nx, ny, offset: a.x * nx + a.y * ny }
}

/** A convex vessel from the points of its left edge, floor and right edge. */
export function createVessel(floorY: number, points: readonly Vec[]): Vessel {
  const planes = points.slice(1).map((point, index) => planeThrough(points[index]!, point))
  const lineY = LINE_BASE + (floorY - LINE_FLOOR) * LINE_SINK
  return { floorY, lineY, planes, outline: [...points] }
}

export function createBody(id: number, stage: number, x: number, y: number): Body {
  return {
    id,
    stage,
    x,
    y,
    vx: 0,
    vy: 0,
    r: radiusOf(stage),
    age: 10,
    splitPairId: null,
    outerPairIds: [],
    fuse: null,
    shake: 0,
    star: false,
    freshMerge: false,
    directDropLeft: 0,
  }
}

function pickStage(weights: readonly number[], rng: Rng): number {
  let roll = rng() * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, weight] of weights.entries()) {
    roll -= weight
    if (roll < 0) return index + 1
  }
  return weights.length
}

/** Height of the center where a creature dropped at x would stop. */
function landingY(bodies: readonly Body[], floorY: number, x: number, r: number): number {
  return Math.min(
    floorY - r,
    ...bodies.map((body) => {
      const span = body.r + r
      const across = Math.abs(body.x - x)
      return across < span ? body.y - Math.sqrt(span ** 2 - across ** 2) : Infinity
    }),
  )
}

/**
 * Choose a stage and a place far from creatures of the same stage, so that a
 * pile left alone jams instead of merging.
 */
function nextSupply(
  rule: SupplyRule,
  time: number,
  rng: Rng,
  bodies: readonly Body[],
  floorY: number,
): Omit<Supply, "star"> {
  const stage = pickStage(rule.weights, rng)
  const r = radiusOf(stage)
  const interval = rule.start + (rule.end - rule.start) * Math.min(1, time / rule.ramp)
  const mates = bodies.filter((body) => body.stage === stage)
  let x = WIDTH / 2
  let roomiest = -Infinity
  for (let tries = 0; tries < SUPPLY_TRIES; tries += 1) {
    const offset = (rng() - 0.5) * (WIDTH - 2 * r)
    const aside = Math.max(Math.abs(offset), (rule.aside ?? 0) + r) * (offset < 0 ? -1 : 1)
    const spot = clampX(stage, WIDTH / 2 + aside)
    const y = landingY(bodies, floorY, spot, r)
    const room = Math.min(WIDTH, ...mates.map((mate) => Math.hypot(mate.x - spot, mate.y - y)))
    if (room <= roomiest) continue
    roomiest = room
    x = spot
  }
  return { stage, x, left: interval, interval }
}

export function createWorld(
  vessel: Vessel,
  pieces: readonly Piece[],
  rule: SupplyRule,
  rng: Rng,
): World {
  const bodies = pieces.map(({ stage, x, h }, id) => createBody(id, stage, x, vessel.floorY - h))
  return {
    vessel,
    bodies,
    nextId: pieces.length,
    nextPairId: 1,
    time: 0,
    score: 0,
    best: Math.max(0, ...pieces.map(({ stage }) => stage)),
    chain: 0,
    bestChain: 0,
    comboLeft: 0,
    comboMax: 0,
    handLeft: 0,
    blades: MAX_BLADES,
    bladeRegen: 0,
    danger: 0,
    over: false,
    feverLeft: 0,
    feverCooldown: 0,
    breatherLeft: 0,
    supply: {
      ...nextSupply(rule, 0, rng, bodies, vessel.floorY),
      left: FIRST_SUPPLY_S,
      star: false,
    },
    supplyCount: 0,
    starPity: 0,
    rule,
  }
}

export function addBody(world: World, stage: number, x: number, y: number): Body {
  const body = { ...createBody(world.nextId, stage, x, y), age: 0 }
  world.nextId += 1
  world.bodies.push(body)
  return body
}

export function removeBody(world: World, id: number): Body | null {
  const index = world.bodies.findIndex((body) => body.id === id)
  return index < 0 ? null : world.bodies.splice(index, 1)[0]!
}

export const isSiblingPair = (a: Body, b: Body): boolean =>
  a.splitPairId !== null && a.splitPairId === b.splitPairId

export function canMerge(a: Body, b: Body): boolean {
  if (a.stage !== b.stage || a.stage >= TOP_STAGE) return false
  return !isSiblingPair(a, b) || Math.min(a.age, b.age) >= SIBLING_GUARD_S
}

/** Pairs that could merge but are held a little apart. */
export function nearMisses(world: World): [Body, Body][] {
  const pairs: [Body, Body][] = []
  for (const [index, a] of world.bodies.entries()) {
    for (const b of world.bodies.slice(index + 1)) {
      if (!canMerge(a, b)) continue
      const ratio = Math.hypot(b.x - a.x, b.y - a.y) / (a.r + b.r)
      if (ratio > TOUCH_RATIO && ratio <= NEAR_MISS_RATIO) pairs.push([a, b])
    }
  }
  return pairs
}

export function pushOutward(
  world: World,
  center: Vec,
  reach: number,
  speed: number,
  skip: (body: Body) => boolean = () => false,
): void {
  for (const body of world.bodies) {
    const dx = body.x - center.x
    const dy = body.y - center.y
    const distance = Math.hypot(dx, dy) || 1e-6
    const gap = Math.max(0, distance - body.r)
    if (gap >= reach || skip(body)) continue
    const kick = speed * (1 - gap / reach)
    body.vx += (dx / distance) * kick
    body.vy += (dy / distance) * kick
  }
}

function countCombo(world: World): number {
  world.chain = world.comboLeft > 0 ? world.chain + 1 : 1
  world.bestChain = Math.max(world.bestChain, world.chain)
  world.comboMax = comboDuration(world.chain)
  world.comboLeft = world.comboMax
  if (world.handLeft > 0) world.handLeft = HAND_S
  return world.chain
}

const multiplierOf = (world: World): number =>
  (world.handLeft > 0 ? Math.min(MAX_CHAIN_RATE, world.chain) : 1) *
  (world.feverLeft > 0 ? FEVER_RATE : 1)

/** Give one blade back. */
export function refillBlade(world: World): void {
  if (world.blades >= MAX_BLADES) return
  world.blades += 1
  if (world.blades === MAX_BLADES) world.bladeRegen = 0
}

function startFever(world: World, { x, y, r }: Body, events: WorldEvent[]): void {
  world.feverLeft = FEVER_S
  world.feverCooldown = FEVER_COOLDOWN_S
  events.push({ kind: "fever", x, y, r })
}

function fuse(world: World, a: Body, b: Body, events: WorldEvent[]): void {
  const silent = isSiblingPair(a, b)
  const stage = a.stage + 1
  world.bodies = world.bodies.filter((body) => body !== a && body !== b)
  const merged = addBody(world, stage, (a.x + b.x) / 2, (a.y + b.y) / 2)
  merged.vx = (a.vx + b.vx) / 2
  merged.vy = (a.vy + b.vy) / 2
  merged.r = a.r
  if (stage === TOP_STAGE) merged.fuse = BURST_FUSE_S
  const risk = !silent && merged.y < riskY(world.vessel)
  const star = !silent && (a.star || b.star)
  const direct = !silent && (a.directDropLeft > 0 || b.directDropLeft > 0)
  if (silent) {
    merged.outerPairIds = a.outerPairIds.slice(0, -1)
    merged.splitPairId = a.outerPairIds.at(-1) ?? null
    merged.star = a.star || b.star
  } else {
    countCombo(world)
    merged.freshMerge = true
    const bonus = (risk ? RISK_RATE : 1) * (direct ? DIRECT_RATE : 1) * (star ? STAR_RATE : 1)
    world.score += Math.round(5 * 2 ** stage * multiplierOf(world) * bonus)
    world.best = Math.max(world.best, stage)
    refillBlade(world)
    if (star) refillBlade(world)
    pushOutward(
      world,
      merged,
      radiusOf(stage) + SHOCK_REACH,
      SHOCK_SPEED,
      (body) => body === merged || body.stage === stage,
    )
  }
  const { x, y } = merged
  const flags = { silent, risk, star, direct }
  events.push({ kind: "merge", x, y, r: radiusOf(stage), stage, chain: world.chain, ...flags })
  const byHand = !silent && world.handLeft > 0
  if (byHand && world.chain >= FEVER_CHAIN && world.feverCooldown <= 0) {
    startFever(world, merged, events)
  }
}

function burst(world: World, body: Body, events: WorldEvent[]): void {
  removeBody(world, body.id)
  const chain = countCombo(world)
  world.score += 2000 * multiplierOf(world)
  pushOutward(world, body, BURST_REACH, BURST_SPEED)
  events.push({ kind: "burst", x: body.x, y: body.y, r: body.r, chain })
  startFever(world, body, events)
}

function mergeTouching(world: World, events: WorldEvent[]): void {
  for (let i = 0; i < world.bodies.length; i += 1) {
    for (let j = i + 1; j < world.bodies.length; j += 1) {
      const a = world.bodies[i]!
      const b = world.bodies[j]!
      if (!canMerge(a, b) || Math.min(a.age, b.age) < MERGE_REST_S) continue
      if (Math.hypot(b.x - a.x, b.y - a.y) > (a.r + b.r) * TOUCH_RATIO) continue
      fuse(world, a, b, events)
      i = -1
      break
    }
  }
}

function move(body: Body): void {
  const drag = Math.exp(-AIR_DRAG * STEP_S)
  body.vx *= drag
  body.vy = body.vy * drag + GRAVITY * STEP_S
  const speed = Math.hypot(body.vx, body.vy)
  if (speed > MAX_SPEED) {
    body.vx *= MAX_SPEED / speed
    body.vy *= MAX_SPEED / speed
  }
  body.x += body.vx * STEP_S
  body.y += body.vy * STEP_S
  body.age += STEP_S
  body.shake = Math.max(0, body.shake - STEP_S)
  body.directDropLeft = Math.max(0, body.directDropLeft - STEP_S)
  if (body.fuse !== null) {
    body.fuse -= STEP_S
    body.r = radiusOf(TOP_STAGE) * (1 + 0.16 * (1 - body.fuse / BURST_FUSE_S))
  } else {
    body.r = Math.min(radiusOf(body.stage), body.r + (radiusOf(body.stage) * STEP_S) / GROW_S)
  }
}

const bounceOf = (speed: number): number => (speed < -BOUNCE_SPEED ? 1 + RESTITUTION : 1)

function collidePair(a: Body, b: Body): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy) || 1e-6
  const depth = a.r + b.r - distance
  if (depth <= 0) return
  const nx = dx / distance
  const ny = dy / distance
  const inverseA = 1 / (a.r * a.r)
  const inverseB = 1 / (b.r * b.r)
  const total = inverseA + inverseB
  const push = Math.min(MAX_PUSH, Math.max(0, depth - 0.05) * 0.5) / total
  a.x -= nx * push * inverseA
  a.y -= ny * push * inverseA
  b.x += nx * push * inverseB
  b.y += ny * push * inverseB
  const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
  if (speed >= 0) return
  const impulse = (-speed * bounceOf(speed)) / total
  a.vx -= nx * impulse * inverseA
  a.vy -= ny * impulse * inverseA
  b.vx += nx * impulse * inverseB
  b.vy += ny * impulse * inverseB
  const slide = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx
  const limit = GRIP * impulse
  const drag = Math.max(-limit, Math.min(limit, -slide / total))
  a.vx += ny * drag * inverseA
  a.vy -= nx * drag * inverseA
  b.vx -= ny * drag * inverseB
  b.vy += nx * drag * inverseB
}

function collideVessel(body: Body, vessel: Vessel): void {
  for (const { nx, ny, offset } of vessel.planes) {
    const depth = body.r - (body.x * nx + body.y * ny - offset)
    if (depth <= 0) continue
    body.x += nx * depth
    body.y += ny * depth
    const speed = body.vx * nx + body.vy * ny
    if (speed >= 0) continue
    body.vx -= nx * speed * bounceOf(speed)
    body.vy -= ny * speed * bounceOf(speed)
  }
}

function solve(world: World): void {
  const { bodies, vessel } = world
  const pairs: [Body, Body][] = []
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i]!
      const b = bodies[j]!
      const reach = a.r + b.r + 4
      if (Math.abs(a.x - b.x) < reach && Math.abs(a.y - b.y) < reach) pairs.push([a, b])
    }
  }
  for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
    for (const [a, b] of pairs) collidePair(a, b)
    for (const body of bodies) collideVessel(body, vessel)
  }
}

/** Stars come by chance, but never too late. */
function rollStar(world: World, rng: Rng): boolean {
  if (world.supplyCount < STAR_FROM) return false
  const star = world.starPity >= STAR_PITY || rng() < STAR_CHANCE
  world.starPity = star ? 0 : world.starPity + 1
  return star
}

/** Swap a waiting creature that would leave the player stuck. */
function rescueSupply(world: World, rng: Rng): void {
  const { rescue } = world.rule
  if (!rescue || world.supply.stage <= rescue.weights.length || !rescue.short(world)) return
  const rule = { ...world.rule, weights: rescue.weights }
  const { stage, x } = nextSupply(rule, world.time, rng, world.bodies, world.vessel.floorY)
  world.supply = { ...world.supply, stage, x }
}

function feedSupply(world: World, rng: Rng, events: WorldEvent[]): void {
  rescueSupply(world, rng)
  world.supply.left -= STEP_S * (world.breatherLeft > 0 ? BREATHER_PACE : 1)
  if (world.supply.left > 0) return
  const { stage, x, star } = world.supply
  const body = addBody(world, stage, x, SPAWN_Y)
  body.vy = 160
  body.star = star
  world.supplyCount += 1
  events.push({ kind: "supply", x, y: SPAWN_Y, r: body.r, stage })
  const next = nextSupply(world.rule, world.time, rng, world.bodies, world.vessel.floorY)
  world.supply = { ...next, star: rollStar(world, rng) }
  rescueSupply(world, rng)
}

export const isOverflowing = (body: Body, { lineY }: Vessel): boolean =>
  body.age > FALL_GRACE_S && body.y - body.r < lineY

function watchOverflow(world: World, events: WorldEvent[]): void {
  world.danger = world.bodies.some((body) => isOverflowing(body, world.vessel))
    ? world.danger + STEP_S
    : Math.max(0, world.danger - STEP_S * DANGER_RELIEF)
  if (world.danger < OVERFLOW_LIMIT_S) return
  world.over = true
  events.push({ kind: "over" })
}

function runTimers(world: World): void {
  world.comboLeft = Math.max(0, world.comboLeft - STEP_S)
  if (world.comboLeft === 0) world.chain = 0
  world.handLeft = Math.max(0, world.handLeft - STEP_S)
  world.feverCooldown = Math.max(0, world.feverCooldown - STEP_S)
  world.breatherLeft = Math.max(0, world.breatherLeft - STEP_S)
  if (world.feverLeft === 0) return
  world.feverLeft = Math.max(0, world.feverLeft - STEP_S)
  if (world.feverLeft === 0) world.breatherLeft = BREATHER_S
}

/** Advance by STEP_S. Pass null to stop the supply. */
export function stepWorld(world: World, rng: Rng | null): WorldEvent[] {
  const events: WorldEvent[] = []
  if (world.over) return events
  world.time += STEP_S
  runTimers(world)
  if (world.blades < MAX_BLADES) {
    world.bladeRegen += STEP_S
    if (world.bladeRegen >= BLADE_REGEN_S) {
      world.blades += 1
      world.bladeRegen = world.blades < MAX_BLADES ? world.bladeRegen - BLADE_REGEN_S : 0
    }
  }
  if (rng) feedSupply(world, rng, events)
  for (const body of world.bodies) move(body)
  mergeTouching(world, events)
  for (const body of world.bodies.filter(({ fuse: left }) => left !== null && left <= 0)) {
    burst(world, body, events)
  }
  solve(world)
  watchOverflow(world, events)
  return events
}

/** The merges that follow belong to this move. A chain that is still alive goes on. */
export function beginHand(world: World): void {
  world.handLeft = HAND_S
  if (world.comboLeft <= 0) world.chain = 0
}

export function clampX(stage: number, x: number): number {
  const r = radiusOf(stage)
  return Math.min(WIDTH - r - 1, Math.max(r + 1, x))
}

/** 0 to 100 in steps of 5, so that the meter does not redraw on every frame. */
export const dangerOf = ({ danger }: World): number =>
  Math.min(100, Math.round((danger / OVERFLOW_LIMIT_S) * 20) * 5)
