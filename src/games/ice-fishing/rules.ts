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
export const RESET_HOLE = 4
export const RUSH_S = 60
export const LAND_S = 0.22
export const SNAP_S = 0.7
export const KNOCK_S = 0.35
export const BONK_S = 0.25
export const TAP_DEPTH = 0.78
export const KNOCK_DEPTH = 0.55
/** The current between these depths. A hold that ends in it is a perfect cast. */
export const CURRENT_BAND = [0.54, 0.68] as const
/** Time to land the next catch and keep the streak. */
export const STREAK_S = 12
const STREAK_STEP = 0.25
const STREAK_TOP = 5
export const FRENZY_S = 6
const FRENZY_COOLDOWN_S = 16
const FRENZY_STREAK = 3
const FRENZY_STAGE = 5
const FRENZY_GOLD_CHANCE = 0.35
const TREASURE_CHANCE = 0.06
/** After this many new fish without a treasure, the next one is a treasure. */
export const TREASURE_PITY = 20
const TREASURE_BONUS = 2
export const TREASURE_S = 5
const WARN_X = 110
const WARN_Y = 75

const TAP_S = 0.18
const DIVE_SPEED = 640
const RISE_SPEED = 165
const RISE_BOOST = 14
/** The pull of a perfect cast. */
const SURGE_S = 0.22
const SURGE_SPEED = 260
const BONK_SLOW = 0.3
const BONK_KICK = 240
const STEER_SPEED = 560
const KEY_SPEED = 300
const EDGE = 16
/** Size of the hit area against the drawn outline. */
const HIT_RATIO = 0.84
const SCORES = [5, 20, 60, 150, 400, 1500] as const
/** Number of fish to keep in the water, by stage. */
const STOCK = [3, 3, 2, 2, 1] as const
/** Swimming depths by stage: 0 is under the ice, 1 is the sea floor. */
const BANDS = [
  [0.42, 0.95],
  [0.3, 0.82],
  [0.22, 0.68],
  [0.18, 0.52],
  [0.24, 0.4],
] as const

export type Fish = {
  id: number
  stage: number
  x: number
  y: number
  vx: number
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

export type Phase = "ready" | "dive" | "rise" | "knock" | "land" | "snap"

export type Hook = {
  phase: Phase
  x: number
  y: number
  targetX: number
  stage: number
  /** Golden fish merged so far. The score is multiplied by 1 + bonus. */
  bonus: number
  frayed: boolean
  merges: number
  slow: number
  /** Time left of the pull after a perfect cast. */
  surge: number
  kick: number
  timer: number
  /** Dive to a fixed depth after a short tap. */
  auto: boolean
  heldS: number
}

export type FishEvent =
  | { kind: "eat"; x: number; y: number; stage: number; gold: boolean; treasure: boolean }
  | { kind: "nudge"; x: number; y: number }
  | { kind: "bonk"; x: number; y: number }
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

/** Points of the hung fish, before the streak. */
export const potOf = ({ hook }: Fishing): number => SCORES[hook.stage - 1]! * (1 + hook.bonus)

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

const freshHook = (): Hook => ({
  phase: "ready",
  x: HOLE_X,
  y: ICE_TOP - 26,
  targetX: HOLE_X,
  stage: 1,
  bonus: 0,
  frayed: false,
  merges: 0,
  slow: 0,
  surge: 0,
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
    hook: freshHook(),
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

/** Compare the hung fish and a swimming fish as ellipses. */
export function touches(hook: Hook, fish: Fish): boolean {
  const reachX = (girthOf(hook.stage) + lengthOf(fish.stage)) / 2
  const reachY = (lengthOf(hook.stage) + girthOf(fish.stage)) / 2
  return Math.hypot((fish.x - hook.x) / reachX, (fish.y - hook.y) / reachY) < HIT_RATIO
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
    const { x, y, stage } = hook
    events.push({ kind: "eat", x, y, stage, gold: hook.bonus > 0, treasure: fish.treasure })
  } else if (fish.stage < hook.stage || game.frenzyLeft > 0) {
    if (Math.abs(fish.push) < 20) events.push({ kind: "nudge", x: fish.x, y: fish.y })
    fish.push = (fish.x < hook.x ? -1 : 1) * 190
  } else {
    const side = hook.x < fish.x ? -1 : 1
    hook.slow = BONK_S
    hook.kick = side * BONK_KICK
    fish.calm = 0.7
    events.push({ kind: "bonk", x: (hook.x + fish.x) / 2, y: hook.y - lengthOf(hook.stage) / 2 })
  }
}

function crack(game: Fishing, rng: Rng, events: FishEvent[]): void {
  const { hook } = game
  events.push({ kind: "crack", stage: hook.stage, hole: game.hole + 1 })
  game.hole += 1
  game.cracks += 1
  hook.stage -= 1
  hook.bonus += 1
  hook.frayed = true
  hook.phase = "knock"
  hook.timer = KNOCK_S
  hook.slow = 0
  hook.kick = 0
  const side = rng() < 0.5 ? -1 : 1
  addFish(game, hook.stage, {
    x: HOLE_X - side * 104,
    y: depthY(game, 0.12),
    vx: side * 62,
    vy: (game.seaFloor - ICE_BOTTOM) * 0.13,
    gold: true,
  })
}

function countStreak(game: Fishing, events: FishEvent[]): void {
  game.streakLeft = STREAK_S
  const earned = game.hook.stage >= FRENZY_STAGE || game.streak >= FRENZY_STREAK
  if (!earned || game.frenzyCooldown > 0) return
  game.frenzyLeft = FRENZY_S
  game.frenzyCooldown = FRENZY_COOLDOWN_S
  events.push({ kind: "frenzy" })
}

function reachHole(game: Fishing, rng: Rng, events: FishEvent[]): void {
  const { hook } = game
  hook.y = ICE_BOTTOM + lengthOf(hook.stage) / 2
  if (hook.stage <= game.hole) {
    game.streak = game.streakLeft > 0 ? game.streak + 1 : 1
    const score = Math.round(potOf(game) * streakRate(game.streak))
    game.score += score
    game.caught += 1
    const { stage, bonus } = hook
    events.push({ kind: "land", stage, bonus, score, streak: game.streak })
    countStreak(game, events)
    if (hook.stage === TOP_FISH) game.hole = RESET_HOLE
    hook.phase = "land"
    hook.timer = LAND_S
  } else if (hook.frayed) {
    events.push({ kind: "snap", x: hook.x, y: hook.y, stage: hook.stage })
    game.streak = 0
    game.streakLeft = 0
    if (hook.stage < TOP_FISH) {
      const vx = (rng() < 0.5 ? -1 : 1) * 70
      addFish(game, hook.stage, { x: hook.x, y: hook.y, vx, vy: 60 })
    }
    hook.phase = "snap"
    hook.timer = SNAP_S
  } else {
    crack(game, rng, events)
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

/** Narrow the path near the hole so that the line always goes through it. */
function funnel(hook: Hook, top: number): void {
  const room = Math.max(0, top - ICE_BOTTOM) * 1.5
  hook.x = Math.max(HOLE_X - room, Math.min(HOLE_X + room, hook.x))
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
        hook.surge = SURGE_S
        events.push({ kind: "perfect", x: hook.x, y: hook.y })
      }
      hook.y = Math.min(hook.y, limit)
      hook.phase = "rise"
    }
  } else if (hook.phase === "rise") {
    steerHook(hook, input, dt)
    hook.slow = Math.max(0, hook.slow - dt)
    const surge = hook.surge > 0 ? SURGE_SPEED : 0
    hook.surge = Math.max(0, hook.surge - dt)
    const speed = RISE_SPEED + RISE_BOOST * hook.merges + surge
    hook.y -= speed * (hook.slow > 0 ? BONK_SLOW : 1) * dt
    game.fish.forEach((fish) => {
      if (fish.calm <= 0 && touches(hook, fish)) meet(game, fish, events)
    })
    const top = hook.y - lengthOf(hook.stage) / 2
    funnel(hook, top)
    if (top <= ICE_BOTTOM) reachHole(game, rng, events)
  } else {
    hook.timer -= dt
    if (hook.phase === "knock") {
      const goal = depthY(game, KNOCK_DEPTH)
      hook.y += (goal - hook.y) * Math.min(1, 13 * dt)
      steerHook(hook, input, dt)
    }
    if (hook.timer > 0) return
    if (hook.phase === "knock") hook.phase = "rise"
    else game.hook = freshHook()
  }
}

function moveFish(game: Fishing, dt: number): void {
  const calmY = depthY(game, 0.36)
  for (const fish of game.fish) {
    fish.age += dt
    fish.calm = Math.max(0, fish.calm - dt)
    fish.push *= Math.exp(-5 * dt)
    fish.x += (fish.vx + fish.push) * dt
    fish.y += fish.vy * dt
    if (fish.vy > 0 && fish.y > calmY) fish.vy *= Math.exp(-6 * dt)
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
