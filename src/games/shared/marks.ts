import type { Vec } from "./view.ts"
import { WIDTH } from "./view.ts"

type Ctx = CanvasRenderingContext2D
type Box = Vec & { width: number; height: number }

export const GOLD = "#ffd83d"
/** A power spike blinks for this long before it ends. */
const URGENT_S = 2

/** A small bar that empties from the right. */
export function drawGauge(ctx: Ctx, box: Box, ratio: number, color: string): void {
  const { x, y, width, height } = box
  ctx.fillStyle = "rgb(20 12 44 / 0.7)"
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, height / 2)
  ctx.fill()
  if (ratio <= 0) return
  const thick = height - 2
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x + 1, y + 1, Math.max(thick, (width - 2) * Math.min(1, ratio)), thick, thick / 2)
  ctx.fill()
}

/** Time left of a power spike, along the top of the field. */
export function drawSpikeGauge(ctx: Ctx, left: number, total: number, time: number): void {
  const blink = left <= URGENT_S && Math.sin(time * 18) > 0
  const box = { x: 10, y: 1, width: WIDTH - 20, height: 9 }
  drawGauge(ctx, box, left / total, blink ? "#ff3d5e" : GOLD)
}

/** Time left to go on with a streak or a chain, under the gauge of the power spike. */
export function drawStreakGauge(ctx: Ctx, ratio: number, color: string): void {
  drawGauge(ctx, { x: 60, y: 12, width: WIDTH - 120, height: 7 }, ratio, color)
}

/** A star with 4 points. */
export function drawSparkle(ctx: Ctx, at: Vec, size: number, angle: number, color: string): void {
  ctx.save()
  ctx.translate(at.x, at.y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.beginPath()
  for (let index = 0; index < 8; index += 1) {
    const reach = index % 2 === 0 ? size : size * 0.32
    const turn = (index / 8) * Math.PI * 2
    ctx.lineTo(Math.cos(turn) * reach, Math.sin(turn) * reach)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
