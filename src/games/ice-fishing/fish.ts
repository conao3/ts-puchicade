import { PLUM, additive, drawGlow, fade, traceRays } from "../shared/glow.ts"
import { GOLD, drawSparkle } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import { TOP_FISH, girthOf, lengthOf } from "./rules.ts"
import fish1 from "./sprites/fish-1.webp"
import fish2 from "./sprites/fish-2.webp"
import fish3 from "./sprites/fish-3.webp"
import fish4 from "./sprites/fish-4.webp"
import fish5 from "./sprites/fish-5.webp"
import fish6 from "./sprites/fish-6.webp"

const SPRITES = [fish1, fish2, fish3, fish4, fish5, fish6].map(loadSprite)

type Ctx = CanvasRenderingContext2D
type Skin = { back: string; belly: string; fin: string; ink: string }

const SKINS: readonly Skin[] = [
  { back: "#9fd8f2", belly: "#f2fbff", fin: "#5fb0dc", ink: "#1f4a6b" },
  { back: "#ffd22e", belly: "#fff8dc", fin: "#ff9d2e", ink: "#7a4300" },
  { back: "#22358c", belly: "#cfdcf5", fin: "#ff4a4a", ink: "#0d153f" },
  { back: "#7f9bb0", belly: "#f3f7fa", fin: "#5d7a90", ink: "#22323f" },
  { back: "#3d49e0", belly: "#c5d2ff", fin: "#2a31ad", ink: "#12155c" },
  { back: "#ffc21f", belly: "#fff3b0", fin: "#ff7a1a", ink: "#7a3600" },
]

export const FISH_COLORS = SKINS.map(({ back }) => back)

export type FishLook = {
  x: number
  y: number
  time: number
  gold?: boolean
  scale?: number
  /** A small picture outside of the water, without any light. */
  plain?: boolean
} & ({ pose: "hung" } | { pose: "swim"; facing: number })

function polygon(ctx: Ctx, points: readonly (readonly [number, number])[], fill: string): void {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()
}

/** An outline whose widest part is exactly g. */
function tracePath(ctx: Ctx, stage: number, l: number, g: number): void {
  ctx.beginPath()
  if (stage === 2) {
    ctx.ellipse(l * 0.08, 0, l * 0.4, g / 2, 0, 0, Math.PI * 2)
    return
  }
  const c = (g / 2) * (4 / 3)
  const blunt = stage === 5 ? 0.52 : 0.34
  ctx.moveTo(l / 2, 0)
  ctx.bezierCurveTo(l * blunt, -c, -l * 0.12, -c, -l * 0.36, 0)
  ctx.bezierCurveTo(-l * 0.12, c, l * blunt, c, l / 2, 0)
  ctx.closePath()
}

function drawFins(ctx: Ctx, stage: number, l: number, g: number, fin: string, wag: number): void {
  const tail = stage === 2 ? 0.2 : stage === 1 ? 0.34 : 0.36
  polygon(
    ctx,
    [
      [-l * 0.28, 0],
      [-l * 0.5, -g * tail + wag],
      [-l * 0.42, wag * 0.6],
      [-l * 0.5, g * tail + wag],
    ],
    fin,
  )
  if (stage === 2) {
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2
      const at = (reach: number, turn: number): [number, number] => [
        l * 0.08 + Math.cos(angle + turn) * l * 0.4 * reach,
        Math.sin(angle + turn) * (g / 2) * reach,
      ]
      polygon(ctx, [at(0.94, -0.14), at(1.2, 0), at(0.94, 0.14)], "#fff3b0")
    }
  }
  if (stage === 3) {
    polygon(
      ctx,
      [
        [l * 0.1, -g * 0.42],
        [-l * 0.06, -g * 0.74],
        [-l * 0.08, -g * 0.38],
      ],
      fin,
    )
    polygon(
      ctx,
      [
        [l * 0.02, g * 0.42],
        [-l * 0.12, g * 0.7],
        [-l * 0.12, g * 0.34],
      ],
      fin,
    )
  }
  if (stage === 4) {
    polygon(
      ctx,
      [
        [l * 0.12, -g * 0.42],
        [-l * 0.08, -g * 0.92],
        [-l * 0.1, -g * 0.36],
      ],
      fin,
    )
    polygon(
      ctx,
      [
        [l * 0.1, g * 0.4],
        [-l * 0.06, g * 0.78],
        [-l * 0.06, g * 0.38],
      ],
      fin,
    )
  }
  if (stage === 5) {
    polygon(
      ctx,
      [
        [l * 0.14, g * 0.38],
        [-l * 0.02, g * 0.68],
        [-l * 0.06, g * 0.36],
      ],
      fin,
    )
  }
  if (stage === 6) {
    for (const x of [0.3, 0.16, 0.02, -0.12]) {
      polygon(
        ctx,
        [
          [l * (x + 0.07), -g * 0.34],
          [l * (x - 0.03), -g * 0.74],
          [l * (x - 0.07), -g * 0.32],
        ],
        fin,
      )
    }
    polygon(
      ctx,
      [
        [l * 0.14, g * 0.4],
        [-l * 0.06, g * 0.76],
        [-l * 0.06, g * 0.38],
      ],
      fin,
    )
  }
}

function drawMarks(ctx: Ctx, stage: number, l: number, g: number, skin: Skin): void {
  ctx.fillStyle = skin.belly
  ctx.beginPath()
  ctx.ellipse(l * 0.1, g * 0.42, l * 0.46, g * 0.36, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = skin.ink
  ctx.lineWidth = Math.max(1.2, g * 0.025)
  if (stage === 1) {
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(l * 0.24, -g * 0.12)
    ctx.lineTo(-l * 0.2, -g * 0.1)
    ctx.stroke()
  }
  if (stage === 2) {
    ctx.fillStyle = "#e08a00"
    for (const [x, y] of [
      [-0.12, -0.2],
      [0.04, -0.32],
      [-0.02, -0.06],
      [-0.2, 0.02],
    ]) {
      ctx.beginPath()
      ctx.arc(l * x!, g * y!, g * 0.07, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (stage === 3 || stage === 4) {
    for (const x of stage === 4 ? [0.2, 0.15, 0.1] : [0.2]) {
      ctx.beginPath()
      ctx.moveTo(l * x, -g * 0.2)
      ctx.quadraticCurveTo(l * (x - 0.04), 0, l * x, g * 0.18)
      ctx.stroke()
    }
  }
  if (stage === 5) {
    ctx.strokeStyle = "#8b9df5"
    for (const y of [0.2, 0.28, 0.36]) {
      ctx.beginPath()
      ctx.moveTo(l * 0.4, g * y)
      ctx.quadraticCurveTo(l * 0.16, g * (y + 0.09), -l * 0.06, g * y)
      ctx.stroke()
    }
  }
  if (stage === 6) {
    ctx.strokeStyle = "#ff9a1a"
    ctx.lineWidth = 2.5
    for (const x of [0.12, 0, -0.12]) {
      ctx.beginPath()
      ctx.arc(l * x, 0, g * 0.26, -1.1, 1.1)
      ctx.stroke()
    }
  }
}

function drawHead(ctx: Ctx, stage: number, l: number, g: number, skin: Skin): void {
  const x = l * (stage === 2 ? 0.26 : 0.32)
  const y = -g * 0.1
  const size = [3.2, 5, 5, 6, 6.5, 9][stage - 1]!
  ctx.beginPath()
  ctx.arc(x, y, size, 0, Math.PI * 2)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x + size * 0.25, y, size * 0.58, 0, Math.PI * 2)
  ctx.fillStyle = "#101428"
  ctx.fill()
  ctx.strokeStyle = skin.ink
  ctx.lineWidth = Math.max(1.4, g * 0.03)
  if (stage === 4 || stage === 6) {
    ctx.beginPath()
    ctx.moveTo(x - size * 1.3, y - size * 1.5)
    ctx.lineTo(x + size * 1.3, y - size * 0.5)
    ctx.stroke()
  }
  if (stage === 4) {
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    for (const [px, py] of [
      [0.42, 0.12],
      [0.39, 0.24],
      [0.36, 0.15],
      [0.33, 0.27],
      [0.3, 0.17],
    ]) {
      ctx.lineTo(l * px!, g * py!)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  if (stage === 5) {
    ctx.beginPath()
    ctx.moveTo(l * 0.44, g * 0.1)
    ctx.quadraticCurveTo(l * 0.36, g * 0.22, l * 0.24, g * 0.1)
    ctx.stroke()
  }
}

function drawCrownFins(ctx: Ctx, l: number, g: number): void {
  polygon(
    ctx,
    [
      [l * 0.36, -g * 0.28],
      [l * 0.4, -g * 0.66],
      [l * 0.3, -g * 0.5],
      [l * 0.24, -g * 0.82],
      [l * 0.17, -g * 0.54],
      [l * 0.08, -g * 0.7],
      [l * 0.1, -g * 0.36],
    ],
    "#fff27a",
  )
}

function drawSpout(ctx: Ctx, l: number, g: number, time: number): void {
  ctx.strokeStyle = "#e6f6ff"
  ctx.lineWidth = 3
  const rise = 3 * Math.sin(time * 5)
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(l * 0.12, -g * 0.48)
    ctx.quadraticCurveTo(l * 0.12, -g * 0.7 - rise, l * 0.12 + side * 11, -g * 0.64)
    ctx.stroke()
  }
}

/** Soft light behind the body of a fish, around the origin. The body hides its middle. */
export function drawHalo(
  ctx: Ctx,
  stage: number,
  reach: number,
  color: string,
  alpha: number,
): void {
  const outer = lengthOf(stage) / 2 + reach
  ctx.save()
  ctx.scale(1, (girthOf(stage) / 2 + reach) / outer)
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, outer)
  const body = (lengthOf(stage) * 0.3) / outer
  light.addColorStop(0, fade(color, alpha))
  light.addColorStop(body, fade(color, alpha))
  light.addColorStop(body + (1 - body) * 0.4, fade(color, alpha * 0.55))
  light.addColorStop(body + (1 - body) * 0.72, fade(color, alpha * 0.16))
  light.addColorStop(1, fade(color, 0))
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(0, 0, outer, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Golden light behind a fish. The biggest one also has a deep shadow and slow rays. */
function drawShine(ctx: Ctx, stage: number, time: number): void {
  const l = lengthOf(stage)
  const g = girthOf(stage)
  const king = stage === TOP_FISH
  const breath = 0.5 + Math.sin(time * 4) * 0.5
  ctx.save()
  if (king) {
    ctx.save()
    ctx.scale(1, (g * 1.3) / l)
    drawGlow(ctx, { x: 0, y: l * 0.08 }, l * 0.7, PLUM, 0.5)
    ctx.restore()
    additive(ctx, () => {
      ctx.save()
      ctx.rotate(time * 0.25)
      traceRays(ctx, l * (0.68 + breath * 0.06), 9, 26)
      ctx.fillStyle = fade(GOLD, 0.2)
      ctx.fill()
      ctx.restore()
    })
  }
  drawHalo(ctx, stage, 18 + g * 0.14 + breath * 5, "#ffc23d", 0.9)
  additive(ctx, () => drawHalo(ctx, stage, 14 + g * 0.1, "#ff9a2e", 0.3 + breath * 0.2))
  ctx.restore()
}

/** Sparkles that circle a shining fish. */
function drawOrbit(ctx: Ctx, stage: number, time: number): void {
  const count = stage === TOP_FISH ? 6 : 4
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + time * 1.3
    const at = {
      x: Math.cos(angle) * (lengthOf(stage) * 0.5 + 5),
      y: Math.sin(angle) * (girthOf(stage) * 0.56 + 5),
    }
    const size = (3.4 + stage * 0.55) * (0.75 + 0.35 * Math.sin(time * 6 + index * 2.1))
    drawSparkle(ctx, at, size, time * 0.8 + index, index % 2 === 0 ? GOLD : "#fff3b0")
  }
}

/** The smallest picture that covers the body, in its own proportions. */
function spriteSize(sprite: HTMLImageElement, stage: number): { width: number; height: number } {
  const scale = Math.max(
    (lengthOf(stage) * 1.02) / sprite.naturalWidth,
    (girthOf(stage) * 1.02) / sprite.naturalHeight,
  )
  return { width: sprite.naturalWidth * scale, height: sprite.naturalHeight * scale }
}

function drawSprite(ctx: Ctx, sprite: HTMLImageElement, stage: number, look: FishLook): void {
  const { width, height } = spriteSize(sprite, stage)
  const wag = look.pose === "swim" ? Math.sin(look.time * 8.5) * 0.035 : 0
  ctx.scale(1 + wag, 1 - wag * 0.6)
  ctx.drawImage(sprite, -width / 2, -height / 2, width, height)
}

/** Draw a fish that fits in a box around x and y, for the growth strip and the score bar. */
export function drawFishIcon(ctx: Ctx, stage: number, x: number, y: number, r: number): void {
  const sprite = SPRITES[stage - 1]?.()
  const { width, height } = sprite
    ? spriteSize(sprite, stage)
    : { width: lengthOf(stage), height: girthOf(stage) }
  const scale = Math.min((r * 2.7) / width, (r * 1.9) / height)
  drawFish(ctx, stage, { x, y, time: 0, pose: "swim", facing: 1, scale, plain: true })
}

export function drawFish(ctx: Ctx, stage: number, look: FishLook): void {
  const l = lengthOf(stage)
  const g = girthOf(stage)
  const skin = SKINS[stage - 1]!
  const scale = look.scale ?? 1
  ctx.save()
  ctx.translate(look.x, look.y)
  if (look.pose === "hung") ctx.rotate(-Math.PI / 2)
  ctx.scale(look.pose === "swim" && look.facing < 0 ? -scale : scale, scale)
  const shines = !look.plain && (look.gold || stage === TOP_FISH)
  if (shines) drawShine(ctx, stage, look.time)
  const sprite = SPRITES[stage - 1]?.()
  if (sprite) {
    ctx.save()
    drawSprite(ctx, sprite, stage, look)
    ctx.restore()
    if (shines) drawOrbit(ctx, stage, look.time)
    ctx.restore()
    return
  }
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  ctx.strokeStyle = skin.ink
  ctx.lineWidth = Math.max(1.4, g * 0.03)
  drawFins(ctx, stage, l, g, skin.fin, Math.sin(look.time * 9) * g * 0.08)
  if (stage === 6) drawCrownFins(ctx, l, g)
  if (stage === 5) drawSpout(ctx, l, g, look.time)
  ctx.save()
  tracePath(ctx, stage, l, g)
  ctx.fillStyle = skin.back
  ctx.fill()
  ctx.clip()
  drawMarks(ctx, stage, l, g, skin)
  tracePath(ctx, stage, l, g)
  ctx.strokeStyle = skin.ink
  ctx.lineWidth = Math.max(2.8, g * 0.06)
  ctx.stroke()
  ctx.restore()
  drawHead(ctx, stage, l, g, skin)
  if (shines) drawOrbit(ctx, stage, look.time)
  ctx.restore()
}
