import { STRIP_PX } from "./view.ts"

type Ctx = CanvasRenderingContext2D
type DrawIcon = (ctx: Ctx, stage: number, x: number, y: number, r: number) => void

export type Strip = {
  count: number
  best: number
  /** The stage to light up, for games that grow one creature at a time. */
  active?: number
  drawIcon: DrawIcon
}

/** Show what grows into what, from left to right. */
export function drawStrip(ctx: Ctx, width: number, { count, best, active, drawIcon }: Strip): void {
  const span = Math.min(width - 28, 420)
  const gap = span / count
  const left = (width - span) / 2 + gap / 2
  const y = STRIP_PX / 2 + 2
  ctx.fillStyle = "rgb(20 12 44 / 0.62)"
  ctx.beginPath()
  ctx.roundRect((width - span) / 2 - 8, 3, span + 16, STRIP_PX - 2, 16)
  ctx.fill()
  for (let stage = 1; stage <= count; stage += 1) {
    const x = left + (stage - 1) * gap
    if (stage === active) {
      ctx.beginPath()
      ctx.ellipse(x, y, 21, 14.5, 0, 0, Math.PI * 2)
      ctx.fillStyle = "rgb(255 255 255 / 0.9)"
      ctx.fill()
    }
    ctx.globalAlpha = stage <= best ? 1 : 0.5
    drawIcon(ctx, stage, x, y + 1, 7 + (stage / count) * 5)
    ctx.globalAlpha = 1
    if (stage === count) continue
    ctx.strokeStyle = "rgb(255 255 255 / 0.7)"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x + gap / 2 + 1, y - 3.5)
    ctx.lineTo(x + gap / 2 + 4.5, y)
    ctx.lineTo(x + gap / 2 + 1, y + 3.5)
    ctx.stroke()
  }
}
