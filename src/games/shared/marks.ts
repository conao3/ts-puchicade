import { PLUM, additive, drawGlow, mix, traceStar } from "./glow.ts"
import type { Vec } from "./view.ts"
import { WIDTH } from "./view.ts"

type Ctx = CanvasRenderingContext2D
type Box = Vec & { width: number; height: number }

export const GOLD = "#ffd83d"
/** A power spike blinks for this long before it ends. */
const URGENT_S = 2
/** Seconds between two sweeps of light over a gauge. */
const SHEEN_S = 1.6

/** Light that runs over the fill. The caller clips it. */
function drawSheen(ctx: Ctx, { x, y, width, height }: Box, time: number): void {
  const reach = 26
  const at = x - reach + (width + reach * 2) * ((time / SHEEN_S) % 1)
  const sheen = ctx.createLinearGradient(at - reach, 0, at + reach, 0)
  sheen.addColorStop(0, "rgb(255 255 255 / 0)")
  sheen.addColorStop(0.5, "rgb(255 255 255 / 0.6)")
  sheen.addColorStop(1, "rgb(255 255 255 / 0)")
  ctx.fillStyle = sheen
  ctx.fillRect(at - reach, y, reach * 2, height)
}

/** A small glossy bar that empties from the right. With a time, light runs over it. */
export function drawGauge(ctx: Ctx, box: Box, ratio: number, color: string, time?: number): void {
  const { x, y, width, height } = box
  const rim = 1.4
  const thick = height - rim * 2
  ctx.save()
  ctx.fillStyle = PLUM
  ctx.beginPath()
  ctx.roundRect(x - 0.6, y - 0.6, width + 1.2, height + 1.2, height / 2 + 0.6)
  ctx.fill()
  const trough = ctx.createLinearGradient(0, y, 0, y + height)
  trough.addColorStop(0, "rgb(0 0 0 / 0.45)")
  trough.addColorStop(1, "rgb(255 255 255 / 0.22)")
  ctx.fillStyle = trough
  ctx.beginPath()
  ctx.roundRect(x + rim, y + rim, width - rim * 2, thick, thick / 2)
  ctx.fill()
  if (ratio <= 0) {
    ctx.restore()
    return
  }
  const long = Math.max(thick, (width - rim * 2) * Math.min(1, ratio))
  const fill = { x: x + rim, y: y + rim, width: long, height: thick }
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(fill.x, fill.y, long, thick, thick / 2)
  ctx.clip()
  const candy = ctx.createLinearGradient(0, fill.y, 0, fill.y + thick)
  candy.addColorStop(0, mix(color, "#ffffff", 0.5))
  candy.addColorStop(0.45, color)
  candy.addColorStop(1, mix(color, PLUM, 0.3))
  ctx.fillStyle = candy
  ctx.fillRect(fill.x, fill.y, long, thick)
  if (time !== undefined) drawSheen(ctx, fill, time)
  ctx.restore()
  ctx.fillStyle = "rgb(255 255 255 / 0.65)"
  ctx.beginPath()
  ctx.roundRect(
    fill.x + thick / 2,
    fill.y + thick * 0.14,
    Math.max(0, long - thick),
    thick * 0.24,
    1,
  )
  ctx.fill()
  const tip = { x: fill.x + long - thick / 2, y: fill.y + thick / 2 }
  additive(ctx, () => {
    drawGlow(ctx, tip, height * 1.5, color, 0.75)
    drawGlow(ctx, tip, height * 0.7, "#ffffff", 1)
  })
  ctx.restore()
}

/** Time left of a power spike, along the top of the field. */
export function drawSpikeGauge(ctx: Ctx, left: number, total: number, time: number): void {
  const blink = left <= URGENT_S && Math.sin(time * 18) > 0
  const box = { x: 10, y: -26, width: WIDTH - 20, height: 7.5 }
  drawGauge(ctx, box, left / total, blink ? "#ff3d5e" : GOLD, time)
}

/** Time left to go on with a streak or a chain, under the gauge of the power spike. */
export function drawStreakGauge(ctx: Ctx, ratio: number, color: string, time?: number): void {
  drawGauge(ctx, { x: 84, y: -14, width: WIDTH - 168, height: 6.5 }, ratio, color, time)
}

/** A star with 4 sharp points and a white glint inside. */
export function drawSparkle(ctx: Ctx, at: Vec, size: number, angle: number, color: string): void {
  ctx.save()
  ctx.translate(at.x, at.y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  traceStar(ctx, size * 1.2, 4, 0.18)
  ctx.fill()
  ctx.fillStyle = "#ffffff"
  traceStar(ctx, size * 0.66, 4, 0.18)
  ctx.fill()
  ctx.restore()
}
