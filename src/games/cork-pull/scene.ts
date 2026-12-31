import type { Fx } from "../shared/fx.ts"
import {
  PLUM,
  additive,
  bladeWidth,
  drawAura,
  drawChevron,
  drawGlow,
  drawLightRing,
  fade,
  tailWidth,
  traceRibbon,
} from "../shared/glow.ts"
import { GOLD, drawSparkle } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import type { Vec, View } from "../shared/view.ts"
import { colorOf, drawCreature } from "../stack/creature.ts"
import { drawBeam, drawHalo, drawInviteRing, drawStackScene } from "../stack/scene.ts"
import type { DrawOver, Theme } from "../stack/scene.ts"
import { SPAWN_Y, clampX, radiusOf } from "../stack/world.ts"
import type { Body } from "../stack/world.ts"
import bgUrl from "./bg.webp"
import { PLUG_KEY_ID, POCKET, PULL_MAX_STAGE, canPull, dropMatch, keyCorks } from "./rules.ts"
import type { Plug } from "./rules.ts"

type Ctx = CanvasRenderingContext2D
/** A pulled creature on its way to the pocket. */
export type Flight = { stage: number; x: number; y: number; r: number; life: number }
export const FLIGHT_S = 0.26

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
  /** Where the creature in the pocket would fall. */
  dropX: number | null
  /** The press that drops the creature is down. Without it, the aim only follows the mouse. */
  armed?: boolean
  flight: Flight | null
  /** True until the first pull. */
  invite: boolean
}

/** The round frame at the top, with a dent while it is empty. */
function drawSlot(ctx: Ctx, empty: boolean, time: number): void {
  const { x, y, r } = POCKET
  const face = ctx.createLinearGradient(0, y - r, 0, y + r)
  face.addColorStop(0, "#fffdf4")
  face.addColorStop(1, "#f2d9ae")
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = face
  ctx.fill()
  ctx.strokeStyle = PLUM
  ctx.lineWidth = 3
  ctx.stroke()
  const dent = ctx.createLinearGradient(0, y - r, 0, y + r)
  dent.addColorStop(0, "rgb(92 62 40 / 0.5)")
  dent.addColorStop(1, "rgb(255 236 200 / 0.5)")
  ctx.beginPath()
  ctx.arc(x, y, r - 5, 0, Math.PI * 2)
  ctx.fillStyle = dent
  ctx.fill()
  if (!empty) return
  const bob = Math.sin(time * 4) * 1.5
  drawChevron(ctx, { x, y: y - 6 + bob }, -Math.PI / 2, 11, "#ffe2a0", 0.75)
}

function drawAim(ctx: Ctx, { plug, armed }: CorkScene, stage: number, x: number, time: number) {
  const { world } = plug
  const at = clampX(stage, x)
  const r = radiusOf(stage)
  const y = world.vessel.lineY - 30
  const match = dropMatch(world, stage, x)
  const bottom = match ? match.y : world.vessel.floorY - 14
  const power = armed ? 1 : 0.7
  drawBeam(ctx, at, SPAWN_Y, bottom, r, match ? GOLD : "#d8fff4", (match ? 0.6 : 0.36) * power)
  if (match) {
    const pulse = 0.5 + Math.sin(time * 12) * 0.5
    additive(ctx, () => drawAura(ctx, match, match.r, 12 + pulse * 8, GOLD, 0.75 * power))
    drawLightRing(ctx, match, match.r + 4 + pulse * 2, 3.2, GOLD, 1)
  }
  const run = (time * 1.8) % 1
  const color = match ? GOLD : "#d8fff4"
  for (const step of [0, 0.5]) {
    const way = (run + step) % 1
    const tip = { x: at, y: y + r + 14 + way * 44 }
    drawChevron(ctx, tip, Math.PI / 2, 8, color, Math.sin(way * Math.PI) * power)
  }
  ctx.save()
  ctx.globalAlpha = armed ? 1 : 0.6
  drawCreature(ctx, stage, at, y, r, { gaze: { x: 0, y: 1 } })
  ctx.restore()
  if (armed && plug.pocketStar) drawHalo(ctx, at, y, r, time)
}

function drawPocket(ctx: Ctx, scene: CorkScene, time: number): void {
  const { plug, dropX, armed, flight } = scene
  const { pocket } = plug
  const { x, y, r } = POCKET
  // Behind the frame, a star shines out of the pocket.
  if (pocket !== null && plug.pocketStar) {
    const pulse = 0.5 + Math.sin(time * 6) * 0.5
    additive(ctx, () => {
      drawAura(ctx, POCKET, r, 26 + pulse * 10, GOLD, 0.8)
      drawAura(ctx, POCKET, r, 12, "#ffffff", 0.5)
    })
  }
  drawSlot(ctx, pocket === null || Boolean(armed), time)
  if (pocket === null) return
  if (dropX !== null && !flight) drawAim(ctx, scene, pocket, dropX, time)
  if (armed || flight) return
  const bob = Math.sin(time * 5) * 1.5
  const size = Math.min(radiusOf(pocket), r - 3)
  drawCreature(ctx, pocket, x, y + bob, size, { gaze: { x: 0, y: 1 } })
  if (!plug.pocketStar) return
  drawHalo(ctx, x, y, r, time)
  for (let index = 0; index < 5; index += 1) {
    const way = (time * 0.7 + index * 0.2) % 1
    const angle = index * 2.4 + time * 0.5
    const reach = r + 6 + way * 24
    const at = { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach }
    drawSparkle(ctx, at, 7 * Math.sin(way * Math.PI), time * 2, "#fff3b0")
  }
}

/** A thin light on top of a creature that can be pulled. */
function drawLift(ctx: Ctx, body: Body, x: number, ready: boolean, time: number): void {
  const color = body.stage > PULL_MAX_STAGE ? GOLD : "#ffffff"
  const alpha = ready ? 0.8 : 0.25
  const r = body.r + 1
  const rim = Array.from({ length: 15 }, (_, index) => {
    const angle = -Math.PI / 2 + (index / 14 - 0.5) * 2.1
    return { x: x + Math.cos(angle) * r, y: body.y + Math.sin(angle) * r }
  })
  additive(ctx, () => {
    traceRibbon(ctx, rim, bladeWidth(8))
    ctx.fillStyle = fade(color, alpha * 0.35)
    ctx.fill()
  })
  traceRibbon(ctx, rim, bladeWidth(2.6))
  ctx.fillStyle = fade(color, alpha)
  ctx.fill()
  if (!ready) return
  // A small glint jumps up now and then.
  const way = (time * 0.6 + body.id * 0.37) % 1
  if (way > 0.45) return
  const lift = way / 0.45
  const at = { x: x + body.r * 0.35, y: body.y - body.r * 0.9 - lift * 9 }
  drawSparkle(ctx, at, 5 * Math.sin(lift * Math.PI), 0, color)
}

/** The mark of a cork: golden breath, an arrow up and sparkles that circle it. */
function drawKey(ctx: Ctx, body: Body, time: number): void {
  const breath = 0.5 + Math.sin(time * 5) * 0.5
  additive(ctx, () => drawAura(ctx, body, body.r, 10 + breath * 9, GOLD, 0.45 + breath * 0.25))
  drawLightRing(ctx, body, body.r + 2.5 + breath * 1.5, 2.2, GOLD, 0.95)
  for (let index = 0; index < 3; index += 1) {
    const angle = time * 1.9 + (index * Math.PI * 2) / 3
    const reach = body.r + 8
    const at = { x: body.x + Math.cos(angle) * reach, y: body.y + Math.sin(angle) * reach }
    drawSparkle(ctx, at, 6 + Math.sin(time * 6 + index * 2) * 1.5, time, "#fff3b0")
  }
  const tip = { x: body.x, y: body.y - body.r - 17 - breath * 4 }
  drawChevron(ctx, tip, -Math.PI / 2, 15, GOLD)
}

/** The pulled creature flies along a curve, with a tail of light. */
function drawFlight(ctx: Ctx, flight: Flight): void {
  const t = Math.max(0, Math.min(1, 1 - flight.life / FLIGHT_S))
  const side = flight.x < POCKET.x ? -1 : 1
  const bend = {
    x: (flight.x + POCKET.x) / 2 + side * 74,
    y: (flight.y + POCKET.y) / 2 - 30,
  }
  const spot = (at: number): Vec => {
    const rest = 1 - at
    return {
      x: flight.x * rest * rest + bend.x * 2 * rest * at + POCKET.x * at * at,
      y: flight.y * rest * rest + bend.y * 2 * rest * at + POCKET.y * at * at,
    }
  }
  const way = 1 - (1 - t) ** 1.7
  const tail = Math.max(0, way - 0.55)
  const points = Array.from({ length: 17 }, (_, index) => spot(tail + (way - tail) * (index / 16)))
  const color = colorOf(flight.stage)
  additive(ctx, () => {
    for (const [width, alpha] of [
      [2.3, 0.25],
      [1.5, 0.55],
    ] as const) {
      traceRibbon(ctx, points, tailWidth(flight.r * width))
      ctx.fillStyle = fade(color, alpha)
      ctx.fill()
    }
    traceRibbon(ctx, points, tailWidth(flight.r * 0.6))
    ctx.fillStyle = "rgb(255 255 255 / 0.85)"
    ctx.fill()
  })
  const { x, y } = spot(way)
  additive(ctx, () => drawGlow(ctx, { x, y }, flight.r * 2.1, color, 0.8))
  const size = flight.r + (Math.min(flight.r, POCKET.r - 3) - flight.r) * way
  drawCreature(ctx, flight.stage, x, y, size, { stretch: 0.22 * (1 - way) })
}

export function drawCorkScene(ctx: Ctx, scene: CorkScene, fx: Fx, dt: number): void {
  const { view, plug, flight, invite } = scene
  const { world, pocket } = plug
  const keys = pocket === null ? keyCorks(world) : new Set<number>()
  const over: DrawOver = (body, x) => {
    if (!canPull(body, world) || keys.has(body.id)) return
    drawLift(ctx, body, x, pocket === null, fx.time)
  }
  const front = () => {
    // Bigger neighbors must not cover these marks.
    for (const body of world.bodies) if (keys.has(body.id)) drawKey(ctx, body, fx.time)
    drawPocket(ctx, scene, fx.time)
    const key = invite && world.bodies.find(({ id }) => id === PLUG_KEY_ID)
    if (key) drawInviteRing(ctx, key, (fx.time * 0.9) % 1)
    if (flight) drawFlight(ctx, flight)
  }
  drawStackScene(ctx, { view, world, theme: THEME, fx, dt, over, front })
}
