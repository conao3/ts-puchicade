import { INK } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import type { Vec, View } from "../shared/view.ts"
import { colorOf } from "../stack/creature.ts"
import { drawInviteRing, drawStackScene } from "../stack/scene.ts"
import type { Theme } from "../stack/scene.ts"
import { BLADE_REGEN_S, MAX_BLADES } from "../stack/world.ts"
import type { Body, World } from "../stack/world.ts"
import { BLADE_KEY_ID, previewShots } from "./rules.ts"

type Ctx = CanvasRenderingContext2D
export type Aim = { id: number | null; from: Vec; to: Vec }

const THEME: Theme = {
  sky: "#ffd9a8",
  deep: "#ff9fb2",
  blob: "#ffe9c4",
  inside: "#2f2459",
  low: "#1d1640",
  wall: "#fff6e3",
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
  for (const { from, to, hit } of previewShots(world, target.id, { x: dx, y: dy })) {
    const partner = world.bodies.find(({ id }) => id === hit)
    drawArrow(ctx, from, to, partner ? "#fff27a" : "#ffffff")
    if (!partner) continue
    ctx.strokeStyle = "#fff27a"
    ctx.lineWidth = 5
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
    const ready = index < world.blades
    ctx.fillStyle = ready ? "rgb(255 246 227 / 0.96)" : "rgb(29 22 64 / 0.65)"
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
  drawStackScene(ctx, { view, world, theme: THEME, fx, dt, front })
}
