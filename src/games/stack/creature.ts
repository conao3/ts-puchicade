import { INK } from "../shared/fx.ts"
import { PLUM, additive, drawAura } from "../shared/glow.ts"
import { loadSprite } from "../shared/sprites.ts"
import type { Vec } from "../shared/view.ts"
import stage1 from "./sprites/stage-1.webp"
import stage2 from "./sprites/stage-2.webp"
import stage3 from "./sprites/stage-3.webp"
import stage4 from "./sprites/stage-4.webp"
import stage5 from "./sprites/stage-5.webp"
import stage6 from "./sprites/stage-6.webp"
import stage7 from "./sprites/stage-7.webp"

export type Mood = "calm" | "eager" | "panic"
export type Look = {
  gaze?: Vec
  mood?: Mood
  /** Positive is taller, negative is flatter. */
  stretch?: number
  blink?: boolean
  time?: number
  /** Clips only the body, in field coordinates, keeping halos and sweat unclipped. */
  clip?: () => void
}

export const STAGE_COLORS = [
  "#ff5c8a",
  "#ff9838",
  "#ffdf3d",
  "#62d95b",
  "#3fb8ff",
  "#a266ff",
  "#ffc928",
] as const
const DEEP = ["#d42f63", "#e06a12", "#eab20c", "#2fa843", "#1c7fd6", "#6f35d6", "#ef8a00"] as const

const SPRITES = [stage1, stage2, stage3, stage4, stage5, stage6, stage7].map(loadSprite)
/** Half the width of a picture against the radius of the body in it. */
const SPRITE_REACH = 128 / 81

type Ctx = CanvasRenderingContext2D

export const colorOf = (stage: number): string => STAGE_COLORS[stage - 1]!

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

function shape(ctx: Ctx, points: readonly (readonly [number, number])[], fill: string): void {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()
}

function leaf(ctx: Ctx, side: number, fill: string): void {
  ctx.beginPath()
  ctx.moveTo(0, -0.92)
  ctx.quadraticCurveTo(side * 0.2, -1.42, side * 0.72, -1.3)
  ctx.quadraticCurveTo(side * 0.58, -0.86, 0, -0.92)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()
}

/** Ears, horns and leaves behind the body. Every stage has its own outline. */
function drawCrest(ctx: Ctx, stage: number): void {
  const deep = DEEP[stage - 1]!
  const color = STAGE_COLORS[stage - 1]!
  if (stage === 1) leaf(ctx, 1, "#5fd35b")
  if (stage === 2) {
    for (const x of [-0.3, 0, 0.3]) {
      shape(
        ctx,
        [
          [x - 0.17, -0.86],
          [x * 1.4, -1.28],
          [x + 0.17, -0.86],
        ],
        deep,
      )
    }
  }
  if (stage === 3) {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(side * 0.66, -0.78, 0.3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.stroke()
      dot(ctx, side * 0.66, -0.78, 0.15, deep)
    }
  }
  if (stage === 4) {
    leaf(ctx, 1, "#c6f56a")
    leaf(ctx, -1, "#c6f56a")
  }
  if (stage === 5) {
    for (const side of [-1, 1]) {
      shape(
        ctx,
        [
          [side * 0.86, -0.42],
          [side * 1.24, -0.62],
          [side * 1.2, 0.12],
          [side * 0.94, 0.2],
        ],
        deep,
      )
    }
    shape(
      ctx,
      [
        [-0.24, -0.92],
        [0.05, -1.26],
        [0.26, -0.92],
      ],
      deep,
    )
  }
  if (stage === 6) {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 0.3, -0.9)
      ctx.quadraticCurveTo(side * 0.5, -1.32, side * 0.98, -1.2)
      ctx.quadraticCurveTo(side * 0.74, -1.0, side * 0.72, -0.62)
      ctx.closePath()
      ctx.fillStyle = "#fff0b8"
      ctx.fill()
      ctx.stroke()
    }
  }
  if (stage === 7) {
    shape(
      ctx,
      [
        [-0.5, -0.8],
        [-0.58, -1.3],
        [-0.24, -1.06],
        [0, -1.42],
        [0.24, -1.06],
        [0.58, -1.3],
        [0.5, -0.8],
      ],
      "#fff27a",
    )
    dot(ctx, 0, -1.02, 0.09, "#ff3d6e")
  }
}

function star(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath()
  for (let index = 0; index < 10; index += 1) {
    const reach = index % 2 === 0 ? r : r * 0.45
    const angle = (index / 10) * Math.PI * 2 - Math.PI / 2
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** Patterns keep the stages apart when the colors look alike. */
function drawPattern(ctx: Ctx, stage: number, time: number): void {
  const deep = DEEP[stage - 1]!
  if (stage === 2) {
    for (const [x, y, r] of [
      [-0.6, 0.42, 0.13],
      [0.62, 0.36, 0.15],
      [-0.02, 0.76, 0.13],
      [0.52, -0.6, 0.1],
      [-0.56, -0.56, 0.1],
    ]) {
      dot(ctx, x!, y!, r!, deep)
    }
  }
  if (stage === 3) for (const side of [-1, 1]) dot(ctx, side * 0.6, 0.28, 0.16, "#ff9a7a")
  if (stage === 4) {
    ctx.strokeStyle = deep
    ctx.lineWidth = 0.15
    for (const side of [-1, 1]) {
      for (const bend of [0.62, 1.06]) {
        ctx.beginPath()
        ctx.moveTo(side * 0.12, -1)
        ctx.quadraticCurveTo(side * bend * 1.3, 0, side * 0.12, 1)
        ctx.stroke()
      }
    }
  }
  if (stage === 5) {
    ctx.beginPath()
    ctx.ellipse(0, 0.72, 0.62, 0.46, 0, 0, Math.PI * 2)
    ctx.fillStyle = "#d3f1ff"
    ctx.fill()
  }
  if (stage === 6) {
    star(ctx, 0, -0.6, 0.24, "#ffe45c")
    for (const side of [-1, 1]) star(ctx, side * 0.68, 0.44, 0.15, "#d9b8ff")
  }
  if (stage === 7) {
    const hues = ["#ff4f7b", "#ff9a2e", "#ffe23d", "#4fdc6a", "#36b9ff", "#a466ff"]
    const turn = time * 0.6
    for (const [index, hue] of hues.entries()) {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, 1.05, turn + (index / 6) * Math.PI * 2, turn + ((index + 1) / 6) * Math.PI * 2)
      ctx.closePath()
      ctx.fillStyle = hue
      ctx.fill()
    }
    dot(ctx, 0, 0.04, 0.72, "#ffd84a")
  }
}

function drawFace(ctx: Ctx, stage: number, look: Look): void {
  const mood = look.mood ?? "calm"
  const wide = mood === "calm" ? 1 : 1.18
  const spread = stage <= 2 ? 0.34 : 0.32
  const size = (stage <= 2 ? 0.25 : 0.21) * wide
  const gaze = look.gaze ?? { x: 0, y: 0.25 }
  const reach = Math.hypot(gaze.x, gaze.y) || 1
  const shift = Math.min(1, reach) * size * 0.44
  for (const side of [-1, 1]) {
    const x = side * spread
    if (look.blink) {
      ctx.beginPath()
      ctx.moveTo(x - size, -0.06)
      ctx.quadraticCurveTo(x, 0.1, x + size, -0.06)
      ctx.strokeStyle = INK
      ctx.lineWidth = 0.08
      ctx.stroke()
      continue
    }
    dot(ctx, x, -0.06, size, "#ffffff")
    const px = x + (gaze.x / reach) * shift
    const py = -0.06 + (gaze.y / reach) * shift
    dot(ctx, px, py, size * 0.62, INK)
    dot(ctx, px - size * 0.2, py - size * 0.24, size * 0.2, "#ffffff")
  }
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.075
  if (stage >= 5 && mood === "calm") {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(side * 0.52, -0.4)
      ctx.lineTo(side * 0.16, -0.3)
      ctx.stroke()
    }
  }
  if (mood === "calm") {
    ctx.beginPath()
    ctx.arc(0, 0.2, stage >= 5 ? 0.24 : 0.16, 0.12 * Math.PI, 0.88 * Math.PI)
    ctx.stroke()
    if (stage === 6)
      shape(
        ctx,
        [
          [-0.16, 0.4],
          [-0.09, 0.56],
          [-0.02, 0.43],
        ],
        "#ffffff",
      )
    return
  }
  ctx.beginPath()
  ctx.ellipse(0, 0.34, mood === "panic" ? 0.2 : 0.13, 0.16, 0, 0, Math.PI * 2)
  ctx.fillStyle = "#7a1f3d"
  ctx.fill()
  ctx.stroke()
}

/** A warm light behind a creature that is about to merge. */
function drawHalo(ctx: Ctx, r: number): void {
  const halo = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.4)
  halo.addColorStop(0, "rgb(255 224 110 / 0.9)")
  halo.addColorStop(1, "rgb(255 190 60 / 0)")
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2)
  ctx.fill()
}

/** Red light and drops of sweat on a creature above the line. */
function drawPanic(ctx: Ctx, r: number, time: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 14)
  additive(ctx, () => {
    drawAura(ctx, { x: 0, y: 0 }, r, r * 0.3 + 5, "#ff3b5c", 0.25 + pulse * 0.3)
  })
  const size = Math.max(3.5, r * 0.15)
  for (const [across, up, delay] of [
    [0.62, 0.78, 0],
    [0.92, 0.42, 0.5],
  ] as const) {
    const at = (time * 1.6 + delay) % 1
    const x = r * across
    const y = at * r * 0.26 - r * up
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(0.28)
    ctx.globalAlpha = Math.min(1, (1 - at) * 4)
    ctx.beginPath()
    ctx.moveTo(0, -size * 1.8)
    ctx.bezierCurveTo(size * 0.35, -size * 0.8, size, -size * 0.35, size, size * 0.2)
    ctx.arc(0, size * 0.2, size, 0, Math.PI)
    ctx.bezierCurveTo(-size, -size * 0.35, -size * 0.35, -size * 0.8, 0, -size * 1.8)
    ctx.closePath()
    const water = ctx.createLinearGradient(0, -size * 1.8, 0, size * 1.2)
    water.addColorStop(0, "#e6fbff")
    water.addColorStop(1, "#4fc0f5")
    ctx.fillStyle = water
    ctx.fill()
    ctx.strokeStyle = PLUM
    ctx.lineWidth = 1.4
    ctx.stroke()
    dot(ctx, -size * 0.36, size * 0.1, size * 0.28, "#ffffff")
    ctx.restore()
  }
}

/** Draw a stage by size, color, outline and pattern, without a number. */
export function drawCreature(
  ctx: Ctx,
  stage: number,
  x: number,
  y: number,
  r: number,
  look: Look = {},
): void {
  const stretch = look.stretch ?? 0
  const inBody = (paint: () => void, clip?: () => void): void => {
    ctx.save()
    if (clip) clip()
    ctx.translate(x, y)
    ctx.scale(1 - stretch, 1 + stretch)
    paint()
    ctx.restore()
  }
  if (look.mood === "eager") inBody(() => drawHalo(ctx, r))
  inBody(() => {
    const sprite = SPRITES[stage - 1]?.()
    if (sprite) {
      const span = 2 * r * SPRITE_REACH
      ctx.drawImage(sprite, -span / 2, -span / 2, span, span)
      return
    }
    ctx.scale(r, r)
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    ctx.strokeStyle = INK
    ctx.lineWidth = Math.max(0.05, 1.6 / r)
    drawCrest(ctx, stage)
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, 0.97, 0, Math.PI * 2)
    const fill = ctx.createRadialGradient(-0.3, -0.4, 0.1, 0, 0, 1.1)
    fill.addColorStop(0, STAGE_COLORS[stage - 1]!)
    fill.addColorStop(0.62, STAGE_COLORS[stage - 1]!)
    fill.addColorStop(1, DEEP[stage - 1]!)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.clip()
    drawPattern(ctx, stage, look.time ?? 0)
    ctx.restore()
    ctx.strokeStyle = INK
    ctx.lineWidth = Math.max(0.06, 2 / r)
    ctx.beginPath()
    ctx.arc(0, 0, 0.97 - ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(-0.44, -0.58, 0.22, 0.11, -0.7, 0, Math.PI * 2)
    ctx.fillStyle = "rgb(255 255 255 / 0.75)"
    ctx.fill()
    drawFace(ctx, stage, look)
  }, look.clip)
  if (look.mood === "panic") inBody(() => drawPanic(ctx, r, look.time ?? 0))
}

export const drawStageIcon = (ctx: Ctx, stage: number, x: number, y: number, r: number): void =>
  drawCreature(ctx, stage, x, y, r, { gaze: { x: 0.6, y: 0.2 } })
