import type { Vec } from "./view.ts"

type Ctx = CanvasRenderingContext2D

/** The dark outline of the pictures. */
export const PLUM = "#241338"
const TURN = Math.PI * 2
const HEX = /^#[0-9a-f]{6}$/i

const BYTES = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, "0"))
const byte = (value: number): string => BYTES[Math.round(Math.max(0, Math.min(255, value)))]!

/** A color of the form #rrggbb with an alpha from 0 to 1. */
export const fade = (color: string, alpha: number): string =>
  (HEX.test(color) ? color : "#ffffff") + byte(alpha * 255)

const channel = (color: string, at: number): number => Number.parseInt(color.slice(at, at + 2), 16)

/** Mix two colors of the form #rrggbb. At 0 the result is the first one. */
export function mix(from: string, to: string, ratio: number): string {
  if (!HEX.test(from) || !HEX.test(to)) return from
  const parts = [1, 3, 5].map((at) => {
    const start = channel(from, at)
    return byte(start + (channel(to, at) - start) * ratio)
  })
  return `#${parts.join("")}`
}

/** Draw something that adds light to what is below it. */
export function additive(ctx: Ctx, draw: () => void): void {
  ctx.save()
  ctx.globalCompositeOperation = "lighter"
  draw()
  ctx.restore()
}

/** A soft round light. */
export function drawGlow(ctx: Ctx, at: Vec, radius: number, color: string, alpha: number): void {
  if (radius <= 0 || alpha <= 0) return
  const light = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius)
  light.addColorStop(0, fade(color, alpha))
  light.addColorStop(0.45, fade(color, alpha * 0.38))
  light.addColorStop(1, fade(color, 0))
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(at.x, at.y, radius, 0, TURN)
  ctx.fill()
}

/** Light around the edge of a round body. The middle of the body stays clear. */
export function drawAura(
  ctx: Ctx,
  at: Vec,
  r: number,
  reach: number,
  color: string,
  alpha: number,
): void {
  const outer = r + reach
  const inner = r * 0.86
  const light = ctx.createRadialGradient(at.x, at.y, inner, at.x, at.y, outer)
  const edge = (r - inner) / (outer - inner)
  light.addColorStop(0, fade(color, 0))
  light.addColorStop(edge, fade(color, alpha))
  light.addColorStop(edge + (1 - edge) * 0.4, fade(color, alpha * 0.36))
  light.addColorStop(1, fade(color, 0))
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(at.x, at.y, outer, 0, TURN)
  ctx.fill()
}

/** The path of a star around the origin, with sharp points and sides that curve inward. */
export function traceStar(ctx: Ctx, size: number, points = 4, waist = 0.12): void {
  ctx.beginPath()
  ctx.moveTo(size, 0)
  for (let index = 1; index <= points; index += 1) {
    const middle = ((index - 0.5) / points) * TURN
    const tip = (index / points) * TURN
    ctx.quadraticCurveTo(
      Math.cos(middle) * size * waist,
      Math.sin(middle) * size * waist,
      Math.cos(tip) * size,
      Math.sin(tip) * size,
    )
  }
  ctx.closePath()
}

/** The path of thin needles of light from the origin. Every other one is shorter. */
export function traceRays(ctx: Ctx, reach: number, count: number, width: number): void {
  ctx.beginPath()
  for (let index = 0; index < count * 2; index += 1) {
    const angle = (index / count) * Math.PI
    const long = index % 2 === 0
    const length = reach * (long ? 1 : 0.55)
    const half = width * (long ? 0.5 : 0.36)
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    ctx.moveTo(-y * half, x * half)
    ctx.quadraticCurveTo(x * length * 0.2, y * length * 0.2, x * length, y * length)
    ctx.quadraticCurveTo(x * length * 0.2, y * length * 0.2, y * half, -x * half)
    ctx.closePath()
  }
}

/** The path of a ribbon along some points. widthAt gets 0 at the first point and 1 at the last. */
export function traceRibbon(
  ctx: Ctx,
  points: readonly Vec[],
  widthAt: (along: number) => number,
): void {
  const last = points.length - 1
  const sides = points.map((point, index) => {
    const before = points[Math.max(0, index - 1)]!
    const after = points[Math.min(last, index + 1)]!
    const dx = after.x - before.x
    const dy = after.y - before.y
    const length = Math.hypot(dx, dy) || 1
    const half = widthAt(index / last) / 2
    return { point, x: (-dy / length) * half, y: (dx / length) * half }
  })
  ctx.beginPath()
  for (const { point, x, y } of sides) ctx.lineTo(point.x + x, point.y + y)
  for (const { point, x, y } of sides.toReversed()) ctx.lineTo(point.x - x, point.y - y)
  ctx.closePath()
}

/** The width of a ribbon that is thin at both ends. */
export const bladeWidth =
  (width: number) =>
  (along: number): number =>
    width * Math.max(0, Math.sin(along * Math.PI)) ** 0.7

/** The width of a ribbon that grows from a thin tail to its head. */
export const tailWidth =
  (width: number) =>
  (along: number): number =>
    width * along ** 1.2

const ARC_STEPS = 18

/** An arc of light with a thin tail and a bright head at from + sweep. */
export function drawLightArc(
  ctx: Ctx,
  at: Vec,
  r: number,
  from: number,
  sweep: number,
  width: number,
  color: string,
): void {
  const points = Array.from({ length: ARC_STEPS + 1 }, (_, index) => {
    const angle = from + (sweep * index) / ARC_STEPS
    return { x: at.x + Math.cos(angle) * r, y: at.y + Math.sin(angle) * r }
  })
  additive(ctx, () => {
    traceRibbon(ctx, points, tailWidth(width * 2.8))
    ctx.fillStyle = fade(color, 0.28)
    ctx.fill()
  })
  traceRibbon(ctx, points, tailWidth(width))
  ctx.fillStyle = color
  ctx.fill()
  traceRibbon(ctx, points, tailWidth(width * 0.45))
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  const head = points.at(-1)!
  ctx.beginPath()
  ctx.arc(head.x, head.y, width * 0.5, 0, TURN)
  ctx.fill()
  additive(ctx, () => drawGlow(ctx, head, width * 2.4, color, 0.8))
}

/** A thin circle of light. */
export function drawLightRing(
  ctx: Ctx,
  at: Vec,
  r: number,
  width: number,
  color: string,
  alpha: number,
): void {
  if (r <= 0) return
  ctx.beginPath()
  ctx.arc(at.x, at.y, r, 0, TURN)
  additive(ctx, () => {
    ctx.strokeStyle = fade(color, alpha * 0.3)
    ctx.lineWidth = width * 3.2
    ctx.stroke()
  })
  ctx.strokeStyle = fade(color, alpha)
  ctx.lineWidth = width
  ctx.stroke()
}

/** A swept arrowhead that points along the angle, with its tip at the given place. */
export function drawChevron(
  ctx: Ctx,
  tip: Vec,
  angle: number,
  size: number,
  color: string,
  alpha = 1,
): void {
  ctx.save()
  ctx.translate(tip.x, tip.y)
  ctx.rotate(angle)
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size * 0.98, -size * 0.86)
  ctx.quadraticCurveTo(-size * 0.8, -size * 0.3, -size * 0.7, 0)
  ctx.quadraticCurveTo(-size * 0.8, size * 0.3, -size * 0.98, size * 0.86)
  ctx.closePath()
  ctx.lineJoin = "round"
  ctx.strokeStyle = PLUM
  ctx.lineWidth = Math.min(3.4, size * 0.26)
  ctx.stroke()
  const fill = ctx.createLinearGradient(-size, 0, 0, 0)
  fill.addColorStop(0, color)
  fill.addColorStop(1, mix(color, "#ffffff", 0.5))
  ctx.fillStyle = fill
  ctx.fill()
  ctx.restore()
}
