import type { Rng } from "../shared/random.ts"
import { WIDTH } from "../shared/view.ts"

export const HOLE_X = WIDTH / 2
/** The top and the bottom of the ice. The water is below ICE_BOTTOM. */
export const ICE_TOP = 104
export const ICE_BOTTOM = 128
/** Fish width by stage. The hole of the same stage has the same width. */
export const GIRTHS = [20, 34, 50, 68, 92, 120] as const
const ASPECTS = [2, 1.3, 1.9, 1.9, 1.6, 1.6] as const
export const TOP_FISH = 6
export const START_HOLE = 2
export const RESET_HOLE = 3
export const RUSH_S = 60
export const LAND_S = 0.22
export const SNAP_S = 0.55
export const BONK_S = 0.25
export const TAP_DEPTH = 0.78
/** Where a giant that broke the line swims away. */
export const ESCAPE_DEPTH = 0.22
/** The current between these depths. A hold that ends in it is a perfect cast. */
export const CURRENT_BAND = [0.58, 0.72] as const
/** Time to land the next catch and keep the streak. */
export const STREAK_S = 12
const STREAK_STEP = 0.25
const STREAK_TOP = 5
export const FRENZY_S = 6
const FRENZY_COOLDOWN_S = 16
const FRENZY_STREAK = 3
const FRENZY_STAGE = 5
const FRENZY_GOLD_CHANCE = 0.35
const TREASURE_CHANCE = 0.015
/** After this many new fish without a treasure, the next one is a treasure. */
export const TREASURE_PITY = 20
const TREASURE_BONUS = 2
export const TREASURE_S = 5
const WARN_X = 110
const WARN_Y = 75

const TAP_S = 0.18
const DIVE_SPEED = 560
export const RISE_SPEED = 148
const RISE_BOOST = 7
/** After a perfect cast, matching fish this close swim to the hook. */
export const MAGNET_REACH = 95
const MAGNET_SPEED = 90
/** The hole pulls the line to its middle only over this last stretch below the ice. */
const FUNNEL_REACH = 38
const BONK_SLOW = 0.3
const BONK_KICK = 240
const STEER_SPEED = 560
const KEY_SPEED = 300
const EDGE = 16
/** Size of the hit area against the drawn outline: generous for a catch, tight for a threat. */
const MATCH_HIT_RATIO = 0.86
const THREAT_HIT_RATIO = 0.76
/** Points for shoving a smaller fish aside, per stage of that fish. */
const SCOOP_POINTS = 5
const SCORES = [5, 20, 60, 150, 400, 1500] as const
/** Number of fish to keep in the water, by stage. */
const STOCK = [4, 3, 3, 2, 1] as const
/** Swimming depths by stage: 0 is under the ice, 1 is the sea floor. */
const BANDS = [
  [0.56, 0.94],
  [0.42, 0.82],
  [0.28, 0.68],
  [0.18, 0.52],
  [0.12, 0.38],
] as const

export type Fish = {
  id: number
  stage: number
  x: number
  y: number
  vx: number
  /** Slow drift up or down, which turns at the edges of the swimming depths. */
  vy: number
  /** Sideways speed from a shove. It fades quickly. */
  push: number
  gold: boolean
  /** A golden fish that also gives time. */
  treasure: boolean
  /** Time left before the hook can touch this fish again. */
  calm: number
  age: number
}

export type Phase = "ready" | "dive" | "rise" | "land" | "snap"

export type Hook = {
  phase: Phase
  x: number
  y: number
  targetX: number
  stage: number
  /** Golden fish, a perfect cast and a smash. The score is multiplied by 1 + bonus. */
  bonus: number
  merges: number
  slow: number
  /** Matching fish come closer after a perfect cast. */
  magnet: boolean
  /** Fish that already paid their points in this cast. */
  scooped: Set<number>
  kick: number
  timer: number
  /** Dive to a fixed depth after a short tap. */
  auto: boolean
  heldS: number
}

export type FishEvent =
  | { kind: "eat"; x: number; y: number; stage: number; gold: boolean; treasure: boolean }
  | { kind: "nudge"; x: number; y: number; points: number }
  | { kind: "bonk"; x: number; y: number }
  /** The hole is already as wide as the event says. */
  | { kind: "crack"; stage: number; hole: number }
  | { kind: "snap"; x: number; y: number; stage: number }
  | { kind: "land"; stage: number; bonus: number; score: number; streak: number }
  | { kind: "perfect"; x: number; y: number }
  | { kind: "frenzy" }
  | { kind: "splash"; x: number }
  | { kind: "over" }

export type FishInput = { hold: boolean; steer: -1 | 0 | 1 }

export type Fishing = {
  seaFloor: number
  fish: Fish[]
  nextId: number
  hook: Hook
  hole: number
  score: number
  best: number
  timeLeft: number
  /** The clock starts at the first cast. */
  started: boolean
  over: boolean
  caught: number
  cracks: number
  /** Catches in a row, each within STREAK_S of the one before. */
  streak: number
  streakLeft: number
  /** While this is above 0, bigger fish cannot stop the hook. */
  frenzyLeft: number
  frenzyCooldown: number
  /** New fish since the first cast. */
  restockCount: number
  /** New fish since the last treasure. */
  treasurePity: number
}

export const girthOf = (stage: number): number => GIRTHS[stage - 1]!
export const lengthOf = (stage: number): number => girthOf(stage) * ASPECTS[stage - 1]!
export const holeWidth = (game: Fishing): number => girthOf(game.hole)
export const depthY = (game: Fishing, depth: number): number =>
  ICE_BOTTOM + (game.seaFloor - ICE_BOTTOM) * depth

export const streakRate = (streak: number): number =>
  1 + STREAK_STEP * (Math.max(1, Math.min(STREAK_TOP, streak)) - 1)

export const inCurrent = (game: Fishing, y: number): boolean =>
  y >= depthY(game, CURRENT_BAND[0]) && y <= depthY(game, CURRENT_BAND[1])

/** A bigger fish that is close and swims toward the hook. */
export function isThreat({ hook, frenzyLeft }: Fishing, fish: Fish): boolean {
  if (hook.phase !== "rise" || frenzyLeft > 0) return false
  if (fish.stage <= hook.stage || fish.calm > 0) return false
  const dx = hook.x - fish.x
  return Math.abs(dx) < WARN_X && Math.abs(hook.y - fish.y) < WARN_Y && fish.vx * dx > 0
}

/** The bait grows with the hole, so that every cast is 2 or 3 catches away from a smash. */
export const startStage = (hole: number): number => Math.max(1, hole - 3)

/** What the ice does with the hung fish. */
export type Fit = "fits" | "smash" | "snap"
export function fitOf(stage: number, hole: number): Fit {
  if (stage <= hole) return "fits"
  return stage === hole + 1 ? "smash" : "snap"
}

/** Points of the hung fish at the hole, before the streak. A smash counts one time more. */
export const potOf = ({ hook, hole }: Fishing): number =>
  SCORES[hook.stage - 1]! * (1 + hook.bonus + (fitOf(hook.stage, hole) === "smash" ? 1 : 0))

const freshHook = (hole: number): Hook => ({
  phase: "ready",
  x: HOLE_X,
  y: ICE_TOP - 26,
  targetX: HOLE_X,
  stage: startStage(hole),
  bonus: 0,
  magnet: false,
  scooped: new Set(),
  merges: 0,
  slow: 0,
  kick: 0,
  timer: 0,
  auto: false,
  heldS: 0,
})

function addFish(game: Fishing, stage: number, fish: Partial<Fish>): Fish {
  const added = {
    id: game.nextId,
    stage,
    x: HOLE_X,
    y: ICE_BOTTOM,
    vx: 0,
    vy: 0,
    push: 0,
    gold: false,
    treasure: false,
    calm: 0,
    age: 0,
    ...fish,
  }
  game.nextId += 1
  game.fish.push(added)
  return added
}

/** Fish change their depth, so that none stays out of reach of a good cast. */
const driftSpeed = (rng: Rng): number => (rng() < 0.5 ? -1 : 1) * (10 + rng() * 8)

const swimSpeed = (stage: number, rng: Rng): number => (62 - stage * 7) * (0.75 + rng() * 0.6)

/** Choose the candidate that is farthest from every other fish. */
function roomySpot(
  game: Fishing,
  candidates: { x: number; y: number }[],
): { x: number; y: number } {
  const roomOf = ({ x, y }: { x: number; y: number }) =>
    Math.min(...game.fish.map((fish) => Math.hypot((fish.x - x) * 0.6, fish.y - y)))
  return candidates.reduce((best, spot) => (roomOf(spot) > roomOf(best) ? spot : best))
}

/** What makes a new fish special. Before the first cast every fish is plain. */
function rollLuck(game: Fishing, rng: Rng): Pick<Fish, "gold" | "treasure"> {
  if (!game.started) return { gold: false, treasure: false }
  game.restockCount += 1
  const treasure = game.treasurePity >= TREASURE_PITY || rng() < TREASURE_CHANCE
  game.treasurePity = treasure ? 0 : game.treasurePity + 1
  const gold = treasure || (game.frenzyLeft > 0 && rng() < FRENZY_GOLD_CHANCE)
  return { gold, treasure }
}

function restock(game: Fishing, rng: Rng, fromEdge: boolean): void {
  for (const [index, wanted] of STOCK.entries()) {
    const stage = index + 1
    const [top, bottom] = BANDS[index]!
    const missing = wanted - game.fish.filter((fish) => fish.stage === stage).length
    for (let count = 0; count < missing; count += 1) {
      const side = rng() < 0.5 ? -1 : 1
      const outside = HOLE_X - side * (HOLE_X + lengthOf(stage) * 0.6)
      const candidates = Array.from({ length: 8 }, () => ({
        x: fromEdge ? outside : EDGE + rng() * (WIDTH - EDGE * 2),
        y: depthY(game, top + (bottom - top) * rng()),
      }))
      addFish(game, stage, {
        ...roomySpot(game, candidates),
        vx: side * swimSpeed(stage, rng),
        vy: driftSpeed(rng),
        ...rollLuck(game, rng),
      })
    }
  }
}

export function createFishing(rng: Rng, seaFloor: number): Fishing {
  const game: Fishing = {
    seaFloor,
    fish: [],
    nextId: 1,
    hook: freshHook(START_HOLE),
    hole: START_HOLE,
    score: 0,
    best: 1,
    timeLeft: RUSH_S,
    started: false,
    over: false,
    caught: 0,
    cracks: 0,
    streak: 0,
    streakLeft: 0,
    frenzyLeft: 0,
    frenzyCooldown: 0,
    restockCount: 0,
    treasurePity: 0,
  }
  restock(game, rng, false)
  return game
}

/** Another match would make the hung fish too big for the ice. */
const isFull = ({ hook, hole }: Fishing): boolean => fitOf(hook.stage, hole) !== "fits"

/** Compare the hung fish and a swimming fish as ellipses. */
export function touches(game: Fishing, fish: Fish): boolean {
  const { hook } = game
  const reachX = (girthOf(hook.stage) + lengthOf(fish.stage)) / 2
  const reachY = (lengthOf(hook.stage) + girthOf(fish.stage)) / 2
  const unwanted = fish.stage > hook.stage || (fish.stage === hook.stage && isFull(game))
  const ratio = unwanted ? THREAT_HIT_RATIO : MATCH_HIT_RATIO
  return Math.hypot((fish.x - hook.x) / reachX, (fish.y - hook.y) / reachY) < ratio
}

function meet(game: Fishing, fish: Fish, events: FishEvent[]): void {
  const { hook } = game
  if (fish.stage === hook.stage) {
    if (fish.stage >= TOP_FISH) return
    game.fish = game.fish.filter((other) => other !== fish)
    hook.stage += 1
    hook.merges += 1
    hook.bonus += fish.treasure ? TREASURE_BONUS : fish.gold ? 1 : 0
    if (fish.treasure) game.timeLeft = Math.min(RUSH_S, game.timeLeft + TREASURE_S)
    game.best = Math.max(game.best, hook.stage)
    // A longer fish right below the ice stays deep enough to swim to the hole.
    const way = (Math.abs(hook.x - HOLE_X) / (HOLE_X - EDGE)) * FUNNEL_REACH
    hook.y = Math.max(hook.y, ICE_BOTTOM + lengthOf(hook.stage) / 2 + way)
    const { x, y, stage } = hook
    events.push({ kind: "eat", x, y, stage, gold: hook.bonus > 0, treasure: fish.treasure })
  } else if (fish.stage < hook.stage || game.frenzyLeft > 0) {
    if (Math.abs(fish.push) < 20) {
      const pays = fish.stage < hook.stage && !hook.scooped.has(fish.id)
      const points = pays ? fish.stage * SCOOP_POINTS : 0
      if (pays) hook.scooped.add(fish.id)
      game.score += points
      events.push({ kind: "nudge", x: fish.x, y: fish.y, points })
    }
    fish.push = (fish.x < hook.x ? -1 : 1) * 190
  } else {
    const side = hook.x < fish.x ? -1 : 1
    hook.slow = BONK_S
    hook.kick = side * BONK_KICK
    fish.calm = 0.7
    events.push({ kind: "bonk", x: (hook.x + fish.x) / 2, y: hook.y - lengthOf(hook.stage) / 2 })
  }
}

function crack(game: Fishing, events: FishEvent[]): void {
  game.hole = Math.min(TOP_FISH, game.hole + 1)
  game.cracks += 1
  events.push({ kind: "crack", stage: game.hook.stage, hole: game.hole })
}

function countStreak(game: Fishing, events: FishEvent[]): void {
  game.streakLeft = STREAK_S
  const earned = game.hook.stage >= FRENZY_STAGE || game.streak >= FRENZY_STREAK
  if (!earned || game.frenzyCooldown > 0) return
  game.frenzyLeft = FRENZY_S
  game.frenzyCooldown = FRENZY_COOLDOWN_S
  events.push({ kind: "frenzy" })
}

function land(game: Fishing, events: FishEvent[]): void {
  const { hook } = game
  game.streak = game.streakLeft > 0 ? game.streak + 1 : 1
  const score = Math.round(potOf(game) * streakRate(game.streak))
  game.score += score
  game.caught += 1
  const { stage, bonus } = hook
  events.push({ kind: "land", stage, bonus, score, streak: game.streak })
  countStreak(game, events)
  hook.phase = "land"
  hook.timer = LAND_S
}

/** The giant breaks the line, and swims away as a golden target for a later cast. */
function snap(game: Fishing, rng: Rng, events: FishEvent[]): void {
  const { hook } = game
  events.push({ kind: "snap", x: hook.x, y: hook.y, stage: hook.stage })
  game.streak = 0
  game.streakLeft = 0
  const side = rng() < 0.5 ? -1 : 1
  const stage = Math.min(TOP_FISH - 1, hook.stage)
  addFish(game, stage, {
    x: HOLE_X + side * 60,
    y: depthY(game, ESCAPE_DEPTH),
    vx: side * 70,
    vy: driftSpeed(rng),
    gold: true,
  })
  hook.phase = "snap"
  hook.timer = SNAP_S
}

function reachHole(game: Fishing, rng: Rng, events: FishEvent[]): void {
  const { hook } = game
  hook.x = HOLE_X
  hook.y = ICE_BOTTOM + lengthOf(hook.stage) / 2
  const fit = fitOf(hook.stage, game.hole)
  if (fit === "fits") {
    land(game, events)
    // The biggest fish through the widest hole starts the climb again from the middle.
    if (hook.stage === TOP_FISH) game.hole = RESET_HOLE
    return
  }
  crack(game, events)
  if (fit === "smash") {
    hook.bonus += 1
    land(game, events)
  } else {
    snap(game, rng, events)
  }
}

function steerHook(hook: Hook, input: FishInput, dt: number): void {
  hook.targetX += input.steer * KEY_SPEED * dt
  if (hook.kick !== 0 && hook.slow > 0) {
    hook.x += hook.kick * dt
    hook.targetX = hook.x
  } else {
    hook.kick = 0
    const reach = STEER_SPEED * dt
    const wanted = (hook.targetX - hook.x) * Math.min(1, 16 * dt)
    hook.x += Math.max(-reach, Math.min(reach, wanted))
  }
  hook.targetX = Math.max(EDGE, Math.min(WIDTH - EDGE, hook.targetX))
  hook.x = Math.max(EDGE, Math.min(WIDTH - EDGE, hook.x))
}

/** Lead the line to the middle of the hole right below the ice. */
function funnel(hook: Hook, top: number): void {
  const near = Math.max(0, top - ICE_BOTTOM) / FUNNEL_REACH
  if (near >= 1) return
  const room = near * (HOLE_X - EDGE)
  hook.x = Math.max(HOLE_X - room, Math.min(HOLE_X + room, hook.x))
}

/** A perfect cast draws matching fish to the hook, until another one would be too much. */
function attract(game: Fishing, dt: number): void {
  const { hook } = game
  if (!hook.magnet || isFull(game)) return
  for (const fish of game.fish) {
    if (fish.stage !== hook.stage || fish.calm > 0) continue
    const dx = hook.x - fish.x
    const dy = hook.y - fish.y
    const far = Math.hypot(dx, dy)
    if (far === 0 || far > MAGNET_REACH) continue
    const step = Math.min(far, MAGNET_SPEED * dt)
    fish.x += (dx / far) * step
    fish.y += (dy / far) * step
  }
}

function moveHook(game: Fishing, input: FishInput, dt: number, rng: Rng, events: FishEvent[]) {
  const { hook } = game
  if (hook.phase === "ready") {
    if (!input.hold) return
    hook.phase = "dive"
    hook.y = ICE_BOTTOM
    hook.targetX = HOLE_X
    game.started = true
    events.push({ kind: "splash", x: HOLE_X })
  } else if (hook.phase === "dive") {
    steerHook(hook, input, dt)
    hook.y += DIVE_SPEED * dt
    if (input.hold) hook.heldS += dt
    else if (hook.heldS < TAP_S) hook.auto = true
    const limit = depthY(game, hook.auto ? TAP_DEPTH : 0.97)
    const released = !input.hold && !hook.auto
    if (hook.y >= limit || released) {
      if (released && hook.y < limit && inCurrent(game, hook.y)) {
        hook.bonus += 1
        hook.magnet = true
        events.push({ kind: "perfect", x: hook.x, y: hook.y })
      }
      hook.y = Math.min(hook.y, limit)
      hook.phase = "rise"
    }
  } else if (hook.phase === "rise") {
    steerHook(hook, input, dt)
    hook.slow = Math.max(0, hook.slow - dt)
    const speed = RISE_SPEED + RISE_BOOST * hook.merges
    hook.y -= speed * (hook.slow > 0 ? BONK_SLOW : 1) * dt
    attract(game, dt)
    game.fish.forEach((fish) => {
      if (fish.calm <= 0 && touches(game, fish)) meet(game, fish, events)
    })
    const top = hook.y - lengthOf(hook.stage) / 2
    funnel(hook, top)
    if (top <= ICE_BOTTOM) reachHole(game, rng, events)
  } else {
    hook.timer -= dt
    if (hook.timer <= 0) game.hook = freshHook(game.hole)
  }
}

function moveFish(game: Fishing, dt: number): void {
  for (const fish of game.fish) {
    fish.age += dt
    fish.calm = Math.max(0, fish.calm - dt)
    fish.push *= Math.exp(-5 * dt)
    fish.x += (fish.vx + fish.push) * dt
    fish.y += fish.vy * dt
    const [top, bottom] = BANDS[fish.stage - 1]!
    if (fish.y < depthY(game, top)) fish.vy = Math.abs(fish.vy)
    if (fish.y > depthY(game, bottom)) fish.vy = -Math.abs(fish.vy)
    const outside = lengthOf(fish.stage) * 0.6
    if (fish.x < -outside && fish.vx < 0) fish.vx *= -1
    if (fish.x > WIDTH + outside && fish.vx > 0) fish.vx *= -1
  }
}

function runTimers(game: Fishing, dt: number): void {
  game.streakLeft = Math.max(0, game.streakLeft - dt)
  if (game.streakLeft === 0) game.streak = 0
  game.frenzyLeft = Math.max(0, game.frenzyLeft - dt)
  game.frenzyCooldown = Math.max(0, game.frenzyCooldown - dt)
}

export function stepFishing(game: Fishing, input: FishInput, dt: number, rng: Rng): FishEvent[] {
  const events: FishEvent[] = []
  if (game.over) return events
  runTimers(game, dt)
  moveFish(game, dt)
  moveHook(game, input, dt, rng, events)
  restock(game, rng, true)
  if (game.started) game.timeLeft = Math.max(0, game.timeLeft - dt)
  if (game.timeLeft === 0) {
    game.over = true
    events.push({ kind: "over" })
  }
  return events
}
