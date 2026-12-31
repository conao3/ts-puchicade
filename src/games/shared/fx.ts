import { PLUM, additive, drawGlow, fade, mix, traceRays, traceRibbon, traceStar } from "./glow.ts"
import { WIDTH } from "./view.ts"
import type { Size, Vec } from "./view.ts"

type Ctx = CanvasRenderingContext2D
type SparkKind = "orb" | "star" | "streak" | "shard" | "bubble" | "confetti"
type Spark = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  span: number
  size: number
  color: string
  pull: number
  angle: number
  /** Turns of the particle in radians per second. */
  spin: number
  /** Without a kind, this chooses a shard instead of an orb. */
  shard: boolean
  kind?: SparkKind
  /** How fast the speed fades, per second. */
  drag?: number
}
type Ring = {
  x: number
  y: number
  from: number
  to: number
  life: number
  span: number
  color: string
}
type Flare = {
  x: number
  y: number
  radius: number
  color: string
  rays: number
  angle: number
  life: number
  span: number
}
type Popup = {
  text: string
  x: number
  y: number
  /** Half of the width. */
  half: number
  life: number
  size: number
  color: string
}
type Streak = { x: number; y: number; dx: number; dy: number; life: number; color: string }

export type Fx = {
  sparks: Spark[]
  rings: Ring[]
  flares: Flare[]
  popups: Popup[]
  streaks: Streak[]
  /** Time left to hold the game still, which gives a hit some weight. */
  freeze: number
  shake: number
  flash: number
  time: number
}

export const INK = "#2a1b3d"
export const MERGE_FREEZE_S = 0.03
/** Popups stay above this height, away from the play area. */
export const SKY_Y = 62
const POPUP_S = 1.05
/** Time left for words that newer ones cover. */
const GIVE_WAY_S = 0.2
const STREAK_S = 0.26
/** More things at once only cover each other, and cost frames when bursts meet. */
export const MAX_SPARKS = 200
export const MAX_FLARES = 2
export const MAX_RINGS = 9
const MAX_SHAKE = 14
/** A ring that grows by more than this leaves an echo inside. */
const ECHO_REACH = 70
/** With more rings than this, each one gets a simpler light. They light up each other. */
const CROWD = 3
const TURN = Math.PI * 2
const FONT =
  '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", "BIZ UDPGothic", "Arial Rounded MT Bold", system-ui, sans-serif'

/** Shortest life, extra life, smallest size, extra size, and drag. */
const KINDS: Record<SparkKind, readonly [number, number, number, number, number]> = {
  orb: [0.35, 0.35, 2.5, 3.5, 2.6],
  star: [0.45, 0.45, 5, 6, 3],
  streak: [0.22, 0.24, 2.2, 1.8, 3.4],
  shard: [0.4, 0.4, 4, 5, 1.2],
  bubble: [0.6, 0.6, 3, 5, 2.4],
  confetti: [0.8, 0.7, 5, 4, 2.6],
}

export const createFx = (): Fx => ({
  sparks: [],
  rings: [],
  flares: [],
  popups: [],
  streaks: [],
  freeze: 0,
  shake: 0,
  flash: 0,
  time: 0,
})

const kindOf = ({ kind, shard }: Partial<Spark>): SparkKind => kind ?? (shard ? "shard" : "orb")

export function scatter(
  fx: Fx,
  at: Vec,
  count: number,
  speed: number,
  colors: readonly string[],
  extra: Partial<Spark> = {},
): void {
  const [life, moreLife, size, moreSize, drag] = KINDS[kindOf(extra)]
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * TURN
    // The drag takes some of the way, so the start is faster.
    const rate = speed * (0.45 + Math.random() * 1.05)
    const span = life + Math.random() * moreLife
    fx.sparks.push({
      x: at.x,
      y: at.y,
      vx: Math.cos(angle) * rate,
      vy: Math.sin(angle) * rate,
      life: span,
      span,
      size: size + Math.random() * moreSize,
      color: colors[index % colors.length]!,
      pull: 500,
      angle: Math.random() * TURN,
      spin: (Math.random() - 0.5) * 16,
      shard: false,
      drag,
      ...extra,
    })
  }
}

export function ring(
  fx: Fx,
  { x, y }: Vec,
  from: number,
  to: number,
  color: string,
  span = 0.4,
): void {
  fx.rings.push({ x, y, from, to, life: span, span, color })
}

/** A star of light at the place of a hit. */
export function flare(
  fx: Fx,
  { x, y }: Vec,
  radius: number,
  color: string,
  rays = 4,
  span = 0.24,
): void {
  // Four rays stand almost straight, like the glint of a lens.
  const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.3
  fx.flares.push({ x, y, radius, color, rays, angle, life: span, span })
}

export function popup(fx: Fx, text: string, { x, y }: Vec, size: number, color: string): void {
  const ems = Array.from(text).reduce((sum, letter) => sum + (letter > "\u2e80" ? 1 : 0.7), 0)
  const half = Math.min(WIDTH / 2, (ems * size) / 2)
  const inside = Math.max(half, Math.min(WIDTH - half, x))
  const top = Math.max(SKY_Y, y)
  // Older words make room for the new ones that would cover them.
  for (const old of fx.popups) {
    const covered =
      Math.abs(old.y - top) < (old.size + size) * 0.5 && Math.abs(old.x - inside) < old.half + half
    if (covered) old.life = Math.min(old.life, GIVE_WAY_S)
  }
  fx.popups.push({ text, x: inside, y: top, half, life: POPUP_S, size, color })
}

export function streak(fx: Fx, { x, y }: Vec, dir: Vec, reach: number, color = "#ffd83d"): void {
  const length = Math.hypot(dir.x, dir.y) || 1
  const dx = (dir.x / length) * reach
  const dy = (dir.y / length) * reach
  fx.streaks.push({ x, y, dx, dy, life: STREAK_S, color })
}

export const jolt = (fx: Fx, power: number): void => {
  fx.shake = Math.max(fx.shake, power)
}

/** Take the held time out of a frame, and return the time to play. */
export function thaw(fx: Fx, seconds: number): number {
  const running = Math.max(0, seconds - fx.freeze)
  fx.freeze = Math.max(0, fx.freeze - seconds)
  return running
}

/** Age the items, and take the finished ones out of the list. */
export function elapse(items: { life: number }[], dt: number): void {
  let kept = 0
  for (const item of items) {
    item.life -= dt
    if (item.life <= 0) continue
    items[kept] = item
    kept += 1
  }
  items.length = kept
}

/** Take the weakest items out until the rest fits. Between equal ones, the oldest goes. */
export function trim<T>(items: T[], most: number, strength: (item: T) => number): void {
  const extra = items.length - most
  if (extra <= 0) return
  const weak = new Set(items.toSorted((a, b) => strength(a) - strength(b)).slice(0, extra))
  let kept = 0
  for (const item of items) {
    if (weak.has(item)) continue
    items[kept] = item
    kept += 1
  }
  items.length = kept
}

const freshness = ({ life, span }: { life: number; span: number }): number => life / span
const glare = ({ life, span, radius }: Flare): number => (life / span) * radius

export function updateFx(fx: Fx, dt: number): void {
  fx.time += dt
  fx.shake = Math.max(0, fx.shake - (fx.shake * 7 + 4) * dt)
  fx.flash = Math.max(0, fx.flash - dt * 3)
  for (const items of [fx.sparks, fx.rings, fx.flares, fx.popups, fx.streaks]) elapse(items, dt)
  // A spark that is nearly gone is missed the least.
  trim(fx.sparks, MAX_SPARKS, ({ life }) => life)
  trim(fx.rings, MAX_RINGS, freshness)
  trim(fx.flares, MAX_FLARES, glare)
  for (const spark of fx.sparks) {
    const keep = Math.exp(-(spark.drag ?? 0) * dt)
    spark.vx *= keep
    spark.vy = spark.vy * keep + spark.pull * dt
    spark.x += spark.vx * dt
    spark.y += spark.vy * dt
    spark.angle += spark.spin * dt
  }
  // Popups jump up, and then hover while they are read.
  for (const item of fx.popups) item.y -= (120 * Math.exp(-7 * (POPUP_S - item.life)) + 5) * dt
}

/** Bright light from the edges of the screen, which leaves the middle readable. */
function drawFlash(ctx: Ctx, { width, height }: Size, power: number): void {
  const x = width / 2
  const y = height / 2
  const pulse = ctx.createRadialGradient(x, y, 0, x, y, Math.hypot(x, y))
  pulse.addColorStop(0, fade("#fff1c4", power * 0.1))
  pulse.addColorStop(0.45, fade("#ffe9a8", power * 0.16))
  pulse.addColorStop(1, fade("#fff6d8", power * 0.62))
  additive(ctx, () => {
    ctx.fillStyle = pulse
    ctx.fillRect(0, 0, width, height)
  })
}

/** Draw a scene with the shake and the flash. */
export function paint(ctx: Ctx, size: Size, fx: Fx, calm: boolean, scene: () => void): void {
  const { width, height } = size
  const { time } = fx
  const shake = calm ? 0 : Math.min(MAX_SHAKE, fx.shake)
  const x = (Math.sin(time * 71) * 0.62 + Math.sin(time * 113 + 1.3) * 0.38) * shake * 0.5
  const y = (Math.cos(time * 83) * 0.62 + Math.cos(time * 127 + 0.7) * 0.38) * shake * 0.5
  // A little zoom keeps the edges of the picture off the screen.
  const zoom = 1 + shake / Math.max(1, Math.min(width, height))
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  ctx.translate(width / 2 + x, height / 2 + y)
  ctx.scale(zoom, zoom)
  ctx.translate(-width / 2, -height / 2)
  scene()
  ctx.restore()
  if (fx.flash > 0 && !calm) drawFlash(ctx, size, Math.min(1, fx.flash))
}

const radiusAt = ({ from, to }: Ring, t: number): number =>
  Math.max(0.1, from + (to - from) * (1 - (1 - t) ** 3))

function strokeRing(ctx: Ctx, { x, y }: Ring, r: number, style: string, width: number): void {
  ctx.strokeStyle = style
  ctx.lineWidth = Math.max(0.1, width)
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TURN)
  ctx.stroke()
}

function drawRingLight(ctx: Ctx, item: Ring, crowded: boolean): void {
  const { from, to, life, span, color } = item
  const left = life / span
  const t = 1 - left
  const radius = radiusAt(item, t)
  strokeRing(ctx, item, radius, fade(color, 0.36 * left), 11 * left)
  if (crowded) return
  strokeRing(ctx, item, radius, fade(color, 0.2 * left), 20 * left)
  if (to - from > ECHO_REACH && t > 0.14) {
    strokeRing(ctx, item, radiusAt(item, t - 0.14) * 0.86, fade(color, 0.4 * left), 3.5 * left)
  }
}

function drawRing(ctx: Ctx, item: Ring): void {
  const left = item.life / item.span
  const radius = radiusAt(item, 1 - left)
  strokeRing(ctx, item, radius, fade(item.color, Math.min(1, left * 1.7)), 5.5 * left ** 1.3)
  strokeRing(ctx, item, radius, fade("#ffffff", Math.min(1, left * 1.5)), 2.2 * left ** 1.3)
}

function drawFlare(ctx: Ctx, item: Flare, wide: boolean): void {
  const left = item.life / item.span
  const reach = item.radius * (0.5 + 0.5 * (1 - left ** 3))
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, reach)
  light.addColorStop(0, fade("#ffffff", left))
  light.addColorStop(0.22, fade(mix(item.color, "#ffffff", 0.55), left * 0.9))
  light.addColorStop(0.6, fade(item.color, left * 0.6))
  light.addColorStop(1, fade(item.color, 0))
  ctx.save()
  ctx.translate(item.x, item.y)
  if (wide) drawGlow(ctx, { x: 0, y: 0 }, reach * 0.62, item.color, left * 0.42)
  ctx.fillStyle = light
  ctx.rotate(item.angle)
  // The rays get thinner while they grow.
  traceRays(ctx, reach, item.rays, Math.min(34, 8 + item.radius * 0.24) * left)
  ctx.fill()
  drawGlow(ctx, { x: 0, y: 0 }, Math.min(52, reach * 0.3), "#ffffff", left)
  ctx.restore()
}

/** A blade of light that runs along a slight curve. */
function drawStreak(ctx: Ctx, { x, y, dx, dy, life, color }: Streak): void {
  const t = 1 - life / STREAK_S
  const head = Math.min(1, t / 0.3)
  const tail = Math.max(0, (t - 0.45) / 0.55) ** 1.6
  const bend = 0.16
  const points = Array.from({ length: 17 }, (_, index) => {
    const along = (tail + (head - tail) * (index / 16)) * 2 - 1
    const out = (1 - along ** 2) * bend - bend * 0.6
    return { x: x + dx * along - dy * out, y: y + dy * along + dx * out }
  })
  const left = 1 - t ** 2
  const blade = (width: number) => (along: number) =>
    width * left * Math.sin(Math.PI * Math.min(1, 0.04 + along * 0.96)) ** 0.8
  const middle = points[8]!
  additive(ctx, () => {
    for (const [width, alpha] of [
      [46, 0.16],
      [28, 0.3],
      [17, 0.6],
    ] as const) {
      traceRibbon(ctx, points, blade(width))
      ctx.fillStyle = fade(color, alpha)
      ctx.fill()
    }
  })
  traceRibbon(ctx, points, blade(8.5))
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.save()
  ctx.translate(middle.x, middle.y)
  ctx.globalCompositeOperation = "lighter"
  drawGlow(ctx, { x: 0, y: 0 }, 26 * left, color, 0.8 * left)
  traceStar(ctx, 24 * left, 4, 0.08)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.restore()
}

type DrawSpark = (ctx: Ctx, size: number, spark: Spark) => void

function fillDisc(ctx: Ctx, x: number, y: number, r: number, style: string): void {
  ctx.fillStyle = style
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TURN)
  ctx.fill()
}

function fillStar(ctx: Ctx, size: number, waist: number, style: string): void {
  ctx.fillStyle = style
  traceStar(ctx, size, 4, waist)
  ctx.fill()
}

/** A needle along the way that the spark flies. */
function fillNeedle(ctx: Ctx, spark: Spark, scale: number, style: string): void {
  const length = spark.size * 2 + Math.min(46, Math.hypot(spark.vx, spark.vy) * 0.085)
  const width = spark.size * (0.35 + 0.65 * (spark.life / spark.span)) * scale
  ctx.fillStyle = style
  ctx.beginPath()
  ctx.moveTo(width, 0)
  ctx.quadraticCurveTo(0, -width, -length, 0)
  ctx.quadraticCurveTo(0, width, width, 0)
  ctx.fill()
}

/** The light around a particle, which adds to what is below. Solid kinds have none. */
const DRAW_LIGHT: Partial<Record<SparkKind, DrawSpark>> = {
  orb: (ctx, size, { color }) => fillDisc(ctx, 0, 0, size * 2.1, fade(color, 0.26)),
  star: (ctx, size, { color }) => fillStar(ctx, size * 1.6, 0.3, fade(color, 0.3)),
  streak: (ctx, _size, spark) => fillNeedle(ctx, spark, 2.6, fade(spark.color, 0.35)),
}

/** Each particle is drawn around the origin. */
const DRAW_SPARK: Record<SparkKind, DrawSpark> = {
  orb: (ctx, size, { color }) => {
    fillDisc(ctx, 0, 0, size, color)
    fillDisc(ctx, 0, 0, size * 0.5, "#ffffff")
  },
  star: (ctx, size, { color }) => {
    fillStar(ctx, size * 1.15, 0.2, color)
    fillStar(ctx, size * 0.72, 0.2, "#ffffff")
  },
  streak: (ctx, _size, spark) => {
    fillNeedle(ctx, spark, 1.5, spark.color)
    fillNeedle(ctx, spark, 0.8, "#ffffff")
  },
  shard: (ctx, size, { color }) => {
    ctx.beginPath()
    ctx.moveTo(0, -size)
    ctx.lineTo(size * 0.62, -size * 0.1)
    ctx.lineTo(size * 0.12, size)
    ctx.lineTo(-size * 0.55, size * 0.2)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = fade(PLUM, 0.6)
    ctx.lineWidth = Math.max(0.6, size * 0.14)
    ctx.lineJoin = "round"
    ctx.stroke()
    // One side catches the light.
    ctx.beginPath()
    ctx.moveTo(0, -size * 0.82)
    ctx.lineTo(size * 0.06, size * 0.1)
    ctx.lineTo(-size * 0.42, size * 0.14)
    ctx.closePath()
    ctx.fillStyle = "rgb(255 255 255 / 0.85)"
    ctx.fill()
  },
  bubble: (ctx, size, { color }) => {
    ctx.beginPath()
    ctx.arc(0, 0, size, 0, TURN)
    ctx.fillStyle = fade(color, 0.2)
    ctx.fill()
    ctx.strokeStyle = "#cdf4ff"
    ctx.lineWidth = Math.max(0.8, size * 0.2)
    ctx.stroke()
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.arc(-size * 0.36, -size * 0.4, size * 0.24, 0, TURN)
    ctx.fill()
  },
  confetti: (ctx, size, spark) => {
    const front = faceOf(spark) >= 0
    ctx.beginPath()
    ctx.roundRect(-size, -size * 0.5, size * 2, size, size * 0.24)
    ctx.fillStyle = front ? spark.color : mix(spark.color, PLUM, 0.28)
    ctx.fill()
    ctx.fillStyle = "rgb(255 255 255 / 0.55)"
    ctx.fillRect(-size * 0.75, -size * 0.34, size * 1.5, size * 0.26)
  },
}

/** Which side of a tumbling paper shows, and how much of it, from -1 to 1. */
const faceOf = ({ angle, life }: Spark): number => Math.cos(angle * 1.4 + life * 9)

/** From back to front. The browser draws many equal shapes in a row faster than a mix. */
const KIND_ORDER = ["bubble", "confetti", "shard", "orb", "star", "streak"] as const

/** Move the origin to the spark, and turn to its direction. */
function placeSpark(ctx: Ctx, base: DOMMatrix, kind: SparkKind, spark: Spark): void {
  const { x, y } = spark
  let angle = 0
  let flat = 1
  if (kind === "star" || kind === "shard") angle = spark.angle
  if (kind === "streak") angle = Math.atan2(spark.vy, spark.vx)
  if (kind === "confetti") {
    const face = faceOf(spark)
    angle = spark.angle * 0.5 + spark.spin * 0.05
    flat = Math.abs(face) < 0.12 ? 0.12 : face
  }
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const { a, b, c, d, e, f } = base
  ctx.setTransform(
    a * cos + c * sin,
    b * cos + d * sin,
    (c * cos - a * sin) * flat,
    (d * cos - b * sin) * flat,
    a * x + c * y + e,
    b * x + d * y + f,
  )
}

function drawSparkSet(
  ctx: Ctx,
  sparks: readonly Spark[],
  base: DOMMatrix,
  looks: Partial<Record<SparkKind, DrawSpark>>,
): void {
  for (const kind of KIND_ORDER) {
    const look = looks[kind]
    if (!look) continue
    const solid = kind === "confetti" || kind === "shard" || kind === "bubble"
    const hold = kind === "bubble" || kind === "confetti" ? 3 : 2.2
    for (const spark of sparks) {
      if (kindOf(spark) !== kind) continue
      const left = spark.life / spark.span
      const taper = solid ? Math.min(1, 0.5 + left) : 1 - (1 - left) ** 2
      ctx.globalAlpha = Math.min(1, left * hold)
      placeSpark(ctx, base, kind, spark)
      look(ctx, Math.max(0.1, spark.size * taper), spark)
    }
  }
}

/** All the light goes below all the particles, so the blending changes only once. */
function drawSparks(ctx: Ctx, sparks: readonly Spark[]): void {
  if (sparks.length === 0) return
  const base = ctx.getTransform()
  ctx.save()
  ctx.globalCompositeOperation = "lighter"
  drawSparkSet(ctx, sparks, base, DRAW_LIGHT)
  ctx.globalCompositeOperation = "source-over"
  drawSparkSet(ctx, sparks, base, DRAW_SPARK)
  ctx.restore()
}

/** Jump past the full size, and settle. */
function popScale(age: number): number {
  const rise = 0.09
  if (age < rise) return 0.35 + 0.93 * (age / rise)
  const rest = age - rise
  return 1 + 0.28 * Math.exp(-13 * rest) * Math.cos(20 * rest)
}

/** Letters like a banner of an arcade: a thick base, a dark outline and a candy fill. */
function drawPopup(ctx: Ctx, { text, x, y, life, size, color }: Popup): void {
  const scale = popScale(POPUP_S - life)
  ctx.save()
  ctx.globalAlpha = Math.min(1, life * 4.5)
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.font = `900 ${size}px ${FONT}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  ctx.strokeStyle = PLUM
  ctx.lineWidth = Math.max(6, size * 0.24)
  ctx.strokeText(text, 0, 3.5)
  ctx.strokeText(text, 0, 0)
  const candy = ctx.createLinearGradient(0, -size * 0.48, 0, size * 0.48)
  candy.addColorStop(0, "#ffffff")
  candy.addColorStop(0.36, mix(color, "#ffffff", 0.62))
  candy.addColorStop(0.56, color)
  candy.addColorStop(1, mix(color, "#ff5a1f", 0.24))
  ctx.fillStyle = candy
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

export function drawFx(ctx: Ctx, fx: Fx): void {
  ctx.save()
  ctx.lineCap = "round"
  const crowded = fx.rings.length > CROWD
  additive(ctx, () => {
    for (const item of fx.rings) drawRingLight(ctx, item, crowded)
  })
  for (const item of fx.rings) drawRing(ctx, item)
  additive(ctx, () => {
    // Two wide glows on top of each other only turn white, so just the strongest flare has one.
    const strongest = Math.max(...fx.flares.map(glare))
    for (const item of fx.flares) drawFlare(ctx, item, glare(item) === strongest)
  })
  for (const item of fx.streaks) drawStreak(ctx, item)
  drawSparks(ctx, fx.sparks)
  for (const item of fx.popups) drawPopup(ctx, item)
  ctx.restore()
}
