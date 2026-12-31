import { INK, drawFx } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD, drawSparkle, drawSpikeGauge, drawStreakGauge } from "../shared/marks.ts"
import type { Sprite } from "../shared/sprites.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec, View } from "../shared/view.ts"
import { drawCreature } from "./creature.ts"
import type { Look } from "./creature.ts"
import { FEVER_S, OVERFLOW_LIMIT_S, SPAWN_Y, isOverflowing, nearMisses, radiusOf } from "./world.ts"
import type { Body, World } from "./world.ts"

type Ctx = CanvasRenderingContext2D
type Wobble = { power: number; age: number; vy: number }

export type Theme = Record<"sky" | "deep" | "blob" | "inside" | "low" | "wall", string> & {
  backdrop?: Sprite
}
/** Draw on top of one creature. x includes its shake. */
export type DrawOver = (body: Body, x: number) => void

/** Distance from the inside of the wall to the reflection on it. */
const GLASS_INSET = 5
/** A creature this close to the floor casts a shadow on it. */
const SHADOW_GAP = 14

const wobbles = new WeakMap<Body, Wobble>()

/** Turn a sudden change of speed into a jelly wobble. */
function stretchOf(body: Body, dt: number): number {
  const wobble = wobbles.get(body) ?? { power: 0.26, age: body.age, vy: body.vy }
  const change = Math.abs(body.vy - wobble.vy)
  if (change > 190 && wobble.age > 0.12) {
    wobble.power = Math.min(0.24, change / 2600)
    wobble.age = 0
  }
  wobble.vy = body.vy
  wobble.age += dt
  wobbles.set(body, wobble)
  return -wobble.power * Math.exp(-7 * wobble.age) * Math.cos(26 * wobble.age)
}

function drawBackdrop(ctx: Ctx, view: View, theme: Theme, time: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, view.height)
  sky.addColorStop(0, theme.sky)
  sky.addColorStop(1, theme.deep)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, view.width, view.height)
  const picture = theme.backdrop?.()
  if (picture) {
    const scale = Math.max(view.width / picture.naturalWidth, view.height / picture.naturalHeight)
    const width = picture.naturalWidth * scale
    const height = picture.naturalHeight * scale
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(picture, (view.width - width) / 2, (view.height - height) / 2, width, height)
  }
  ctx.fillStyle = theme.blob
  ctx.globalAlpha = picture ? 0.22 : 0.45
  for (let index = 0; index < 9; index += 1) {
    const x = ((index * 0.137 + 0.04) % 1) * view.width
    const y = ((index * 0.391 + 0.2) % 1) * view.height + Math.sin(time * 0.5 + index) * 10
    ctx.beginPath()
    ctx.arc(x, y, picture ? 6 + ((index * 19) % 16) : 26 + ((index * 37) % 60), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function traceVessel(ctx: Ctx, points: readonly Vec[]): void {
  ctx.beginPath()
  const [first] = points
  ctx.moveTo(first!.x, first!.y)
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y)
}

function drawVessel(ctx: Ctx, world: World, theme: Theme): void {
  const { outline, floorY } = world.vessel
  // Soft drop shadow grounding the crystal vessel against the backdrop.
  ctx.save()
  ctx.translate(0, 8)
  traceVessel(ctx, outline)
  ctx.closePath()
  ctx.fillStyle = "rgb(14 8 34 / 0.24)"
  ctx.fill()
  ctx.restore()

  const fill = ctx.createLinearGradient(0, 0, 0, floorY)
  fill.addColorStop(0, theme.inside)
  fill.addColorStop(1, theme.low)
  ctx.save()
  traceVessel(ctx, outline)
  ctx.closePath()
  ctx.globalAlpha = 0.92
  ctx.fillStyle = fill
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.clip()

  // Subtle crystal glass interior depth and specular vertical sheen bands.
  const sheen = ctx.createLinearGradient(0, 0, WIDTH, 0)
  sheen.addColorStop(0, "rgb(255 255 255 / 0.16)")
  sheen.addColorStop(0.09, "rgb(255 255 255 / 0.04)")
  sheen.addColorStop(0.16, "rgb(255 255 255 / 0)")
  sheen.addColorStop(0.84, "rgb(255 255 255 / 0)")
  sheen.addColorStop(0.92, "rgb(255 255 255 / 0.06)")
  sheen.addColorStop(1, "rgb(255 255 255 / 0.14)")
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, WIDTH, floorY)

  const lip = ctx.createLinearGradient(0, 0, 0, 48)
  lip.addColorStop(0, "rgb(255 255 255 / 0.12)")
  lip.addColorStop(1, "rgb(255 255 255 / 0)")
  ctx.fillStyle = lip
  ctx.fillRect(0, 0, WIDTH, 48)
  ctx.restore()

  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  const walls = outline.map(({ x, y }) => ({
    x: x + (x === 0 ? -4 : x === WIDTH ? 4 : 0),
    y: y + 4,
  }))
  traceVessel(ctx, walls)
  ctx.strokeStyle = INK
  ctx.lineWidth = 12
  ctx.stroke()
  ctx.strokeStyle = theme.wall
  ctx.lineWidth = 7
  ctx.stroke()
  const shine = outline.map(({ x, y }) => ({
    x: x + Math.sign(WIDTH / 2 - x) * GLASS_INSET,
    // The top stays open.
    y: y === 0 ? y : y - GLASS_INSET,
  }))
  traceVessel(ctx, shine)
  ctx.strokeStyle = "rgb(255 255 255 / 0.65)"
  ctx.lineWidth = 2
  ctx.stroke()
}

/** Soft shadows where creatures rest on the floor of the vessel. */
function drawContactShadows(ctx: Ctx, world: World): void {
  for (const { nx, ny, offset } of world.vessel.planes) {
    // Walls that stand up straight carry nothing.
    if (ny > -0.5) continue
    for (const { x, y, r } of world.bodies) {
      const gap = x * nx + y * ny - offset - r
      if (gap > SHADOW_GAP) continue
      const depth = 1 - Math.max(0, gap) / SHADOW_GAP
      ctx.save()
      ctx.translate(x - nx * (r + gap - 2), y - ny * (r + gap - 2))
      ctx.rotate(Math.atan2(nx, -ny))
      ctx.scale(1, 0.16)
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.95)
      shadow.addColorStop(0, `rgb(6 2 24 / ${0.6 * depth})`)
      shadow.addColorStop(1, "rgb(6 2 24 / 0)")
      ctx.fillStyle = shadow
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
}

function drawLine(ctx: Ctx, world: World, time: number): void {
  const { lineY } = world.vessel
  const ratio = world.danger / OVERFLOW_LIMIT_S
  if (ratio > 0) {
    const glow = ctx.createLinearGradient(0, 0, 0, lineY + 120)
    glow.addColorStop(0, `rgb(255 60 80 / ${0.25 + ratio * 0.5})`)
    glow.addColorStop(1, "rgb(255 60 80 / 0)")
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, WIDTH, lineY + 120)
  }
  ctx.strokeStyle = "#ff5468"
  ctx.lineWidth = ratio > 0 ? 3.5 + Math.sin(time * 20) * 1.2 : 2.5
  ctx.setLineDash([11, 9])
  ctx.lineDashOffset = ratio > 0 ? -time * 40 : 0
  ctx.beginPath()
  ctx.moveTo(4, lineY)
  ctx.lineTo(WIDTH - 4, lineY)
  ctx.stroke()
  ctx.setLineDash([])
}

/** A golden rim while the fever lasts. */
function drawFeverRim(ctx: Ctx, world: World, time: number): void {
  if (world.feverLeft <= 0) return
  const pulse = 0.5 + Math.sin(time * 9) * 0.5
  traceVessel(ctx, world.vessel.outline)
  ctx.lineJoin = "round"
  ctx.strokeStyle = `rgb(255 216 61 / ${0.2 + pulse * 0.2})`
  ctx.lineWidth = 26
  ctx.stroke()
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 3 + pulse * 2
  ctx.stroke()
}

/** The gauges at the top: time left of the fever, and of a chain of 2 or more. */
function drawGauges(ctx: Ctx, world: World, time: number): void {
  if (world.feverLeft > 0) drawSpikeGauge(ctx, world.feverLeft, FEVER_S, time)
  if (world.comboLeft <= 0 || world.chain < 2) return
  const color = world.chain >= 5 ? "#ff3d5e" : world.chain >= 3 ? "#ff9838" : "#fff27a"
  drawStreakGauge(ctx, world.comboLeft / world.comboMax, color)
}

/** A turning halo with 4 sparkles around a star creature. */
export function drawHalo(ctx: Ctx, x: number, y: number, r: number, time: number): void {
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 3
  ctx.setLineDash([r * 0.5, r * 0.28])
  ctx.lineDashOffset = -time * 30
  ctx.beginPath()
  ctx.arc(x, y, r + 4, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  for (let index = 0; index < 4; index += 1) {
    const angle = time * 1.6 + (index * Math.PI) / 2
    const at = { x: x + Math.cos(angle) * (r + 4), y: y + Math.sin(angle) * (r + 4) }
    drawSparkle(ctx, at, 6 + Math.sin(time * 7 + index) * 2, time * 2, "#fff7c2")
  }
}

/** Around a creature over the line, an arc that closes when the game ends. */
function drawDangerArc(ctx: Ctx, body: Body, x: number, ratio: number, time: number): void {
  const pulse = 0.5 + Math.sin(time * 16) * 0.5
  ctx.beginPath()
  ctx.arc(x, body.y, body.r + 6, 0, Math.PI * 2)
  ctx.strokeStyle = `rgb(255 61 94 / ${0.25 + pulse * 0.25})`
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, body.y, body.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.min(1, ratio) * Math.PI * 2)
  ctx.strokeStyle = "#ff3d5e"
  ctx.lineWidth = 5 + pulse * 3
  ctx.stroke()
}

/** The next creature, with a ring that fills until it falls. */
function drawSupply(ctx: Ctx, world: World, time: number): void {
  const { stage, x, left, interval, star } = world.supply
  const r = radiusOf(stage)
  const ready = Math.max(0, Math.min(1, 1 - left / interval))
  ctx.globalAlpha = 0.07
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(x - r, SPAWN_Y, r * 2, world.vessel.floorY - SPAWN_Y - 20)
  ctx.globalAlpha = 0.45 + ready * 0.55
  const size = r * (0.62 + ready * 0.38)
  drawCreature(ctx, stage, x, SPAWN_Y + Math.sin(time * 6) * 2, size, { gaze: { x: 0, y: 1 } })
  ctx.globalAlpha = 1
  ctx.strokeStyle = "#ffffff"
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(x, SPAWN_Y, r + 6, -Math.PI / 2, -Math.PI / 2 + ready * Math.PI * 2)
  ctx.stroke()
  if (star) drawHalo(ctx, x, SPAWN_Y, r + 5, time)
}

/** Sparks between a pair that is about to touch. */
function drawTension(ctx: Ctx, a: Body, b: Body, time: number): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy)
  const ux = dx / distance
  const uy = dy / distance
  const heat = 1 - (distance / (a.r + b.r) - 1) / 0.32
  const from = { x: a.x + ux * a.r * 0.82, y: a.y + uy * a.r * 0.82 }
  const length = distance - (a.r + b.r) * 0.82
  const tick = Math.floor(time * 26)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  for (const [color, width, seed] of [
    ["#ff7a1a", 6, 0],
    ["#fff27a", 3, 0],
    ["#ffffff", 1.6, 5],
  ] as const) {
    ctx.beginPath()
    for (let index = 0; index <= 6; index += 1) {
      const along = (length * index) / 6
      const noise = Math.sin((tick + seed) * 12.9 + index * 78.2) * (index % 6 === 0 ? 0 : 1)
      const across = noise * (4 + heat * 5)
      ctx.lineTo(from.x + ux * along - uy * across, from.y + uy * along + ux * across)
    }
    ctx.strokeStyle = color
    ctx.lineWidth = width * (0.7 + heat * 0.5)
    ctx.stroke()
  }
  const middle = { x: from.x + ux * length * 0.5, y: from.y + uy * length * 0.5 }
  ctx.strokeStyle = "#fff27a"
  ctx.lineWidth = 2
  for (let index = 0; index < 6; index += 1) {
    const angle = index * 1.05 + tick * 1.7
    const reach = 9 + ((tick * 7 + index * 5) % 9) * (0.6 + heat)
    ctx.beginPath()
    ctx.moveTo(middle.x + Math.cos(angle) * 5, middle.y + Math.sin(angle) * 5)
    ctx.lineTo(middle.x + Math.cos(angle) * reach, middle.y + Math.sin(angle) * reach)
    ctx.stroke()
  }
}

function drawBodies(ctx: Ctx, world: World, fx: Fx, dt: number, over?: DrawOver): void {
  const pairs = nearMisses(world)
  const partners = new Map(pairs.flatMap(([a, b]) => [[a.id, b] as const, [b.id, a] as const]))

  for (const body of world.bodies.toSorted((a, b) => a.r - b.r)) {
    const partner = partners.get(body.id)
    const overflowing = isOverflowing(body, world.vessel)
    const time = fx.time + body.id * 0.73
    const jitter = Math.sin(fx.time * 46 + body.id) * 0.16
    const look: Look = {
      gaze: partner
        ? { x: partner.x - body.x + jitter * body.r * 2, y: partner.y - body.y + jitter * body.r }
        : { x: Math.sin(time * 0.9) * 0.5, y: 0.3 },
      mood: overflowing ? "panic" : partner || body.fuse !== null ? "eager" : "calm",
      blink: !partner && time % 3.7 < 0.13,
      stretch: stretchOf(body, dt),
      time: fx.time,
    }
    const x = body.x + (body.shake > 0 ? Math.sin(body.shake * 62) * body.shake * 14 : 0)
    if (body.fuse !== null) {
      ctx.globalAlpha = 0.6
      ctx.fillStyle = "#fff7c2"
      ctx.beginPath()
      ctx.arc(x, body.y, body.r * (1.12 + 0.1 * Math.sin(fx.time * 60)), 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    drawCreature(ctx, body.stage, x, body.y, body.r, look)
    if (body.star) drawHalo(ctx, x, body.y, body.r, fx.time)
    if (overflowing) drawDangerArc(ctx, body, x, world.danger / OVERFLOW_LIMIT_S, fx.time)
    over?.(body, x)
  }
  for (const [a, b] of pairs) drawTension(ctx, a, b, fx.time)
}

/** Rings that show where the first move works best. */
export function drawInviteRing(ctx: Ctx, body: Body, beat: number): void {
  ctx.globalAlpha = 1 - beat
  ctx.strokeStyle = "#ffffff"
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(body.x, body.y, body.r + 4 + beat * 24, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 1
}

type StackScene = {
  view: View
  world: World
  theme: Theme
  fx: Fx
  dt: number
  over?: DrawOver
  /** Draw in field coordinates between the creatures and the effects. */
  front: () => void
}

export function drawStackScene(ctx: Ctx, scene: StackScene): void {
  const { view, world, theme, fx, dt } = scene
  drawBackdrop(ctx, view, theme, fx.time)
  ctx.save()
  ctx.translate(view.left, view.top)
  ctx.scale(view.scale, view.scale)
  drawVessel(ctx, world, theme)
  drawFeverRim(ctx, world, fx.time)
  drawContactShadows(ctx, world)
  drawLine(ctx, world, fx.time)
  if (!world.over) drawSupply(ctx, world, fx.time)
  drawBodies(ctx, world, fx, dt, scene.over)
  scene.front()
  drawGauges(ctx, world, fx.time)
  drawFx(ctx, fx)
  ctx.restore()
}
