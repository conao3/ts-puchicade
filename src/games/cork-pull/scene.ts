import { INK } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import type { View } from "../shared/view.ts"
import { drawCreature } from "../stack/creature.ts"
import { drawHalo, drawInviteRing, drawStackScene } from "../stack/scene.ts"
import type { DrawOver, Theme } from "../stack/scene.ts"
import { SPAWN_Y, clampX, radiusOf } from "../stack/world.ts"
import bgUrl from "./bg.webp"
import { PLUG_KEY_ID, POCKET, PULL_MAX_STAGE, canPull, dropMatch, keyCorks } from "./rules.ts"
import type { Plug } from "./rules.ts"

type Ctx = CanvasRenderingContext2D
/** A pulled creature on its way to the pocket. */
export type Flight = { stage: number; x: number; y: number; r: number; life: number }
export const FLIGHT_S = 0.16

const THEME: Theme = {
  sky: "#bdf0dc",
  deep: "#6fcfd6",
  blob: "#dcfaea",
  inside: "#143f4d",
  low: "#0c2733",
  wall: "#fff6e3",
  backdrop: loadSprite(bgUrl),
}

type CorkScene = {
  view: View
  plug: Plug
  dropX: number | null
  flight: Flight | null
  /** True until the first pull. */
  invite: boolean
}

function drawPocket(ctx: Ctx, { plug, dropX, flight }: CorkScene, time: number): void {
  const { pocket, world } = plug
  const { x, y, r } = POCKET
  ctx.fillStyle = "rgb(255 246 227 / 0.96)"
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  if (pocket === null) {
    ctx.strokeStyle = "#b8a98c"
    ctx.lineWidth = 3
    ctx.setLineDash([6, 6])
    ctx.beginPath()
    ctx.arc(x, y, r - 9, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    return
  }
  if (dropX !== null) {
    const at = clampX(pocket, dropX)
    const size = radiusOf(pocket)
    const match = dropMatch(world, pocket, dropX)
    ctx.fillStyle = match ? "rgb(255 216 61 / 0.42)" : "rgb(255 255 255 / 0.3)"
    ctx.fillRect(at - size, SPAWN_Y, size * 2, world.vessel.floorY - SPAWN_Y - 14)
    if (match) {
      ctx.strokeStyle = GOLD
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(match.x, match.y, match.r + 5 + Math.sin(time * 14) * 2, 0, Math.PI * 2)
      ctx.stroke()
    }
    drawCreature(ctx, pocket, at, world.vessel.lineY - 30, size, { gaze: { x: 0, y: 1 } })
    if (plug.pocketStar) drawHalo(ctx, at, world.vessel.lineY - 30, size, time)
    return
  }
  if (flight) return
  const bob = Math.sin(time * 5) * 1.5
  const size = Math.min(radiusOf(pocket), r - 3)
  drawCreature(ctx, pocket, x, y + bob, size, { gaze: { x: 0, y: 1 } })
  if (plug.pocketStar) drawHalo(ctx, x, y + bob, size, time)
}

export function drawCorkScene(ctx: Ctx, scene: CorkScene, fx: Fx, dt: number): void {
  const { view, plug, flight, invite } = scene
  const { world, pocket } = plug
  const keys = pocket === null ? keyCorks(world) : new Set<number>()
  const over: DrawOver = (body, x) => {
    if (!canPull(body, world)) return
    const circle = (color: string, width: number, reach: number) => {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(x, body.y, body.r + reach, 0, Math.PI * 2)
      ctx.stroke()
    }
    const alpha = pocket === null ? 0.95 : 0.35
    if (body.stage > PULL_MAX_STAGE) circle(`rgb(255 216 61 / ${alpha})`, 6, 3.5)
    circle(`rgb(255 255 255 / ${alpha})`, 2.5, 2.5)
    if (keys.has(body.id)) circle(GOLD, 3.5, 5.5)
  }
  const front = () => {
    drawPocket(ctx, scene, fx.time)
    const key = invite && world.bodies.find(({ id }) => id === PLUG_KEY_ID)
    if (key) drawInviteRing(ctx, key, (fx.time * 0.9) % 1)
    if (!flight) return
    const t = 1 - flight.life / FLIGHT_S
    const x = flight.x + (POCKET.x - flight.x) * t
    const y = flight.y + (POCKET.y - flight.y) * t
    drawCreature(ctx, flight.stage, x, y, flight.r, { stretch: 0.25 })
  }
  drawStackScene(ctx, { view, world, theme: THEME, fx, dt, over, front })
}
