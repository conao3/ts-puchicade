import { INK, drawFx } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD, drawSparkle, drawSpikeGauge, drawStreakGauge } from "../shared/marks.ts"
import { loadSprite } from "../shared/sprites.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec, View } from "../shared/view.ts"
import bgSeaUrl from "./bg-sea.webp"
import bgSkyUrl from "./bg-sky.webp"
import { drawFish } from "./fish.ts"
import {
  CURRENT_BAND,
  FRENZY_S,
  HOLE_X,
  ICE_BOTTOM,
  ICE_TOP,
  LAND_S,
  STREAK_S,
  depthY,
  girthOf,
  holeWidth,
  inCurrent,
  isThreat,
  lengthOf,
  potOf,
  streakRate,
} from "./rules.ts"
import type { Fish, Fishing } from "./rules.ts"
import anglerUrl from "./sprites/angler.webp"

type Ctx = CanvasRenderingContext2D
type Span = { left: number; right: number; bottom: number }

const anglerSprite = loadSprite(anglerUrl)
const skyBackdrop = loadSprite(bgSkyUrl)
const seaBackdrop = loadSprite(bgSeaUrl)
const ANGLER_PX = 96
/** The end of the rod in the picture, from its top left corner. */
const ROD_TIP = { x: 230.5 / 256, y: 54.5 / 256 }
/** The middle of the angler. The picture ends before the widest hole begins. */
const ANGLER_X = HOLE_X - girthOf(6) / 2 - 52
const ANGLER_FOOT = ICE_TOP + 5

const FITS = "#7dffa0"
const JAMS = "#ff9d4d"

function drawWater(ctx: Ctx, game: Fishing, span: Span, time: number): void {
  const width = span.right - span.left
  const waterHeight = span.bottom - ICE_TOP
  const water = ctx.createLinearGradient(0, ICE_TOP, 0, game.seaFloor)
  water.addColorStop(0, "#4fd0ee")
  water.addColorStop(0.45, "#1d8bcd")
  water.addColorStop(1, "#143f86")
  ctx.fillStyle = water
  ctx.fillRect(span.left, ICE_TOP, width, waterHeight)

  const sea = seaBackdrop()
  if (sea) {
    const seaHeight = Math.max(game.seaFloor - ICE_BOTTOM + 24, span.bottom - ICE_BOTTOM + 8)
    const scale = Math.max(width / sea.naturalWidth, seaHeight / sea.naturalHeight)
    const drawW = sea.naturalWidth * scale
    const drawH = sea.naturalHeight * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(span.left, ICE_TOP, width, waterHeight)
    ctx.clip()
    ctx.imageSmoothingQuality = "high"
    // Anchor the seabed cleanly to span.bottom while caustics kiss the underside of the ice.
    ctx.drawImage(sea, HOLE_X - drawW / 2, span.bottom - drawH, drawW, drawH)
    ctx.restore()
  }

  const half = holeWidth(game) / 2
  const beam = ctx.createLinearGradient(0, ICE_BOTTOM, 0, game.seaFloor)
  beam.addColorStop(0, "rgb(214 250 255 / 0.26)")
  beam.addColorStop(0.65, "rgb(180 240 255 / 0.08)")
  beam.addColorStop(1, "rgb(180 240 255 / 0)")
  ctx.fillStyle = beam
  ctx.beginPath()
  ctx.moveTo(HOLE_X - half, ICE_BOTTOM)
  ctx.lineTo(HOLE_X + half, ICE_BOTTOM)
  ctx.lineTo(HOLE_X + half + 96, game.seaFloor)
  ctx.lineTo(HOLE_X - half - 96, game.seaFloor)
  ctx.fill()

  ctx.strokeStyle = "rgb(255 255 255 / 0.32)"
  ctx.fillStyle = "rgb(255 255 255 / 0.12)"
  ctx.lineWidth = 1.4
  for (let index = 0; index < 16; index += 1) {
    const x = span.left + ((index * 0.618) % 1) * width + Math.sin(time + index) * 5
    const depth = game.seaFloor - ICE_BOTTOM - 20
    const y = game.seaFloor - ((time * (14 + (index % 5) * 5) + index * 67) % depth)
    ctx.beginPath()
    ctx.arc(x, y, 2 + (index % 4), 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  if (!sea) {
    ctx.fillStyle = "#f0d28a"
    ctx.beginPath()
    ctx.moveTo(span.left, span.bottom)
    for (let x = span.left; x <= span.right + 24; x += 24) {
      ctx.lineTo(x, game.seaFloor - 4 + Math.sin(x * 0.021) * 7)
    }
    ctx.lineTo(span.right + 24, span.bottom)
    ctx.fill()
    ctx.strokeStyle = "#1f9e78"
    ctx.lineWidth = 6
    ctx.lineCap = "round"
    for (let x = span.left + 22; x < span.right; x += 74) {
      const sway = Math.sin(time * 1.3 + x) * 7
      ctx.beginPath()
      ctx.moveTo(x, game.seaFloor)
      ctx.quadraticCurveTo(x - sway, game.seaFloor - 22, x + sway, game.seaFloor - 34 - (x % 13))
      ctx.stroke()
    }
  }
}

/** Letting go of a hold in this band is a perfect cast, so it brightens under the hook. */
function drawCurrent(ctx: Ctx, game: Fishing, span: Span, time: number): void {
  const [top, bottom] = CURRENT_BAND.map((depth) => depthY(game, depth))
  const { hook } = game
  const diving = hook.phase === "dive" && !hook.auto
  const lit = diving && inCurrent(game, hook.y)
  ctx.fillStyle = `rgb(190 255 244 / ${lit ? 0.4 : diving ? 0.2 : 0.09})`
  ctx.fillRect(span.left, top!, span.right - span.left, bottom! - top!)
  ctx.strokeStyle = lit ? GOLD : `rgb(220 255 250 / ${diving ? 0.65 : 0.28})`
  ctx.lineWidth = lit ? 3 : 1.6
  for (const edge of [top!, bottom!]) {
    ctx.beginPath()
    for (let x = span.left; x <= span.right + 12; x += 12) {
      ctx.lineTo(x, edge + Math.sin(x * 0.05 + time * 3) * 2.5)
    }
    ctx.stroke()
  }
}

/** Golden light in the water while the frenzy lasts. */
function drawFrenzyWater(ctx: Ctx, game: Fishing, span: Span, time: number): void {
  if (game.frenzyLeft <= 0) return
  const width = span.right - span.left
  const light = ctx.createLinearGradient(0, ICE_BOTTOM, 0, game.seaFloor)
  light.addColorStop(0, `rgb(255 206 40 / ${0.7 + Math.sin(time * 6) * 0.1})`)
  light.addColorStop(0.55, "rgb(255 190 40 / 0.12)")
  light.addColorStop(1, "rgb(255 190 40 / 0)")
  ctx.fillStyle = light
  ctx.fillRect(span.left, ICE_BOTTOM, width, span.bottom - ICE_BOTTOM)
  for (let index = 0; index < 12; index += 1) {
    const at = {
      x: span.left + ((index * 0.618) % 1) * width,
      y: ICE_BOTTOM + 20 + ((index * 0.37 + time * 0.05) % 1) * (game.seaFloor - ICE_BOTTOM - 40),
    }
    drawSparkle(ctx, at, 4 + Math.sin(time * 5 + index) * 3, time + index, "#fff3b0")
  }
}

/** A coral ring on a bigger fish that is about to hit the hook. */
function drawWarning(ctx: Ctx, fish: Fish, time: number): void {
  const pulse = 0.5 + Math.sin(time * 18) * 0.5
  for (const [reach, alpha, width] of [
    [10 + pulse * 5, 0.35, 8],
    [4, 0.95, 3],
  ] as const) {
    ctx.strokeStyle = `rgb(255 92 92 / ${alpha})`
    ctx.lineWidth = width
    ctx.beginPath()
    const rx = lengthOf(fish.stage) * 0.55 + reach
    ctx.ellipse(fish.x, fish.y, rx, girthOf(fish.stage) * 0.6 + reach, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
}

function drawTreasure(ctx: Ctx, fish: Fish, time: number): void {
  for (let index = 0; index < 6; index += 1) {
    const angle = time * 1.8 + (index / 6) * Math.PI * 2
    const at = {
      x: fish.x + Math.cos(angle) * lengthOf(fish.stage) * 0.62,
      y: fish.y + Math.sin(angle) * (girthOf(fish.stage) * 0.62 + 5),
    }
    const color = index % 2 === 0 ? GOLD : `hsl(${(time * 140 + index * 60) % 360} 95% 68%)`
    drawSparkle(ctx, at, 7 + Math.sin(time * 8 + index) * 2, time * 2, color)
  }
}

/** Points that the hung fish is worth, and that a snapped line would lose. */
function drawPot(ctx: Ctx, game: Fishing, time: number): void {
  const { hook } = game
  if (hook.phase !== "rise" && hook.phase !== "knock") return
  if (hook.bonus === 0 && hook.stage < 3) return
  const text = potOf(game).toLocaleString("en-US")
  const width = text.length * 9.5 + 18
  const side = hook.x < HOLE_X ? 1 : -1
  const reach = Math.max(girthOf(hook.stage), holeWidth(game)) / 2 + width / 2 + 10
  const half = width / 2 + 2
  const x = Math.max(half, Math.min(WIDTH - half, hook.x + side * reach))
  const y = Math.max(ICE_BOTTOM + 20, hook.y - lengthOf(hook.stage) / 2 - 6)
  const risky = hook.frayed && hook.stage >= game.hole
  const alert = risky && Math.sin(time * 14) > 0
  ctx.fillStyle = alert ? "#ff3d5e" : risky ? "#ffb02e" : "#fff3b0"
  ctx.strokeStyle = INK
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(x - width / 2, y - 12, width, 24, 12)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = alert ? "#ffffff" : INK
  ctx.font = "900 16px system-ui, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, x, y + 1)
}

/** The gauges at the top: time left of the frenzy, and of a streak with its rate. */
function drawGauges(ctx: Ctx, game: Fishing, time: number): void {
  if (game.frenzyLeft > 0) drawSpikeGauge(ctx, game.frenzyLeft, FRENZY_S, time)
  if (game.streak < 2 || game.streakLeft <= 0) return
  drawStreakGauge(ctx, game.streakLeft / STREAK_S, "#ff9838")
  ctx.font = "900 15px system-ui, sans-serif"
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  const text = `x${streakRate(game.streak)}`
  ctx.strokeText(text, WIDTH - 52, 18)
  ctx.fillStyle = "#fff27a"
  ctx.fillText(text, WIDTH - 52, 18)
}

function drawSky(ctx: Ctx, span: Span, top: number): void {
  const width = span.right - span.left
  const height = ICE_TOP - top + 1
  const sky = ctx.createLinearGradient(0, top, 0, ICE_TOP)
  sky.addColorStop(0, "#ffb58a")
  sky.addColorStop(1, "#ffe6bd")
  ctx.fillStyle = sky
  ctx.fillRect(span.left, top, width, height)

  const picture = skyBackdrop()
  if (picture) {
    const scale = Math.max(width / picture.naturalWidth, (height + 16) / picture.naturalHeight)
    const drawW = picture.naturalWidth * scale
    const drawH = picture.naturalHeight * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(span.left, top, width, height)
    ctx.clip()
    ctx.imageSmoothingQuality = "high"
    // Anchor the snowline directly to ICE_TOP so mountains rise behind the ice shelf.
    ctx.drawImage(picture, HOLE_X - drawW / 2, ICE_TOP + 2 - drawH, drawW, drawH)
    ctx.restore()
    return
  }

  ctx.fillStyle = "#ffffff"
  for (let x = Math.floor(span.left / 150) * 150; x < span.right; x += 150) {
    ctx.globalAlpha = 0.75
    ctx.beginPath()
    ctx.moveTo(x, ICE_TOP)
    ctx.lineTo(x + 50, ICE_TOP - 44)
    ctx.lineTo(x + 74, ICE_TOP - 26)
    ctx.lineTo(x + 96, ICE_TOP - 38)
    ctx.lineTo(x + 146, ICE_TOP)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function drawIce(ctx: Ctx, game: Fishing, span: Span): void {
  const half = holeWidth(game) / 2
  const height = ICE_BOTTOM - ICE_TOP
  const bodyGrad = ctx.createLinearGradient(0, ICE_TOP, 0, ICE_BOTTOM)
  bodyGrad.addColorStop(0, "#ffffff")
  bodyGrad.addColorStop(0.28, "#e6f9ff")
  bodyGrad.addColorStop(0.75, "#9fdbf5")
  bodyGrad.addColorStop(1, "#5caed6")

  for (const [x, width] of [
    [span.left - 10, HOLE_X - half - span.left + 10],
    [HOLE_X + half, span.right - HOLE_X - half + 10],
  ] as const) {
    ctx.fillStyle = bodyGrad
    ctx.fillRect(x, ICE_TOP, width, height)
    // Diagonal crystal sheen facets along the ice cross-section.
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, ICE_TOP, width, height)
    ctx.clip()
    ctx.fillStyle = "rgb(255 255 255 / 0.28)"
    for (let sx = Math.floor(x / 56) * 56; sx < x + width; sx += 56) {
      ctx.beginPath()
      ctx.moveTo(sx, ICE_TOP)
      ctx.lineTo(sx + 20, ICE_TOP)
      ctx.lineTo(sx + 8, ICE_BOTTOM)
      ctx.lineTo(sx - 12, ICE_BOTTOM)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    // Crisp snow crust on top and glacial shadow rim underneath.
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(x, ICE_TOP, width, 5)
    ctx.fillStyle = "rgb(24 78 124 / 0.32)"
    ctx.fillRect(x, ICE_BOTTOM - 2, width, 2)
  }

  ctx.lineJoin = "round"
  for (let index = 0; index < Math.min(8, game.cracks * 2); index += 1) {
    const side = index % 2 === 0 ? -1 : 1
    const x = HOLE_X + side * (half + 4 + index * 9)
    const trace = (dx: number) => {
      ctx.beginPath()
      ctx.moveTo(x + dx, ICE_TOP + 3)
      ctx.lineTo(x + dx + side * 7, ICE_TOP + 10)
      ctx.lineTo(x + dx + side * 2, ICE_TOP + 15)
      ctx.lineTo(x + dx + side * 9, ICE_BOTTOM - 3)
      ctx.stroke()
    }
    ctx.strokeStyle = "rgb(255 255 255 / 0.8)"
    ctx.lineWidth = 2.6
    trace(1.2)
    ctx.strokeStyle = "#3f96c7"
    ctx.lineWidth = 1.8
    trace(0)
  }
  const fits = game.hook.stage <= game.hole
  const active = game.hook.phase !== "ready"
  ctx.fillStyle = active ? (fits ? FITS : JAMS) : "#ffffff"
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.6
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.roundRect(HOLE_X + side * (half + 2.5) - 2.5, ICE_TOP - 5, 5, height + 10, 2.5)
    ctx.fill()
    ctx.stroke()
  }
}

/** Extend the hole width into the water, next to the width of the hung fish. */
function drawGuide(ctx: Ctx, game: Fishing): void {
  const { hook } = game
  if (hook.phase !== "rise" && hook.phase !== "knock") return
  const half = holeWidth(game) / 2
  const fits = hook.stage <= game.hole
  const head = hook.y - lengthOf(hook.stage) / 2
  ctx.strokeStyle = fits ? FITS : JAMS
  ctx.lineCap = "butt"
  ctx.globalAlpha = 0.4
  ctx.lineWidth = 2
  ctx.setLineDash([7, 8])
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(HOLE_X + side * half, ICE_BOTTOM + 6)
    ctx.lineTo(HOLE_X + side * half, Math.max(ICE_BOTTOM + 30, head))
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  ctx.lineWidth = 4
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(hook.x + side * (half - 7), head - 9)
    ctx.lineTo(hook.x + side * (half + 2), head - 9)
    ctx.lineTo(hook.x + side * (half + 2), head + 17)
    ctx.stroke()
  }
}

type Angler = { sprite: HTMLImageElement | null; rod: Vec; breath: number }

/** Where the line starts, on the rod of the picture or of the drawn angler. */
function poseAngler(time: number): Angler {
  const sprite = anglerSprite()
  const breath = 1 + Math.sin(time * 2.6) * 0.015
  if (!sprite) return { sprite, breath, rod: { x: HOLE_X, y: ICE_TOP - 82 } }
  const rod = {
    x: ANGLER_X + (ROD_TIP.x - 0.5) * ANGLER_PX,
    y: ANGLER_FOOT - (1 - ROD_TIP.y) * ANGLER_PX * breath,
  }
  return { sprite, breath, rod }
}

function drawAngler(ctx: Ctx, { sprite, rod, breath }: Angler, time: number): void {
  if (!sprite) {
    drawPlainAngler(ctx, rod, HOLE_X - girthOf(6) / 2 - 34, time)
    return
  }
  const height = ANGLER_PX * breath
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(sprite, ANGLER_X - ANGLER_PX / 2, ANGLER_FOOT - height, ANGLER_PX, height)
}

function drawPlainAngler(ctx: Ctx, rod: Vec, x: number, time: number): void {
  const y = ICE_TOP - 1
  ctx.save()
  ctx.translate(x, y)
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  ctx.strokeStyle = INK
  ctx.lineWidth = 2.4
  const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string) => {
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.stroke()
  }
  ellipse(-7, -1, 8, 4, "#ff9d2e")
  ellipse(8, -1, 8, 4, "#ff9d2e")
  ellipse(0, -24, 18, 23, "#33406e")
  ellipse(2, -19, 12, 16, "#ffffff")
  ellipse(0, -50, 14, 13, "#33406e")
  ellipse(5, -48, 9, 9, "#ffffff")
  ctx.fillStyle = INK
  const blink = time % 3.1 < 0.12
  for (const cx of [2, 9]) {
    ctx.beginPath()
    ctx.ellipse(cx, -51, 1.9, blink ? 0.6 : 2.6, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.moveTo(9, -47)
  ctx.lineTo(20, -44)
  ctx.lineTo(9, -42)
  ctx.closePath()
  ctx.fillStyle = "#ff9d2e"
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-14, -54)
  ctx.quadraticCurveTo(0, -76, 14, -54)
  ctx.closePath()
  ctx.fillStyle = "#ff4f6d"
  ctx.fill()
  ctx.stroke()
  ellipse(0, -67, 4.5, 4.5, "#ffffff")
  ctx.restore()
  ctx.strokeStyle = INK
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.moveTo(x + 12, y - 24)
  ctx.quadraticCurveTo(x + 34, y - 62, rod.x, rod.y)
  ctx.stroke()
  ctx.strokeStyle = "#d98a4a"
  ctx.lineWidth = 3
  ctx.stroke()
}

function drawLineAndCatch(ctx: Ctx, game: Fishing, rod: Vec, fx: Fx): void {
  const { hook } = game
  const { time } = fx
  const half = lengthOf(hook.stage) / 2
  let { x, y } = hook
  if (hook.phase === "ready") y += Math.sin(time * 4) * 2
  if (hook.phase === "land") {
    const t = 1 - Math.max(0, hook.timer) / LAND_S
    y = ICE_BOTTOM + half - (half + 88) * Math.min(1, t * 1.15)
  }
  const slack = hook.phase === "snap"
  const alert = hook.frayed && Math.sin(time * 24) > 0
  const mouth = slack ? ICE_BOTTOM + 34 : y - half
  ctx.beginPath()
  ctx.moveTo(rod.x, rod.y)
  if (mouth > ICE_TOP) ctx.lineTo(HOLE_X, ICE_BOTTOM - 4)
  if (hook.frayed) {
    const steps = 14
    for (let index = 1; index <= steps; index += 1) {
      const t = index / steps
      const fray = index === steps ? 0 : (index % 2 === 0 ? 1 : -1) * 3.2
      ctx.lineTo(HOLE_X + (x - HOLE_X) * t + fray, ICE_BOTTOM - 4 + (mouth - ICE_BOTTOM + 4) * t)
    }
  } else {
    ctx.lineTo(x, mouth)
  }
  ctx.lineJoin = "round"
  ctx.strokeStyle = hook.frayed ? (alert ? "#ff2f45" : "#ffc0c0") : "#ffffff"
  ctx.lineWidth = hook.frayed ? 3.4 : 2.2
  ctx.stroke()
  if (slack) return
  drawFish(ctx, hook.stage, { x, y, time, pose: "hung", gold: hook.bonus > 0 })
}

/** Show that pressing dives, until the first cast. */
function drawInvite(ctx: Ctx, game: Fishing, time: number): void {
  if (game.started) return
  for (const index of [0, 1, 2]) {
    const t = (time * 0.8 + index / 3) % 1
    const y = ICE_BOTTOM + 36 + t * 150
    ctx.globalAlpha = Math.sin(t * Math.PI)
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 9
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.beginPath()
    ctx.moveTo(HOLE_X - 20, y)
    ctx.lineTo(HOLE_X, y + 18)
    ctx.lineTo(HOLE_X + 20, y)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

export function drawSeaScene(ctx: Ctx, view: View, game: Fishing, fx: Fx): void {
  const { hook } = game
  const { time } = fx
  ctx.save()
  ctx.translate(view.left, view.top)
  ctx.scale(view.scale, view.scale)
  const span = {
    left: -view.left / view.scale - 20,
    right: (view.width - view.left) / view.scale + 20,
    bottom: (view.height - view.top) / view.scale + 20,
  }
  drawSky(ctx, span, -view.top / view.scale - 20)
  drawWater(ctx, game, span, time)
  drawCurrent(ctx, game, span, time)
  drawFrenzyWater(ctx, game, span, time)
  drawInvite(ctx, game, time)
  for (const fish of game.fish.toSorted((a, b) => b.stage - a.stage)) {
    const partner = hook.phase === "rise" && fish.stage === hook.stage
    if (partner) {
      ctx.strokeStyle = "#ffffff"
      ctx.lineWidth = 3
      ctx.globalAlpha = 0.55 + 0.4 * Math.sin(time * 12)
      ctx.beginPath()
      ctx.ellipse(
        fish.x,
        fish.y,
        lengthOf(fish.stage) * 0.6,
        girthOf(fish.stage) * 0.72 + 4,
        0,
        0,
        Math.PI * 2,
      )
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    if (isThreat(game, fish)) drawWarning(ctx, fish, time)
    const y = fish.y + Math.sin(time * 2 + fish.id) * 2
    const fade = Math.min(1, fish.age * 6)
    ctx.globalAlpha = hook.phase === "dive" ? 0.55 * fade : fade
    drawFish(ctx, fish.stage, {
      x: fish.x,
      y,
      time: time + fish.id,
      pose: "swim",
      facing: fish.vx,
      gold: fish.gold,
    })
    if (fish.treasure) drawTreasure(ctx, fish, time)
    ctx.globalAlpha = 1
  }
  const angler = poseAngler(time)
  const above = hook.phase === "land" || hook.phase === "ready"
  if (!above) drawLineAndCatch(ctx, game, angler.rod, fx)
  drawGuide(ctx, game)
  drawPot(ctx, game, time)
  drawIce(ctx, game, span)
  if (above) drawLineAndCatch(ctx, game, angler.rod, fx)
  drawAngler(ctx, angler, time)
  drawGauges(ctx, game, time)
  drawFx(ctx, fx)
  ctx.restore()
}
