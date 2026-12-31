import { INK, drawFx } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import {
  PLUM,
  additive,
  drawAura,
  drawGlow,
  drawLightArc,
  drawLightRing,
  fade,
  traceRibbon,
} from "../shared/glow.ts"
import { GOLD, drawSparkle, drawSpikeGauge, drawStreakGauge } from "../shared/marks.ts"
import { cachedLayer } from "../shared/sprites.ts"
import type { Sprite } from "../shared/sprites.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec, View } from "../shared/view.ts"
import { drawCreature } from "./creature.ts"
import type { Look } from "./creature.ts"
import { FEVER_S, OVERFLOW_LIMIT_S, SPAWN_Y, isOverflowing, nearMisses, radiusOf } from "./world.ts"
import type { Body, Vessel, World } from "./world.ts"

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

/** How far the shadow of the vessel falls. */
const SHADOW_DROP = 8
/** How far the wall and its reflection reach from the outline, to both sides. */
const WALL_REACH = 12
/** How far the open top blends the vessel fill into the sky, in field units. */
const OPEN_FADE = 28
/** How far the top of the interior clip reaches above the open rim. */
const CLIP_TOP = -240

/** Places a layer that covers the whole canvas. */
const SCREEN = { scale: 1, left: 0, top: 0 }

const wobbles = new WeakMap<Body, Wobble>()
const backdropCache = cachedLayer()
const vesselBackCache = cachedLayer()
const vesselRimCache = cachedLayer()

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

function paintBackdrop(ctx: Ctx, view: View, theme: Theme, picture: HTMLImageElement | null): void {
  const sky = ctx.createLinearGradient(0, 0, 0, view.height)
  sky.addColorStop(0, theme.sky)
  sky.addColorStop(1, theme.deep)
  ctx.fillStyle = sky
  // One px more covers the last column of a canvas with a size that is not whole.
  ctx.fillRect(0, 0, view.width + 1, view.height + 1)
  if (!picture) return
  const scale = Math.max(view.width / picture.naturalWidth, view.height / picture.naturalHeight)
  const width = picture.naturalWidth * scale
  const height = picture.naturalHeight * scale
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(picture, (view.width - width) / 2, (view.height - height) / 2, width, height)
}

function drawBackdrop(ctx: Ctx, view: View, theme: Theme, time: number): void {
  const picture = theme.backdrop?.() ?? null
  const key = `${view.width}x${view.height}:${theme.sky}:${theme.deep}:${picture ? picture.src : ""}`
  const box = { x: 0, y: 0, width: view.width, height: view.height }
  const paint = (layer: Ctx) => paintBackdrop(layer, view, theme, picture)
  if (!backdropCache(ctx, key, SCREEN, box, paint)) paint(ctx)
  // Soft lights that rise slowly, and fade at the ends of their way.
  const vesselLeft = view.left + 12
  const vesselRight = view.left + WIDTH * view.scale - 12
  for (let index = 0; index < 10; index += 1) {
    const r = picture ? 9 + ((index * 19) % 24) : 26 + ((index * 37) % 50)
    const way = (index * 0.391 + 0.2 + time * (0.012 + (index % 4) * 0.005)) % 1
    const x = ((index * 0.137 + 0.04) % 1) * view.width + Math.sin(time * 0.4 + index * 2) * 12
    if (x - r > vesselLeft && x + r < vesselRight) continue
    const y = view.height + r - way * (view.height + r * 2)
    drawGlow(ctx, { x, y }, r, theme.blob, Math.sin(way * Math.PI) * (picture ? 0.75 : 0.5))
  }
}

function traceVessel(ctx: Ctx, points: readonly Vec[]): void {
  ctx.beginPath()
  const [first] = points
  ctx.moveTo(first!.x, first!.y)
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y)
}

/** Soft drop shadow, interior fill, sheen and the glass lip behind the slimes. */
function paintVesselBack(ctx: Ctx, world: World, theme: Theme): void {
  const { outline, floorY } = world.vessel
  // Soft drop shadow grounding the crystal vessel against the backdrop.
  ctx.save()
  ctx.translate(0, SHADOW_DROP)
  traceVessel(ctx, outline)
  ctx.closePath()
  ctx.fillStyle = "rgb(14 8 34 / 0.24)"
  ctx.fill()
  ctx.restore()

  // The fill starts nearly clear at the open rim so it blends into the sky.
  const fadeEnd = Math.min(1, OPEN_FADE / floorY)
  const fill = ctx.createLinearGradient(0, 0, 0, floorY)
  fill.addColorStop(0, fade(theme.inside, 0.14))
  fill.addColorStop(fadeEnd, fade(theme.inside, 0.92))
  fill.addColorStop(1, fade(theme.low, 0.92))
  ctx.save()
  traceVessel(ctx, outline)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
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

  const lip = ctx.createLinearGradient(0, 0, 0, OPEN_FADE + 10)
  lip.addColorStop(0, "rgb(255 255 255 / 0.16)")
  lip.addColorStop(1, "rgb(255 255 255 / 0)")
  ctx.fillStyle = lip
  ctx.fillRect(0, 0, WIDTH, OPEN_FADE + 10)

  // A subtle curved glass lip along the open rim.
  const rim = ctx.createLinearGradient(0, 0, WIDTH, 0)
  rim.addColorStop(0, "rgb(255 255 255 / 0)")
  rim.addColorStop(0.14, "rgb(255 255 255 / 0.34)")
  rim.addColorStop(0.5, "rgb(255 255 255 / 0.52)")
  rim.addColorStop(0.86, "rgb(255 255 255 / 0.34)")
  rim.addColorStop(1, "rgb(255 255 255 / 0)")
  ctx.strokeStyle = rim
  ctx.lineWidth = 2
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.moveTo(0, 0.5)
  ctx.quadraticCurveTo(WIDTH / 2, 8, WIDTH, 0.5)
  ctx.stroke()
  ctx.restore()
}

/** The crystal wall frame and inner glass highlight, drawn over the slimes. */
function paintVesselRim(ctx: Ctx, world: World, theme: Theme): void {
  const { outline } = world.vessel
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

/** The walls stand up straight from the open top to this height. */
const straightTo = ({ outline }: Vessel): number =>
  Math.min(...outline.filter(({ y }) => y > 0).map(({ y }) => y))

const shapeOf = ({ vessel }: World): string =>
  vessel.outline.map(({ x, y }) => `${x},${y}`).join(";")

function drawVesselBack(ctx: Ctx, world: World, theme: Theme, view: View): void {
  const key = `${shapeOf(world)}:${theme.inside}:${theme.low}`
  const box = { x: 0, y: -1, width: WIDTH, height: world.vessel.floorY + SHADOW_DROP + 2 }
  const paint = (layer: Ctx) => paintVesselBack(layer, world, theme)
  if (!vesselBackCache(ctx, key, view, box, paint)) paint(ctx)
}

function drawVesselRim(ctx: Ctx, world: World, theme: Theme, view: View): void {
  const { floorY } = world.vessel
  const box = {
    x: -WALL_REACH,
    y: -WALL_REACH,
    width: WIDTH + WALL_REACH * 2,
    height: floorY + WALL_REACH * 2,
  }
  // Below this, the rim crosses the whole width.
  const bend = straightTo(world.vessel) - WALL_REACH
  const wall = { y: box.y, width: WALL_REACH * 2, height: bend - box.y }
  const parts = [
    { ...wall, x: box.x },
    { ...wall, x: WIDTH - WALL_REACH },
    { x: box.x, y: bend, width: box.width, height: box.y + box.height - bend },
  ]
  const paint = (layer: Ctx) => paintVesselRim(layer, world, theme)
  if (!vesselRimCache(ctx, `${shapeOf(world)}:${theme.wall}`, view, box, paint, parts)) paint(ctx)
}

/** Clip to the vessel interior, keeping the open top so nothing shows above the rim. */
function clipInterior(ctx: Ctx, outline: readonly Vec[]): void {
  const [first] = outline
  const last = outline.at(-1)
  if (!first || !last) return
  ctx.beginPath()
  ctx.moveTo(first.x, CLIP_TOP)
  for (const { x, y } of outline) ctx.lineTo(x, y)
  ctx.lineTo(last.x, CLIP_TOP)
  ctx.closePath()
  ctx.clip()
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
  const ratio = Math.min(1, world.danger / OVERFLOW_LIMIT_S)
  const pulse = ratio > 0 ? 0.5 + Math.sin(time * 14) * 0.5 : 0
  additive(ctx, () => {
    if (ratio > 0) {
      const alarm = ctx.createLinearGradient(0, 0, 0, lineY + 120)
      alarm.addColorStop(0, `rgb(255 50 80 / ${0.1 + ratio * 0.26 + pulse * 0.06})`)
      alarm.addColorStop(1, "rgb(255 50 80 / 0)")
      ctx.fillStyle = alarm
      ctx.fillRect(0, 0, WIDTH, lineY + 120)
    }
    const reach = 11 + pulse * 7
    const band = ctx.createLinearGradient(0, lineY - reach, 0, lineY + reach)
    band.addColorStop(0, "rgb(255 60 92 / 0)")
    band.addColorStop(0.5, `rgb(255 60 92 / ${0.34 + pulse * 0.3})`)
    band.addColorStop(1, "rgb(255 60 92 / 0)")
    ctx.fillStyle = band
    ctx.fillRect(0, lineY - reach, WIDTH, reach * 2)
  })
  ctx.save()
  ctx.lineCap = "butt"
  ctx.setLineDash([12, 8])
  ctx.lineDashOffset = ratio > 0 ? -time * 40 : 0
  ctx.beginPath()
  ctx.moveTo(4, lineY)
  ctx.lineTo(WIDTH - 4, lineY)
  ctx.strokeStyle = "#ff5468"
  ctx.lineWidth = 3 + pulse
  ctx.stroke()
  ctx.strokeStyle = "rgb(255 222 226 / 0.9)"
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

const MOTES = 16

/** Golden light on the glass, and motes that rise inside while the fever lasts. */
function drawFeverRim(ctx: Ctx, world: World, time: number): void {
  if (world.feverLeft <= 0) return
  const { outline, floorY } = world.vessel
  const pulse = 0.5 + Math.sin(time * 7) * 0.5
  const power = Math.min(1, world.feverLeft / 0.6)
  ctx.save()
  ctx.lineJoin = "round"
  traceVessel(ctx, outline)
  additive(ctx, () => {
    ctx.strokeStyle = fade(GOLD, (0.25 + pulse * 0.2) * power)
    ctx.lineWidth = 10
    ctx.stroke()
  })
  ctx.strokeStyle = fade("#fff3b8", power)
  ctx.lineWidth = 2.2
  ctx.stroke()
  traceVessel(ctx, outline)
  ctx.closePath()
  ctx.clip()
  // Every side of the glass shines inward.
  additive(ctx, () => {
    const reach = 26 + pulse * 8
    for (const [index, to] of outline.entries()) {
      const from = outline[index - 1]
      if (!from) continue
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const x = ((to.y - from.y) / length) * reach
      const y = (-(to.x - from.x) / length) * reach
      const light = ctx.createLinearGradient(from.x, from.y, from.x + x, from.y + y)
      light.addColorStop(0, fade(GOLD, 0.6 * power))
      light.addColorStop(0.35, fade(GOLD, 0.24 * power))
      light.addColorStop(1, fade(GOLD, 0))
      ctx.fillStyle = light
      ctx.beginPath()
      // Go past the corners, where the clip cuts the rest.
      ctx.moveTo(from.x + y, from.y - x)
      ctx.lineTo(to.x - y, to.y + x)
      ctx.lineTo(to.x - y + x, to.y + x + y)
      ctx.lineTo(from.x + y + x, from.y - x + y)
      ctx.closePath()
      ctx.fill()
    }
  })
  for (let index = 0; index < MOTES; index += 1) {
    const way = (index * 0.618 + time * (0.16 + (index % 5) * 0.03)) % 1
    // Most of them stay near the walls.
    const inset = 8 + ((index * 53) % 11) * 7
    const x = (index % 2 === 0 ? inset : WIDTH - inset) + Math.sin(time * 1.4 + index) * 7
    const at = { x, y: floorY * (1 - way) }
    const alpha = Math.sin(way * Math.PI) * power
    if (index % 3 === 0) {
      ctx.globalAlpha = alpha
      drawSparkle(ctx, at, 4 + (index % 4), time + index, GOLD)
      ctx.globalAlpha = 1
    } else {
      additive(ctx, () => drawGlow(ctx, at, 6 + ((index * 7) % 9), GOLD, alpha * 0.8))
    }
  }
  ctx.restore()
}

/** The gauges at the top: time left of the fever, and of a chain of 2 or more. */
function drawGauges(ctx: Ctx, world: World, time: number): void {
  if (world.feverLeft > 0) drawSpikeGauge(ctx, world.feverLeft, FEVER_S, time)
  if (world.comboLeft <= 0 || world.chain < 2) return
  const color = world.chain >= 5 ? "#ff7a1f" : world.chain >= 3 ? "#ffae2b" : "#fff27a"
  drawStreakGauge(ctx, world.comboLeft / world.comboMax, color, time)
}

/** Golden light around a star creature, with two arcs and 4 sparkles that turn. */
export function drawHalo(ctx: Ctx, x: number, y: number, r: number, time: number): void {
  const at = { x, y }
  const pulse = 0.5 + Math.sin(time * 4) * 0.5
  additive(ctx, () => drawAura(ctx, at, r, r * 0.35 + 9 + pulse * 3, GOLD, 0.5 + pulse * 0.2))
  for (const side of [0, Math.PI]) {
    drawLightArc(ctx, at, r + 4, time * 2.2 + side, Math.PI * 0.72, 4.2, GOLD)
  }
  for (let index = 0; index < 4; index += 1) {
    const angle = -time * 1.3 + (index * Math.PI) / 2
    const reach = r + 7 + Math.sin(time * 3 + index * 2) * 3
    const spot = { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach }
    drawSparkle(ctx, spot, 6.5 + Math.sin(time * 7 + index * 1.7) * 2.5, time * 1.5, GOLD)
  }
}

/** Around a creature over the line, an arc that closes when the game ends. */
function drawDangerArc(ctx: Ctx, body: Body, x: number, ratio: number, time: number): void {
  const pulse = 0.5 + Math.sin(time * 16) * 0.5
  const at = { x, y: body.y }
  const r = body.r + 6
  ctx.strokeStyle = fade(PLUM, 0.55)
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(x, body.y, r, 0, Math.PI * 2)
  ctx.stroke()
  drawProgress(ctx, at, r, ratio, 3.6 + pulse, "#ff4a68")
}

/** An arc of light from the top that grows clockwise, with a bright head. */
function drawProgress(
  ctx: Ctx,
  at: Vec,
  r: number,
  ratio: number,
  width: number,
  color: string,
): void {
  if (ratio <= 0) return
  const end = -Math.PI / 2 + Math.min(1, ratio) * Math.PI * 2
  ctx.save()
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.arc(at.x, at.y, r, -Math.PI / 2, end)
  additive(ctx, () => {
    ctx.strokeStyle = fade(color, 0.32)
    ctx.lineWidth = width * 2.8
    ctx.stroke()
  })
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
  const head = { x: at.x + Math.cos(end) * r, y: at.y + Math.sin(end) * r }
  additive(ctx, () => drawGlow(ctx, head, width * 3, color, 1))
  ctx.fillStyle = "#ffffff"
  ctx.beginPath()
  ctx.arc(head.x, head.y, width * 0.75, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

const BEAM_LAYERS = 3

/** A beam of light that falls from a creature, and fades on its way down. */
export function drawBeam(
  ctx: Ctx,
  x: number,
  top: number,
  bottom: number,
  half: number,
  color: string,
  alpha: number,
): void {
  const light = ctx.createLinearGradient(0, top, 0, bottom)
  light.addColorStop(0, fade(color, 0))
  light.addColorStop(0.1, fade(color, alpha / BEAM_LAYERS))
  light.addColorStop(0.5, fade(color, (alpha * 0.5) / BEAM_LAYERS))
  light.addColorStop(1, fade(color, 0))
  additive(ctx, () => {
    ctx.fillStyle = light
    // Layers of different widths make the sides soft.
    for (let layer = 0; layer < BEAM_LAYERS; layer += 1) {
      const inner = 0.4 + (layer / BEAM_LAYERS) * 0.7
      const outer = inner * 1.14
      ctx.beginPath()
      ctx.moveTo(x - half * inner, top)
      ctx.lineTo(x + half * inner, top)
      ctx.lineTo(x + half * outer, bottom)
      ctx.lineTo(x - half * outer, bottom)
      ctx.closePath()
      ctx.fill()
    }
  })
}

/** The next creature, with a ring that fills until it falls. */
function drawSupply(ctx: Ctx, world: World, time: number): void {
  const { stage, x, left, interval, star } = world.supply
  const r = radiusOf(stage)
  const ready = Math.max(0, Math.min(1, 1 - left / interval))
  drawBeam(ctx, x, SPAWN_Y, world.vessel.floorY - 60, r, "#fff6e0", 0.1 + ready * 0.12)
  ctx.globalAlpha = 0.45 + ready * 0.55
  const size = r * (0.62 + ready * 0.38)
  drawCreature(ctx, stage, x, SPAWN_Y + Math.sin(time * 6) * 2, size, { gaze: { x: 0, y: 1 } })
  ctx.globalAlpha = 1
  const at = { x, y: SPAWN_Y }
  ctx.beginPath()
  ctx.arc(x, SPAWN_Y, r + 6, 0, Math.PI * 2)
  ctx.strokeStyle = "rgb(255 255 255 / 0.2)"
  ctx.lineWidth = 4.5
  ctx.stroke()
  drawProgress(ctx, at, r + 6, ready, 2.6, "#ffffff")
  if (star) drawHalo(ctx, x, SPAWN_Y, r + 5, time)
}

/** A bridge of light between a pair that is about to touch. */
function drawTension(ctx: Ctx, a: Body, b: Body, time: number): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy) || 1e-6
  const ux = dx / distance
  const uy = dy / distance
  const heat = Math.max(0, Math.min(1, 1 - (distance / (a.r + b.r) - 1) / 0.32))
  const from = { x: a.x + ux * a.r * 0.86, y: a.y + uy * a.r * 0.86 }
  const length = distance - (a.r + b.r) * 0.86
  const middle = { x: from.x + ux * length * 0.5, y: from.y + uy * length * 0.5 }
  const pulse = 0.5 + Math.sin(time * 11 + a.id) * 0.5
  const power = 0.65 + heat * 0.35
  additive(ctx, () => {
    drawGlow(ctx, middle, length * 0.6 + 13 + pulse * 4, "#ffae2b", 0.75 * power)
    for (const side of [1, -1]) {
      const bend = side * (5 + heat * 5) * (0.55 + 0.45 * Math.sin(time * 7 + side))
      const points = Array.from({ length: 13 }, (_, index) => {
        const along = index / 12
        const out = Math.sin(along * Math.PI) * bend + Math.sin(along * 9 - time * 16) * 0.9
        return {
          x: from.x + ux * length * along - uy * out,
          y: from.y + uy * length * along + ux * out,
        }
      })
      // The bridge is wide at both ends, where it holds on to the pair.
      const width = (scale: number) => (along: number) =>
        scale * power * (0.5 + 0.9 * (along * 2 - 1) ** 2)
      for (const [scale, color] of [
        [10, fade("#ff8a1f", 0.4)],
        [5.5, fade(GOLD, 0.8)],
        [2.4, "#ffffff"],
      ] as const) {
        traceRibbon(ctx, points, width(scale))
        ctx.fillStyle = color
        ctx.fill()
      }
    }
  })
  for (let index = 0; index < 3; index += 1) {
    const angle = time * 3.4 + (index * Math.PI * 2) / 3
    const across = Math.cos(angle) * (11 + heat * 3)
    const along = Math.sin(angle) * 5
    const at = {
      x: middle.x - uy * across + ux * along,
      y: middle.y + ux * across + uy * along,
    }
    drawSparkle(ctx, at, 4 + Math.sin(time * 9 + index * 2) * 1.5, time * 2, "#ffe873")
  }
}

function drawBodies(ctx: Ctx, world: World, fx: Fx, dt: number, over?: DrawOver): void {
  const pairs = nearMisses(world)
  const partners = new Map(pairs.flatMap(([a, b]) => [[a.id, b] as const, [b.id, a] as const]))
  const clipBody = () => clipInterior(ctx, world.vessel.outline)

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
      clip: clipBody,
    }
    const x = body.x + (body.shake > 0 ? Math.sin(body.shake * 62) * body.shake * 14 : 0)
    if (body.fuse !== null) {
      const reach = body.r * (0.45 + 0.12 * Math.sin(fx.time * 60))
      additive(ctx, () => drawAura(ctx, { x, y: body.y }, body.r, reach, "#fff0a0", 1))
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
  drawLightRing(ctx, body, body.r + 4 + beat * 24, 1 + 3 * (1 - beat), "#ffffff", 1 - beat)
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
  drawVesselBack(ctx, world, theme, view)
  drawFeverRim(ctx, world, fx.time)
  ctx.save()
  clipInterior(ctx, world.vessel.outline)
  drawContactShadows(ctx, world)
  ctx.restore()
  drawLine(ctx, world, fx.time)
  if (!world.over) drawSupply(ctx, world, fx.time)
  drawBodies(ctx, world, fx, dt, scene.over)
  drawVesselRim(ctx, world, theme, view)
  scene.front()
  drawGauges(ctx, world, fx.time)
  drawFx(ctx, fx)
  ctx.restore()
}
