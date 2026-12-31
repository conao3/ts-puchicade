import type { Fx } from "../shared/fx.ts"
import {
  PLUM,
  additive,
  bladeWidth,
  drawAura,
  drawChevron,
  drawGlow,
  drawLightArc,
  drawLightRing,
  fade,
  tailWidth,
  traceRibbon,
  traceRays,
} from "../shared/glow.ts"
import { GOLD, drawSparkle } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import type { Vec, View } from "../shared/view.ts"
import { drawInviteRing, drawStackScene } from "../stack/scene.ts"
import type { DrawOver, Theme } from "../stack/scene.ts"
import { BLADE_REGEN_S, MAX_BLADES } from "../stack/world.ts"
import type { Body, World } from "../stack/world.ts"
import bgUrl from "./bg.webp"
import { BLADE_KEY_ID, isDoubleLock, isGlinting, previewShots } from "./rules.ts"

type Ctx = CanvasRenderingContext2D
export type Aim = { id: number | null; from: Vec; to: Vec }

const THEME: Theme = {
  sky: "#ffd9a8",
  deep: "#ff9fb2",
  blob: "#ffe9c4",
  inside: "#2f2459",
  low: "#1d1640",
  wall: "#fff6e3",
  backdrop: loadSprite(bgUrl),
}

/** Points on a straight line, for a ribbon. */
const between = (from: Vec, to: Vec): Vec[] =>
  Array.from({ length: 13 }, (_, index) => ({
    x: from.x + ((to.x - from.x) * index) / 12,
    y: from.y + ((to.y - from.y) * index) / 12,
  }))

/** The way of one half: a beam that gets wider, with arrowheads that run to its end. */
function drawShot(
  ctx: Ctx,
  from: Vec,
  to: Vec,
  color: string,
  double: boolean,
  time: number,
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const points = between(from, {
    x: to.x - Math.cos(angle) * 9,
    y: to.y - Math.sin(angle) * 9,
  })
  const light = (alpha: number) => {
    const fill = ctx.createLinearGradient(from.x, from.y, to.x, to.y)
    fill.addColorStop(0, fade(color, 0))
    fill.addColorStop(0.35, fade(color, alpha * 0.7))
    fill.addColorStop(1, fade(color, alpha))
    return fill
  }
  traceRibbon(ctx, points, tailWidth(11))
  ctx.fillStyle = fade(PLUM, 0.55)
  ctx.fill()
  additive(ctx, () => {
    ctx.fillStyle = light(0.34)
    traceRibbon(ctx, points, tailWidth(22))
    ctx.fill()
  })
  ctx.fillStyle = light(1)
  traceRibbon(ctx, points, tailWidth(7))
  ctx.fill()
  ctx.fillStyle = "#ffffff"
  traceRibbon(ctx, points, tailWidth(2.4))
  ctx.fill()

  const ahead = (reach: number): Vec => ({
    x: to.x + Math.cos(angle) * reach,
    y: to.y + Math.sin(angle) * reach,
  })
  // Small arrowheads run along the beam and melt into the big one.
  const run = (time * 2.2) % 1
  drawChevron(ctx, ahead(-length * 0.62 * (1 - run) - 8), angle, 9, color, Math.sin(run * Math.PI))
  if (!double) {
    drawChevron(ctx, to, angle, 15, color)
    return
  }
  const beat = 0.5 + Math.sin(time * 14) * 0.5
  additive(ctx, () => {
    drawGlow(ctx, ahead(2), 34 + beat * 8, GOLD, 0.6)
    ctx.save()
    ctx.translate(ahead(2).x, ahead(2).y)
    ctx.rotate(time * 1.8)
    traceRays(ctx, 34 + beat * 12, 6, 9)
    ctx.fillStyle = fade(GOLD, 0.75)
    ctx.fill()
    ctx.restore()
  })
  // A second head marks a cut where both halves have a match.
  drawChevron(ctx, ahead(12 + beat * 2), angle, 16, color)
  drawChevron(ctx, ahead(beat * 2), angle, 16, color)
}

/** Four corners of light that close in on the target. */
function drawReticle(ctx: Ctx, target: Body, time: number): void {
  const r = target.r + 6 + Math.sin(time * 9) * 1.5
  additive(ctx, () => drawAura(ctx, target, target.r, 13, "#fff0c0", 0.4))
  ctx.save()
  ctx.translate(target.x, target.y)
  ctx.rotate(time * 0.9)
  ctx.lineCap = "round"
  for (const [style, width] of [
    [fade(PLUM, 0.7), 6.5],
    ["#ffffff", 3.2],
  ] as const) {
    ctx.strokeStyle = style
    ctx.lineWidth = width
    for (let index = 0; index < 4; index += 1) {
      const middle = (index * Math.PI) / 2
      ctx.beginPath()
      ctx.arc(0, 0, r, middle - 0.36, middle + 0.36)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** The line of the cut, thin at both ends, with a glint that runs along it. */
function drawEdge(ctx: Ctx, target: Body, dir: Vec, time: number): void {
  const reach = target.r + 28
  const at = (along: number): Vec => ({
    x: target.x + dir.x * reach * along,
    y: target.y + dir.y * reach * along,
  })
  const points = between(at(-1), at(1))
  traceRibbon(ctx, points, bladeWidth(8))
  ctx.fillStyle = fade(PLUM, 0.75)
  ctx.fill()
  additive(ctx, () => {
    traceRibbon(ctx, points, bladeWidth(16))
    ctx.fillStyle = "rgb(150 225 255 / 0.4)"
    ctx.fill()
  })
  traceRibbon(ctx, points, bladeWidth(4.2))
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  const run = (time * 1.5) % 1
  const glint = at(run * 1.7 - 0.85)
  additive(ctx, () => drawGlow(ctx, glint, 14, "#bdefff", Math.sin(run * Math.PI)))
  drawSparkle(ctx, glint, 9 * Math.sin(run * Math.PI), 0, "#dff7ff")
}

function drawAim(ctx: Ctx, world: World, aim: Aim, minDrag: number, time: number): void {
  const target = world.bodies.find(({ id }) => id === aim.id)
  if (!target) return
  drawReticle(ctx, target, time)
  const dx = aim.to.x - aim.from.x
  const dy = aim.to.y - aim.from.y
  const length = Math.hypot(dx, dy)
  if (length < minDrag || length === 0) return
  const shots = previewShots(world, target.id, { x: dx, y: dy })
  const double = isDoubleLock(shots)
  const gold = double ? GOLD : "#fff27a"
  const pulse = 0.5 + Math.sin(time * 14) * 0.5
  for (const { from, to, hit } of shots) {
    const partner = world.bodies.find(({ id }) => id === hit)
    if (partner) {
      const reach = (double ? 20 : 13) + pulse * 7
      additive(ctx, () => drawAura(ctx, partner, partner.r, reach, gold, 0.35 + pulse * 0.25))
      drawLightRing(ctx, partner, partner.r + 3 + pulse * 2, double ? 3.4 : 2.4, gold, 1)
    }
    drawShot(ctx, from, to, partner ? gold : "#ffffff", double, time)
  }
  drawEdge(ctx, target, { x: dx / length, y: dy / length }, time)
}

/** A crisp crescent slash blade silhouette around the origin. */
function traceBladeShape(ctx: Ctx, r: number): void {
  ctx.beginPath()
  ctx.moveTo(-r * 0.88, r * 0.58)
  ctx.bezierCurveTo(-r * 0.2, r * 0.84, r * 0.82, r * 0.38, r * 0.72, -r * 0.62)
  ctx.bezierCurveTo(r * 0.28, -r * 0.12, -r * 0.18, r * 0.16, -r * 0.88, r * 0.58)
  ctx.closePath()
}

/** One crescent blade of stock, with a gold recharge fill while it returns. */
function drawBladeIcon(
  ctx: Ctx,
  x: number,
  y: number,
  ready: boolean,
  free: boolean,
  time: number,
  progress: number | null,
): void {
  ctx.save()
  ctx.translate(x, y)
  if (free) {
    const pulse = 0.5 + Math.sin(time * 8) * 0.5
    additive(ctx, () => drawGlow(ctx, { x: 0, y: 0 }, 17 + pulse * 3, GOLD, 0.62 + pulse * 0.22))
  }
  traceBladeShape(ctx, 10)
  if (ready) {
    const steel = ctx.createLinearGradient(-8, 8, 8, -8)
    steel.addColorStop(0, "#7ee6ff")
    steel.addColorStop(0.4, "#d9faff")
    steel.addColorStop(0.66, "#ffffff")
    steel.addColorStop(1, "#4fc4ef")
    ctx.fillStyle = steel
    ctx.fill()
    if (free) {
      additive(ctx, () => {
        const gold = ctx.createLinearGradient(-7, 7, 7, -7)
        gold.addColorStop(0, "rgb(255 214 90 / 0)")
        gold.addColorStop(0.55, "rgb(255 226 120 / 0.55)")
        gold.addColorStop(1, "rgb(255 246 190 / 0)")
        ctx.fillStyle = gold
        traceBladeShape(ctx, 10)
        ctx.fill()
      })
    }
    ctx.strokeStyle = PLUM
    ctx.lineWidth = 2.2
    ctx.lineJoin = "round"
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-4.4, 2.6)
    ctx.quadraticCurveTo(2.8, 2.2, 5.2, -4.4)
    ctx.strokeStyle = "rgb(255 255 255 / 0.9)"
    ctx.lineWidth = 1.1
    ctx.lineCap = "round"
    ctx.stroke()
  } else {
    ctx.fillStyle = "rgb(36 19 56 / 0.45)"
    ctx.fill()
    ctx.strokeStyle = progress === null ? fade(PLUM, 0.85) : PLUM
    ctx.lineWidth = 2
    ctx.lineJoin = "round"
    ctx.stroke()
    if (progress === null) {
      ctx.restore()
      return
    }
    const clamped = Math.max(0, Math.min(1, progress))
    if (clamped > 0) {
      ctx.save()
      traceBladeShape(ctx, 10)
      ctx.clip()
      const fill = ctx.createLinearGradient(0, 8, 0, -8)
      fill.addColorStop(0, "#ffb52b")
      fill.addColorStop(0.55, "#ffd83d")
      fill.addColorStop(1, "#fff27a")
      ctx.fillStyle = fill
      const height = 20 * clamped
      ctx.fillRect(-12, 8 - height, 24, height)
      ctx.restore()
      const pulse = 0.7 + Math.sin(time * 10) * 0.3
      additive(ctx, () =>
        drawGlow(ctx, { x: -1, y: 7 - 16 * clamped }, 7, "#fff3b8", pulse * clamped),
      )
    }
    traceBladeShape(ctx, 10)
    ctx.strokeStyle = fade(GOLD, 0.4 + 0.55 * clamped)
    ctx.lineWidth = 1.8
    ctx.lineJoin = "round"
    ctx.stroke()
  }
  ctx.restore()
}

function drawBlades(ctx: Ctx, world: World, time: number): void {
  const free = world.feverLeft > 0
  for (let index = 0; index < MAX_BLADES; index += 1) {
    const at = { x: 18 + index * 22, y: -11 }
    const ready = free || index < world.blades
    const progress =
      !ready && index === world.blades ? Math.min(1, world.bladeRegen / BLADE_REGEN_S) : null
    drawBladeIcon(ctx, at.x, at.y, ready, free, time, progress)
  }
}

/** A swipe of light that cuts through the key creature. */
function drawInvite(ctx: Ctx, body: Body, time: number): void {
  const beat = (time * 0.9) % 1
  drawInviteRing(ctx, body, beat)
  const head = 1 - (1 - Math.min(1, beat * 1.7)) ** 2
  const tail = Math.max(0, beat * 1.5 - 0.5)
  const top = body.y - body.r - 26
  const spot = (along: number): Vec => ({
    x: body.x + 9 - 18 * along + Math.sin(along * Math.PI) * 7,
    y: top + (body.r * 2 + 46) * along,
  })
  const points = Array.from({ length: 15 }, (_, index) => spot(tail + (head - tail) * (index / 14)))
  ctx.save()
  ctx.globalAlpha = beat < 0.8 ? 1 : (1 - beat) / 0.2
  traceRibbon(ctx, points, tailWidth(12))
  ctx.fillStyle = fade(PLUM, 0.5)
  ctx.fill()
  additive(ctx, () => {
    traceRibbon(ctx, points, tailWidth(22))
    ctx.fillStyle = "rgb(255 190 110 / 0.4)"
    ctx.fill()
  })
  traceRibbon(ctx, points, tailWidth(8))
  ctx.fillStyle = "#fff3cf"
  ctx.fill()
  const tip = spot(head)
  additive(ctx, () => drawGlow(ctx, tip, 24, "#ffd27a", 0.9))
  drawSparkle(ctx, tip, 14, time * 3, GOLD)
  ctx.restore()
}

/** A cut while this light shows is perfect. */
function drawGlint(ctx: Ctx, body: Body, x: number, time: number): void {
  const at = { x, y: body.y }
  const pulse = 0.5 + Math.sin(time * 26) * 0.5
  additive(ctx, () => {
    drawAura(ctx, at, body.r, body.r * 0.4 + 12, GOLD, 0.85 + pulse * 0.15)
    const shine = ctx.createLinearGradient(x - body.r, at.y - body.r, x + body.r, at.y + body.r)
    shine.addColorStop(0.1, "rgb(255 230 130 / 0)")
    shine.addColorStop(0.42, "rgb(255 240 180 / 0.4)")
    shine.addColorStop(0.6, "rgb(255 230 130 / 0)")
    ctx.fillStyle = shine
    ctx.beginPath()
    ctx.arc(x, at.y, body.r * 0.96, 0, Math.PI * 2)
    ctx.fill()
  })
  drawLightArc(ctx, at, body.r + 2, -Math.PI * 0.95, Math.PI * 0.72, 4.5, GOLD)
  const rim = { x: x + body.r * 0.7, y: at.y - body.r * 0.7 }
  additive(ctx, () => drawGlow(ctx, rim, 26, "#fff3b8", 1))
  drawSparkle(ctx, rim, 15 + pulse * 4, time * 5, GOLD)
}

type BladeScene = {
  view: View
  world: World
  aim: Aim | null
  /** True until the first cut. */
  invite: boolean
  minDragPx: number
}

export function drawBladeScene(ctx: Ctx, scene: BladeScene, fx: Fx, dt: number): void {
  const { view, world, aim, invite, minDragPx } = scene
  const front = () => {
    drawBlades(ctx, world, fx.time)
    if (aim) drawAim(ctx, world, aim, minDragPx / view.scale, fx.time)
    const key = invite && !aim && world.bodies.find(({ id }) => id === BLADE_KEY_ID)
    if (key) drawInvite(ctx, key, fx.time)
  }
  const over: DrawOver = (body, x) => {
    if (body.stage >= 2 && body.fuse === null && isGlinting(body)) drawGlint(ctx, body, x, fx.time)
  }
  drawStackScene(ctx, { view, world, theme: THEME, fx, dt, over, front })
}
