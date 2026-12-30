import { WIDTH } from "./view.ts"
import type { Size, Vec } from "./view.ts"

type Ctx = CanvasRenderingContext2D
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
  shard: boolean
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
type Popup = { text: string; x: number; y: number; life: number; size: number; color: string }
type Streak = { x: number; y: number; dx: number; dy: number; life: number }

export type Fx = {
  sparks: Spark[]
  rings: Ring[]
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
const POPUP_S = 0.9
const STREAK_S = 0.2
const MAX_SPARKS = 320

export const createFx = (): Fx => ({
  sparks: [],
  rings: [],
  popups: [],
  streaks: [],
  freeze: 0,
  shake: 0,
  flash: 0,
  time: 0,
})

export function scatter(
  fx: Fx,
  at: Vec,
  count: number,
  speed: number,
  colors: readonly string[],
  extra: Partial<Spark> = {},
): void {
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2
    const rate = speed * (0.35 + Math.random() * 0.75)
    const span = 0.35 + Math.random() * 0.35
    fx.sparks.push({
      x: at.x,
      y: at.y,
      vx: Math.cos(angle) * rate,
      vy: Math.sin(angle) * rate,
      life: span,
      span,
      size: 2.5 + Math.random() * 3.5,
      color: colors[index % colors.length]!,
      pull: 500,
      shard: false,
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

export function popup(fx: Fx, text: string, { x, y }: Vec, size: number, color: string): void {
  const ems = Array.from(text).reduce((sum, letter) => sum + (letter > "\u2e80" ? 1 : 0.7), 0)
  const half = Math.min(WIDTH / 2, (ems * size) / 2)
  const inside = Math.max(half, Math.min(WIDTH - half, x))
  fx.popups.push({ text, x: inside, y: Math.max(SKY_Y, y), life: POPUP_S, size, color })
}

export function streak(fx: Fx, { x, y }: Vec, dir: Vec, reach: number): void {
  const length = Math.hypot(dir.x, dir.y) || 1
  const dx = (dir.x / length) * reach
  const dy = (dir.y / length) * reach
  fx.streaks.push({ x, y, dx, dy, life: STREAK_S })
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

const alive = <T extends { life: number }>(items: T[], dt: number): T[] => {
  for (const item of items) item.life -= dt
  return items.filter(({ life }) => life > 0)
}

export function updateFx(fx: Fx, dt: number): void {
  fx.time += dt
  fx.shake = Math.max(0, fx.shake - (fx.shake * 7 + 4) * dt)
  fx.flash = Math.max(0, fx.flash - dt * 3)
  fx.sparks = alive(fx.sparks, dt).slice(-MAX_SPARKS)
  fx.rings = alive(fx.rings, dt)
  fx.popups = alive(fx.popups, dt)
  fx.streaks = alive(fx.streaks, dt)
  for (const spark of fx.sparks) {
    spark.vy += spark.pull * dt
    spark.x += spark.vx * dt
    spark.y += spark.vy * dt
  }
  for (const item of fx.popups) item.y -= 26 * dt
}

/** Draw a scene with the shake and the flash. */
export function paint(ctx: Ctx, size: Size, fx: Fx, calm: boolean, scene: () => void): void {
  const shake = calm ? 0 : fx.shake
  ctx.save()
  ctx.clearRect(0, 0, size.width, size.height)
  ctx.translate(Math.sin(fx.time * 71) * shake * 0.5, Math.cos(fx.time * 83) * shake * 0.5)
  scene()
  ctx.restore()
  if (fx.flash === 0 || calm) return
  ctx.fillStyle = `rgb(255 250 225 / ${fx.flash * 0.6})`
  ctx.fillRect(0, 0, size.width, size.height)
}

export function drawFx(ctx: Ctx, fx: Fx): void {
  ctx.lineCap = "round"
  for (const { x, y, from, to, life, span, color } of fx.rings) {
    const t = 1 - life / span
    ctx.globalAlpha = 1 - t
    ctx.strokeStyle = color
    ctx.lineWidth = 2 + 7 * (1 - t)
    ctx.beginPath()
    ctx.arc(x, y, from + (to - from) * (1 - (1 - t) ** 3), 0, Math.PI * 2)
    ctx.stroke()
  }
  for (const spark of fx.sparks) {
    ctx.globalAlpha = Math.min(1, (spark.life / spark.span) * 1.6)
    ctx.fillStyle = spark.color
    if (spark.shard) {
      ctx.save()
      ctx.translate(spark.x, spark.y)
      ctx.rotate(spark.life * 14)
      ctx.fillRect(-spark.size / 2, -spark.size / 2, spark.size * 1.5, spark.size)
      ctx.restore()
      continue
    }
    ctx.beginPath()
    ctx.arc(spark.x, spark.y, spark.size * (spark.life / spark.span), 0, Math.PI * 2)
    ctx.fill()
  }
  for (const { x, y, dx, dy, life } of fx.streaks) {
    const width = 9 * (life / STREAK_S)
    const length = Math.hypot(dx, dy)
    ctx.globalAlpha = 1
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.moveTo(x - dx, y - dy)
    ctx.lineTo(x - (dy / length) * width, y + (dx / length) * width)
    ctx.lineTo(x + dx, y + dy)
    ctx.lineTo(x + (dy / length) * width, y - (dx / length) * width)
    ctx.fill()
  }
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  for (const { text, x, y, life, size, color } of fx.popups) {
    const age = POPUP_S - life
    ctx.globalAlpha = Math.min(1, life * 4)
    ctx.font = `900 ${size * (1 + 0.3 * Math.exp(-16 * age))}px system-ui, sans-serif`
    ctx.strokeStyle = INK
    ctx.lineWidth = 7
    ctx.strokeText(text, x, y)
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  }
  ctx.globalAlpha = 1
}
