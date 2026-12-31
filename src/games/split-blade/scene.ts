import { INK } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import type { Vec, View } from "../shared/view.ts"
import { colorOf } from "../stack/creature.ts"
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

function drawArrow(ctx: Ctx, from: Vec, to: Vec, color: string): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const tip = 13
  const neck = { x: to.x - Math.cos(angle) * tip, y: to.y - Math.sin(angle) * tip }
  for (const [ink, width] of [
    [INK, 9],
    [color, 5],
  ] as const) {
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(neck.x, neck.y)
    ctx.stroke()
    ctx.lineWidth = width - 4
    ctx.beginPath()
    ctx.moveTo(to.x, to.y)
    ctx.lineTo(neck.x - Math.sin(angle) * 9, neck.y + Math.cos(angle) * 9)
    ctx.lineTo(neck.x + Math.sin(angle) * 9, neck.y - Math.cos(angle) * 9)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
}

/** Where the second head of a double arrow points. */
const pointAhead = (from: Vec, to: Vec): Vec => {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  return {
    x: to.x + ((to.x - from.x) / length) * 13,
    y: to.y + ((to.y - from.y) / length) * 13,
  }
}

function drawAim(ctx: Ctx, world: World, aim: Aim, minDrag: number, time: number): void {
  const target = world.bodies.find(({ id }) => id === aim.id)
  if (!target) return
  ctx.strokeStyle = "#ffffff"
  ctx.lineWidth = 4
  ctx.setLineDash([10, 7])
  ctx.lineDashOffset = -time * 60
  ctx.beginPath()
  ctx.arc(target.x, target.y, target.r + 5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  const dx = aim.to.x - aim.from.x
  const dy = aim.to.y - aim.from.y
  const length = Math.hypot(dx, dy)
  if (length < minDrag) return
  const shots = previewShots(world, target.id, { x: dx, y: dy })
  const double = isDoubleLock(shots)
  const gold = double ? (Math.sin(time * 16) > 0 ? "#ffffff" : GOLD) : "#fff27a"
  for (const { from, to, hit } of shots) {
    const partner = world.bodies.find(({ id }) => id === hit)
    // A second head marks a cut where both halves have a match.
    if (double) drawArrow(ctx, from, pointAhead(from, to), gold)
    drawArrow(ctx, from, to, partner ? gold : "#ffffff")
    if (!partner) continue
    ctx.strokeStyle = gold
    ctx.lineWidth = double ? 7 : 5
    ctx.beginPath()
    ctx.arc(partner.x, partner.y, partner.r + 4 + Math.sin(time * 14) * 2, 0, Math.PI * 2)
    ctx.stroke()
  }
  const reach = (target.r + 22) / length
  for (const [ink, width] of [
    [INK, 9],
    ["#ffffff", 4.5],
  ] as const) {
    ctx.strokeStyle = ink
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(target.x - dx * reach, target.y - dy * reach)
    ctx.lineTo(target.x + dx * reach, target.y + dy * reach)
    ctx.stroke()
  }
}

function drawBlades(ctx: Ctx, world: World): void {
  for (let index = 0; index < MAX_BLADES; index += 1) {
    const x = 24 + index * 24
    const y = 42
    const free = world.feverLeft > 0
    const ready = free || index < world.blades
    ctx.fillStyle = free ? GOLD : ready ? "rgb(255 246 227 / 0.96)" : "rgb(29 22 64 / 0.65)"
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(x, y, 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (ready) {
      ctx.strokeStyle = "#ff6b4a"
      ctx.lineWidth = 2.8
      ctx.beginPath()
      ctx.moveTo(x - 4.5, y + 4.5)
      ctx.lineTo(x + 4.5, y - 4.5)
      ctx.stroke()
    } else if (index === world.blades) {
      const progress = Math.min(1, world.bladeRegen / BLADE_REGEN_S)
      ctx.strokeStyle = "#fff27a"
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.arc(x, y, 10, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2)
      ctx.stroke()
    }
  }
}

/** A finger that cuts through the key creature. */
function drawInvite(ctx: Ctx, body: Body, time: number): void {
  const beat = (time * 0.9) % 1
  drawInviteRing(ctx, body, beat)
  const at = Math.min(1, beat * 1.7)
  const top = body.y - body.r - 26
  const x = body.x + 7 - 14 * at
  const y = top + (body.r * 2 + 40) * at
  ctx.globalAlpha = beat < 0.85 ? 1 : (1 - beat) / 0.15
  ctx.strokeStyle = "#ffffff"
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.moveTo(body.x + 7, top)
  ctx.lineTo(x, y)
  ctx.stroke()
  ctx.fillStyle = colorOf(3)
  ctx.beginPath()
  ctx.arc(x, y, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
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
    drawBlades(ctx, world)
    if (aim) drawAim(ctx, world, aim, minDragPx / view.scale, fx.time)
    const key = invite && !aim && world.bodies.find(({ id }) => id === BLADE_KEY_ID)
    if (key) drawInvite(ctx, key, fx.time)
  }
  /** A cut while this ring shows is perfect. */
  const over: DrawOver = (body, x) => {
    if (body.stage < 2 || body.fuse !== null || !isGlinting(body)) return
    for (const [color, width] of [
      [GOLD, 8],
      ["#ffffff", 3.5],
    ] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(x, body.y, body.r + 4, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  drawStackScene(ctx, { view, world, theme: THEME, fx, dt, over, front })
}
