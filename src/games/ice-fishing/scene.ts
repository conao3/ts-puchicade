import { INK, drawFx } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import {
  PLUM,
  additive,
  bladeWidth,
  drawChevron,
  drawGlow,
  fade,
  mix,
  tailWidth,
  traceRibbon,
} from "../shared/glow.ts"
import { GOLD, drawSparkle, drawSpikeGauge, drawStreakGauge } from "../shared/marks.ts"
import { cachedLayer, loadSprite } from "../shared/sprites.ts"
import { WIDTH } from "../shared/view.ts"
import type { Vec, View } from "../shared/view.ts"
import bgSeaUrl from "./bg-sea.webp"
import bgSkyUrl from "./bg-sky.webp"
import { drawFish, drawHalo } from "./fish.ts"
import {
  CURRENT_BAND,
  FRENZY_S,
  HOLE_X,
  ICE_BOTTOM,
  ICE_TOP,
  LAND_S,
  STREAK_S,
  depthY,
  fitOf,
  girthOf,
  holeWidth,
  inCurrent,
  isThreat,
  lengthOf,
  potOf,
  streakRate,
} from "./rules.ts"
import type { Fish, Fishing, Fit } from "./rules.ts"
import anglerUrl from "./sprites/angler.webp"

type Ctx = CanvasRenderingContext2D
type Span = { left: number; right: number; bottom: number }

const anglerSprite = loadSprite(anglerUrl)
const skyBackdrop = loadSprite(bgSkyUrl)
const seaBackdrop = loadSprite(bgSeaUrl)
const skyCache = cachedLayer()
const seaCache = cachedLayer()
const ANGLER_PX = 96
/** The end of the rod in the picture, from its top left corner. */
const ROD_TIP = { x: 230.5 / 256, y: 54.5 / 256 }
/** The middle of the angler. The picture ends before the widest hole begins. */
const ANGLER_X = HOLE_X - girthOf(6) / 2 - 52
const ANGLER_FOOT = ICE_TOP + 5

/** What the ice will do with the hung fish: let it through, break for it, or cut the line. */
const FIT_COLORS: Record<Fit, string> = { fits: "#7dffa0", smash: GOLD, snap: "#ff4f6d" }
const AQUA = "#7df5ff"
const CRIMSON = "#ff3358"
const PRISM = [GOLD, "#fff3b0", "#ffb8ea", "#a8f4ff"]

/** Between 0 and 1. */
const pulseOf = (time: number, speed: number): number => 0.5 + Math.sin(time * speed) * 0.5

/** Soft light behind a fish. The color goes over the blue water, which would change an added one. */
function drawFishLight(ctx: Ctx, fish: Fish, reach: number, color: string, alpha: number): void {
  ctx.save()
  ctx.translate(fish.x, fish.y)
  drawHalo(ctx, fish.stage, reach, color, alpha)
  additive(ctx, () => drawHalo(ctx, fish.stage, reach * 0.8, color, alpha * 0.3))
  ctx.restore()
}

/** A hollow ball of air with a white glint. */
function drawBubble(ctx: Ctx, { x, y }: Vec, r: number, alpha: number): void {
  const air = ctx.createRadialGradient(x, y, r * 0.3, x, y, r)
  air.addColorStop(0, "rgb(190 240 255 / 0)")
  air.addColorStop(1, fade("#bff0ff", alpha * 0.42))
  ctx.fillStyle = air
  ctx.strokeStyle = fade("#c8f2ff", alpha)
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = fade("#ffffff", Math.min(1, alpha * 1.4))
  ctx.beginPath()
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.28, r * 0.18, -0.7, 0, Math.PI * 2)
  ctx.fill()
}

function paintSeaBackdrop(
  ctx: Ctx,
  seaFloor: number,
  span: Span,
  sea: HTMLImageElement | null,
): void {
  const width = span.right - span.left
  const waterHeight = span.bottom - ICE_TOP
  const water = ctx.createLinearGradient(0, ICE_TOP, 0, seaFloor)
  water.addColorStop(0, "#4fd0ee")
  water.addColorStop(0.45, "#1d8bcd")
  water.addColorStop(1, "#143f86")
  ctx.fillStyle = water
  ctx.fillRect(span.left, ICE_TOP, width, waterHeight)
  if (!sea) return
  const seaHeight = Math.max(seaFloor - ICE_BOTTOM + 24, span.bottom - ICE_BOTTOM + 8)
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

function drawWater(ctx: Ctx, game: Fishing, span: Span, viewScale: number, time: number): void {
  const width = span.right - span.left
  const waterHeight = span.bottom - ICE_TOP
  const sea = seaBackdrop()
  const key = `${span.left.toFixed(1)}:${span.right.toFixed(1)}:${span.bottom.toFixed(1)}:${game.seaFloor}:${sea ? sea.src : ""}`
  const layer = seaCache(key, width, waterHeight, viewScale, (offscreen) => {
    offscreen.translate(-span.left, -ICE_TOP)
    paintSeaBackdrop(offscreen, game.seaFloor, span, sea)
  })
  if (layer) ctx.drawImage(layer, span.left, ICE_TOP, width, waterHeight)
  else paintSeaBackdrop(ctx, game.seaFloor, span, sea)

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

  for (let index = 0; index < 16; index += 1) {
    const x = span.left + ((index * 0.618) % 1) * width + Math.sin(time + index) * 5
    const depth = game.seaFloor - ICE_BOTTOM - 20
    const y = game.seaFloor - ((time * (14 + (index % 5) * 5) + index * 67) % depth)
    drawBubble(ctx, { x, y }, 2.2 + (index % 4) * 1.2, 0.6)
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

/** Letting go of a hold in this stream is a perfect cast, so it shines under the hook. */
function drawCurrent(ctx: Ctx, game: Fishing, span: Span, time: number): void {
  const top = depthY(game, CURRENT_BAND[0])
  const bottom = depthY(game, CURRENT_BAND[1])
  const { hook } = game
  const diving = hook.phase === "dive" && !hook.auto
  const lit = diving && inCurrent(game, hook.y)
  const width = span.right - span.left
  const height = bottom - top
  const power = lit ? 1 : diving ? 0.68 : 0.34
  const breath = 0.88 + pulseOf(time, lit ? 14 : 2.4) * 0.12
  additive(ctx, () => {
    const soft = 24
    const stream = ctx.createLinearGradient(0, top - soft, 0, bottom + soft)
    const core = lit ? "#ffeeb0" : AQUA
    stream.addColorStop(0, fade("#38d6f0", 0))
    stream.addColorStop(0.24, fade("#38d6f0", 0.36 * power * breath))
    stream.addColorStop(0.5, fade(core, 0.5 * power * breath))
    stream.addColorStop(0.76, fade("#38d6f0", 0.36 * power * breath))
    stream.addColorStop(1, fade("#38d6f0", 0))
    ctx.fillStyle = stream
    ctx.fillRect(span.left, top - soft, width, height + soft * 2)
  })
  // Long wisps of water that drift with the stream.
  const wisps = Math.min(22, Math.ceil(width / 46))
  const speed = lit ? 150 : diving ? 95 : 42
  for (let index = 0; index < wisps; index += 1) {
    const long = 100 + ((index * 47) % 90)
    const way = width + long * 2
    const from = ((index * 0.618 * way + time * speed * (0.8 + (index % 3) * 0.2)) % way) - long
    const level = top + height * (0.08 + ((index * 0.382) % 1) * 0.84)
    const points = Array.from({ length: 13 }, (_, step) => {
      const x = span.left + from + (long * step) / 12
      return { x, y: level + Math.sin(x * 0.03 + time * 1.5 + index * 2) * 4 }
    })
    const color = lit && index % 2 === 0 ? "#ffe98a" : "#e2fdff"
    traceRibbon(ctx, points, bladeWidth(2.4 + (index % 3) * 1.3))
    ctx.fillStyle = fade(color, (0.3 + (index % 3) * 0.14) * power)
    ctx.fill()
  }
  if (!diving) return
  for (let index = 0; index < 11; index += 1) {
    const x = span.left + ((index * 0.618 + time * speed * 0.0016) % 1) * width
    const y = top + height * (0.5 + 0.44 * Math.sin(index * 2.4 + time * 0.9))
    const size = (lit ? 7 : 4.5) * (0.35 + 0.65 * pulseOf(time + index, 6))
    drawSparkle(ctx, { x, y }, size, time * 0.7 + index, lit ? GOLD : AQUA)
  }
}

/** Golden sunlight that falls through the hole while the frenzy lasts. */
function drawFrenzyWater(ctx: Ctx, game: Fishing, span: Span, time: number): void {
  if (game.frenzyLeft <= 0) return
  const power = Math.min(1, game.frenzyLeft / 0.6)
  const width = span.right - span.left
  const depth = game.seaFloor - ICE_BOTTOM
  const half = holeWidth(game) / 2
  // The gold covers the blue water. Only added to it, it would turn white.
  for (let index = 0; index < 6; index += 1) {
    const spread = (index - 2.5) / 2.5
    const x = HOLE_X + spread * half * 0.8
    const thin = half * (0.14 + (index % 3) * 0.08)
    const foot = HOLE_X + 26 + spread * 168 + Math.sin(time * 0.9 + index) * 12
    const reach = depth * (0.72 + (index % 2) * 0.2)
    const shine = (0.36 + 0.2 * pulseOf(time + index * 1.7, 3)) * power
    const shaft = ctx.createLinearGradient(0, ICE_BOTTOM, 0, ICE_BOTTOM + reach)
    shaft.addColorStop(0, fade("#ffd968", shine * 1.4))
    shaft.addColorStop(0.5, fade("#ffc655", shine * 0.75))
    shaft.addColorStop(1, fade("#ffbe4a", 0))
    ctx.fillStyle = shaft
    ctx.beginPath()
    ctx.moveTo(x - thin, ICE_BOTTOM)
    ctx.lineTo(x + thin, ICE_BOTTOM)
    ctx.lineTo(foot + thin * 2.6, ICE_BOTTOM + reach)
    ctx.lineTo(foot - thin * 2.6, ICE_BOTTOM + reach)
    ctx.closePath()
    ctx.fill()
  }
  additive(ctx, () => {
    // The light also plays along the underside of the ice.
    const glow = ctx.createLinearGradient(0, ICE_BOTTOM, 0, ICE_BOTTOM + 30)
    glow.addColorStop(0, fade(GOLD, 0.42 * power))
    glow.addColorStop(1, fade(GOLD, 0))
    ctx.fillStyle = glow
    ctx.fillRect(span.left, ICE_BOTTOM, width, 30)
  })
  for (let index = 0; index < 3; index += 1) {
    const points = Array.from({ length: Math.ceil(width / 14) + 1 }, (_, step) => {
      const x = span.left + step * 14
      const wave = Math.sin(x * 0.045 + time * (1.8 + index * 0.5) + index * 2)
      return { x, y: ICE_BOTTOM + 7 + index * 7 + wave * 3.4 }
    })
    traceRibbon(
      ctx,
      points,
      (along) => 1 + 2.6 * pulseOf(along * width * 0.012 + time * 0.4 + index, 4),
    )
    ctx.fillStyle = fade(index === 0 ? "#fff0b0" : "#ffcb45", (0.85 - index * 0.2) * power)
    ctx.fill()
  }
  for (let index = 0; index < 16; index += 1) {
    const way = (index * 0.37 + time * (0.08 + (index % 4) * 0.02)) % 1
    const at = {
      x: span.left + ((index * 0.618) % 1) * width + Math.sin(time * 1.3 + index) * 8,
      y: game.seaFloor - 14 - way * (depth - 34),
    }
    const size = (5 + (index % 3) * 1.6) * Math.sin(way * Math.PI) * power
    drawSparkle(ctx, at, size, time * 0.8 + index, PRISM[index % PRISM.length]!)
  }
}

/** A small glossy sign with an exclamation mark, drawn as shapes. */
function drawAlert(ctx: Ctx, { x, y }: Vec, scale: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  const face = ctx.createLinearGradient(0, -11, 0, 11)
  face.addColorStop(0, "#ff8a9d")
  face.addColorStop(0.5, CRIMSON)
  face.addColorStop(1, "#c4103c")
  ctx.fillStyle = face
  ctx.strokeStyle = PLUM
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.roundRect(-8.5, -11, 17, 22, 8.5)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = "rgb(255 255 255 / 0.4)"
  ctx.beginPath()
  ctx.roundRect(-5.5, -9, 11, 4.4, 2.2)
  ctx.fill()
  ctx.fillStyle = "#ffffff"
  ctx.beginPath()
  ctx.moveTo(-2.3, -6.4)
  ctx.lineTo(2.3, -6.4)
  ctx.lineTo(1.3, 2)
  ctx.lineTo(-1.3, 2)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.arc(0, 5.6, 1.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** A sign over a bigger fish that is about to hit the hook. */
function drawWarning(ctx: Ctx, fish: Fish, time: number): void {
  const at = {
    x: Math.max(12, Math.min(WIDTH - 12, fish.x)),
    y: Math.max(ICE_BOTTOM + 16, fish.y - girthOf(fish.stage) * 0.6 - 15),
  }
  drawAlert(ctx, at, 1 + pulseOf(time, 16) * 0.12)
}

/** A matching fish shines while it is welcome. When it would be too much, it glows red. */
function drawPartner(ctx: Ctx, fish: Fish, welcome: boolean, time: number): void {
  const pulse = pulseOf(time, 9)
  if (!welcome) {
    drawFishLight(ctx, fish, 16 + pulse * 5, FIT_COLORS.snap, 0.5 + pulse * 0.2)
    return
  }
  drawFishLight(ctx, fish, 20 + pulse * 7, "#a4f8ff", 0.85 + pulse * 0.15)
  const at = {
    x: fish.x + lengthOf(fish.stage) * 0.4,
    y: fish.y - girthOf(fish.stage) * 0.5 - 2,
  }
  drawSparkle(ctx, at, 4 + pulse * 5, time * 0.6, "#dffcff")
}

/** The pull of a perfect cast: a halo around the hung fish, and a ribbon that follows it. */
function drawMagnet(ctx: Ctx, { hook }: Fishing, time: number): void {
  if (hook.phase !== "rise" || !hook.magnet) return
  const half = lengthOf(hook.stage) / 2
  const g = girthOf(hook.stage)
  const pulse = pulseOf(time, 7)
  ctx.save()
  ctx.translate(hook.x, hook.y)
  ctx.rotate(Math.PI / 2)
  drawHalo(ctx, hook.stage, 26 + pulse * 8, AQUA, 0.8)
  additive(ctx, () => drawHalo(ctx, hook.stage, 16 + pulse * 5, "#ffd38a", 0.55))
  ctx.restore()
  for (const [side, color] of [
    [-1, GOLD],
    [1, AQUA],
  ] as const) {
    const tail = Array.from({ length: 15 }, (_, step) => {
      const down = 1 - step / 14
      const sway = Math.sin(down * 5.5 - time * 9) * (3 + down * 7)
      return { x: hook.x + side * sway, y: hook.y + half * 0.8 + down * 74 }
    })
    additive(ctx, () => {
      traceRibbon(ctx, tail, tailWidth(13))
      ctx.fillStyle = fade(color, 0.3)
      ctx.fill()
    })
    traceRibbon(ctx, tail, tailWidth(4))
    ctx.fillStyle = fade(mix(color, "#ffffff", 0.4), 0.85)
    ctx.fill()
  }
  for (let index = 0; index < 5; index += 1) {
    const way = (time * 1.1 + index * 0.2) % 1
    const at = {
      x: hook.x + Math.sin(index * 2.6 + time * 3) * (g * 0.4 + 6),
      y: hook.y + half + way * 66,
    }
    drawSparkle(ctx, at, 7 * Math.sin(way * Math.PI), time * 2, index % 2 === 0 ? GOLD : AQUA)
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

const POT_LOOKS: Record<Fit, readonly [top: string, bottom: string, text: string]> = {
  fits: ["#6d4a9c", "#3a2160", "#fff3c4"],
  smash: ["#fff2a0", "#ffb81f", INK],
  snap: ["#ff8a9d", "#e01f4c", "#ffffff"],
}

/** Points that the hung fish is worth, and that a snapped line would lose. */
function drawPot(ctx: Ctx, game: Fishing, time: number): void {
  const { hook } = game
  if (hook.phase !== "rise") return
  const fit = fitOf(hook.stage, game.hole)
  if (hook.bonus === 0 && hook.stage < 3 && fit === "fits") return
  const text = potOf(game).toLocaleString("en-US")
  const width = text.length * 9.5 + 20
  const side = hook.x < HOLE_X ? 1 : -1
  const reach = Math.max(girthOf(hook.stage), holeWidth(game)) / 2 + width / 2 + 12
  const edge = width / 2 + 2
  const x = Math.max(edge, Math.min(WIDTH - edge, hook.x + side * reach))
  const y = Math.max(ICE_BOTTOM + 20, hook.y - lengthOf(hook.stage) / 2 - 6)
  const pulse = fit === "fits" ? 0 : pulseOf(time, fit === "snap" ? 15 : 8)
  const [top, bottom, ink] = POT_LOOKS[fit]
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1 + pulse * 0.07, 1 + pulse * 0.07)
  if (fit !== "fits") {
    additive(ctx, () => {
      ctx.save()
      ctx.scale(1, 26 / width)
      drawGlow(ctx, { x: 0, y: 0 }, width * 0.95, FIT_COLORS[fit], 0.5 + pulse * 0.4)
      ctx.restore()
    })
  }
  const face = ctx.createLinearGradient(0, -12, 0, 12)
  face.addColorStop(0, top)
  face.addColorStop(1, bottom)
  ctx.fillStyle = face
  ctx.strokeStyle = PLUM
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(-width / 2, -12, width, 24, 12)
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = "rgb(255 255 255 / 0.34)"
  ctx.beginPath()
  ctx.roundRect(-width / 2 + 6, -10, width - 12, 6.5, 3.2)
  ctx.fill()
  ctx.fillStyle = ink
  ctx.font = "900 16px system-ui, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, 0, 1)
  ctx.restore()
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
  ctx.strokeText(text, WIDTH - 78, -10.5)
  ctx.fillStyle = "#fff27a"
  ctx.fillText(text, WIDTH - 78, -10.5)
}

function paintSky(ctx: Ctx, span: Span, top: number, picture: HTMLImageElement | null): void {
  const width = span.right - span.left
  const height = ICE_TOP - top + 1
  const sky = ctx.createLinearGradient(0, top, 0, ICE_TOP)
  sky.addColorStop(0, "#ffb58a")
  sky.addColorStop(1, "#ffe6bd")
  ctx.fillStyle = sky
  ctx.fillRect(span.left, top, width, height)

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

function drawSky(ctx: Ctx, span: Span, top: number, viewScale: number): void {
  const width = span.right - span.left
  const height = ICE_TOP - top + 1
  const picture = skyBackdrop()
  const key = `${span.left.toFixed(1)}:${span.right.toFixed(1)}:${top.toFixed(1)}:${picture ? picture.src : ""}`
  const layer = skyCache(key, width, height, viewScale, (offscreen) => {
    offscreen.translate(-span.left, -top)
    paintSky(offscreen, span, top, picture)
  })
  if (layer) ctx.drawImage(layer, span.left, top, width, height)
  else paintSky(ctx, span, top, picture)
}

function drawIce(ctx: Ctx, game: Fishing, span: Span, time: number): void {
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
  drawRim(ctx, game, time)
}

/** The state of the hung fish at the hole, or null while nothing is on its way. */
function rimOf({ hook, hole }: Fishing): Fit | null {
  if (hook.phase === "ready") return null
  if (hook.phase === "rise") return fitOf(hook.stage, hole)
  return hook.phase === "snap" ? "snap" : "fits"
}

/** The posts at both sides of the hole show what the ice will do. */
function drawRim(ctx: Ctx, game: Fishing, time: number): void {
  const half = holeWidth(game) / 2
  const middle = (ICE_TOP + ICE_BOTTOM) / 2
  const height = ICE_BOTTOM - ICE_TOP + 10
  const fit = rimOf(game)
  const color = fit ? FIT_COLORS[fit] : "#ffffff"
  const pulse = fit === "smash" ? pulseOf(time, 9) : fit === "snap" ? pulseOf(time, 15) : 0
  for (const side of [-1, 1]) {
    const x = HOLE_X + side * (half + 2.5)
    if (fit) {
      ctx.save()
      ctx.translate(x, middle)
      ctx.scale(0.6, 1)
      drawGlow(ctx, { x: 0, y: 0 }, 34 + pulse * 14, color, 0.7 + pulse * 0.3)
      ctx.restore()
    }
    const wide = 6 + pulse * 2
    const face = ctx.createLinearGradient(0, middle - height / 2, 0, middle + height / 2)
    face.addColorStop(0, mix(color, "#ffffff", 0.7))
    face.addColorStop(0.5, color)
    face.addColorStop(1, mix(color, PLUM, 0.2))
    ctx.fillStyle = face
    ctx.strokeStyle = PLUM
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(x - wide / 2, middle - height / 2, wide, height, wide / 2)
    ctx.stroke()
    ctx.fill()
  }
}

/** Rails of light from the hole into the water, next to the width of the hung fish. */
function drawGuide(ctx: Ctx, game: Fishing, time: number): void {
  const { hook } = game
  if (hook.phase !== "rise") return
  const half = holeWidth(game) / 2
  const fit = fitOf(hook.stage, game.hole)
  const color = FIT_COLORS[fit]
  const head = hook.y - lengthOf(hook.stage) / 2
  const pulse = fit === "fits" ? 0.4 : pulseOf(time, fit === "snap" ? 15 : 8)
  const top = ICE_BOTTOM + 5
  const end = Math.max(top + 26, head)
  const railAt = (width: number, alpha: number) => {
    const light = ctx.createLinearGradient(0, top, 0, end)
    light.addColorStop(0, fade(color, alpha))
    light.addColorStop(1, fade(color, alpha * 0.12))
    ctx.fillStyle = light
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.roundRect(HOLE_X + side * half - width / 2, top, width, end - top, width / 2)
      ctx.fill()
    }
  }
  additive(ctx, () => railAt(11, 0.2 + pulse * 0.16))
  railAt(2.4, 0.6 + pulse * 0.35)
  // Arrows run up to the ice that is about to break.
  if (fit === "smash") {
    for (let index = 0; index < 4; index += 1) {
      const way = (time * 0.9 + index / 4) % 1
      const y = end - way * (end - top)
      for (const side of [-1, 1]) {
        const tip = { x: HOLE_X + side * half, y }
        drawChevron(ctx, tip, -Math.PI / 2, 10, GOLD, Math.sin(way * Math.PI))
      }
    }
  }
  const corner = () => {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(hook.x + side * (half - 8), head - 9)
      ctx.quadraticCurveTo(
        hook.x + side * (half + 2),
        head - 9,
        hook.x + side * (half + 2),
        head + 1,
      )
      ctx.lineTo(hook.x + side * (half + 2), head + 16)
      ctx.stroke()
    }
  }
  ctx.save()
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  additive(ctx, () => {
    ctx.strokeStyle = fade(color, 0.28 + pulse * 0.2)
    ctx.lineWidth = 12
    corner()
  })
  ctx.strokeStyle = PLUM
  ctx.lineWidth = 6
  corner()
  ctx.strokeStyle = color
  ctx.lineWidth = 3.2
  corner()
  ctx.restore()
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
  const mouth = slack ? ICE_BOTTOM + 34 : y - half
  ctx.beginPath()
  ctx.moveTo(rod.x, rod.y)
  if (mouth > ICE_TOP) ctx.lineTo(HOLE_X, ICE_BOTTOM - 4)
  ctx.lineTo(x, mouth)
  ctx.lineJoin = "round"
  if (hook.magnet) {
    ctx.strokeStyle = fade(AQUA, 0.45)
    ctx.lineWidth = 6
    ctx.stroke()
  }
  ctx.strokeStyle = hook.magnet ? "#fff3b0" : "#ffffff"
  ctx.lineWidth = 2.2
  ctx.stroke()
  if (slack) return
  drawFish(ctx, hook.stage, { x, y, time, pose: "hung", gold: hook.bonus > 0 })
}

/** Show that pressing dives, until the first cast. */
function drawInvite(ctx: Ctx, game: Fishing, time: number): void {
  if (game.started) return
  for (const index of [0, 1, 2]) {
    const way = (time * 0.7 + index / 3) % 1
    const tip = { x: HOLE_X, y: ICE_BOTTOM + 52 + way * 150 }
    const alpha = Math.sin(way * Math.PI)
    additive(ctx, () => drawGlow(ctx, { x: tip.x, y: tip.y - 9 }, 34, AQUA, alpha * 0.6))
    drawChevron(ctx, tip, Math.PI / 2, 22, "#d8fbff", alpha)
  }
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
  drawSky(ctx, span, -view.top / view.scale - 20, view.scale)
  drawWater(ctx, game, span, view.scale, time)
  drawCurrent(ctx, game, span, time)
  drawFrenzyWater(ctx, game, span, time)
  for (const fish of game.fish.toSorted((a, b) => b.stage - a.stage)) {
    if (hook.phase === "rise" && fish.stage === hook.stage) {
      drawPartner(ctx, fish, fitOf(hook.stage, game.hole) === "fits", time)
    }
    if (isThreat(game, fish)) {
      const pulse = pulseOf(time, 16)
      drawFishLight(ctx, fish, 22 + pulse * 9, CRIMSON, 0.8 + pulse * 0.2)
    }
    const y = fish.y + Math.sin(time * 2 + fish.id) * 2
    const seen = Math.min(1, fish.age * 6)
    ctx.globalAlpha = hook.phase === "dive" ? 0.55 * seen : seen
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
  // No other fish may cover a warning.
  for (const fish of game.fish) if (isThreat(game, fish)) drawWarning(ctx, fish, time)
  drawInvite(ctx, game, time)
  drawMagnet(ctx, game, time)
  const angler = poseAngler(time)
  const above = hook.phase === "land" || hook.phase === "ready"
  if (!above) drawLineAndCatch(ctx, game, angler.rod, fx)
  drawGuide(ctx, game, time)
  drawPot(ctx, game, time)
  drawIce(ctx, game, span, time)
  if (above) drawLineAndCatch(ctx, game, angler.rod, fx)
  drawAngler(ctx, angler, time)
  drawGauges(ctx, game, time)
  drawFx(ctx, fx)
  ctx.restore()
}
