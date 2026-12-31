import { afterEach, describe, expect, it } from "vite-plus/test"
import {
  MAX_FLARES,
  MAX_RINGS,
  MAX_SPARKS,
  createFx,
  drawFx,
  elapse,
  flare,
  ring,
  scatter,
  trim,
  updateFx,
} from "../src/games/shared/fx.ts"
import {
  MAX_PIXEL_RATIO,
  cachedLayer,
  canvasRatio,
  capCanvasRatio,
  pixelBox,
} from "../src/games/shared/sprites.ts"
import { fakeCanvas } from "./canvas.ts"

const AT = { x: 100, y: 200 }

describe("effects", () => {
  it("ages items and drops the finished ones in the same list", () => {
    const items = [0.1, 0.5, 0.2, 0.9].map((life) => ({ life }))
    const [, second, , fourth] = items
    elapse(items, 0.3)
    expect(items).toEqual([second, fourth])
    expect(items.map(({ life }) => life.toFixed(1))).toEqual(["0.2", "0.6"])
  })

  it("trims the weakest items, the oldest first, and keeps the order", () => {
    const items = [3, 1, 2, 1, 5].map((power, id) => ({ id, power }))
    trim(items, 9, ({ power }) => power)
    expect(items).toHaveLength(5)
    trim(items, 4, ({ power }) => power)
    expect(items.map(({ id }) => id)).toEqual([0, 2, 3, 4])
    trim(items, 2, ({ power }) => power)
    expect(items.map(({ id }) => id)).toEqual([0, 4])
  })

  it("limits what stacks up when bursts meet, and draws the rest", () => {
    const fx = createFx()
    for (let index = 0; index < 12; index += 1) {
      flare(fx, AT, 100 + index * 10, "#ffd83d", 4, 0.5)
      ring(fx, AT, 10, 100, "#ffd83d", 0.4 + index * 0.01)
      for (const kind of ["orb", "star", "streak", "shard", "bubble", "confetti"] as const) {
        scatter(fx, AT, 10, 300, ["#ff5c8a", "#ffffff"], { kind })
      }
    }
    const longest = Math.max(...fx.sparks.map(({ life }) => life))
    updateFx(fx, 0.01)
    expect(fx.sparks).toHaveLength(MAX_SPARKS)
    expect(Math.max(...fx.sparks.map(({ life }) => life))).toBeCloseTo(longest - 0.01)
    expect(fx.rings).toHaveLength(MAX_RINGS)
    expect(fx.flares.map(({ radius }) => radius)).toEqual([200, 210].slice(-MAX_FLARES))
    expect(() => drawFx(fakeCanvas().ctx, fx)).not.toThrow()
    updateFx(fx, 5)
    expect([fx.sparks, fx.rings, fx.flares].map((list) => list.length)).toEqual([0, 0, 0])
  })
})

describe("cached layers", () => {
  afterEach(() => {
    capCanvasRatio(MAX_PIXEL_RATIO)
    Reflect.deleteProperty(globalThis, "window")
  })

  it("covers whole pixels around a box", () => {
    const view = { scale: 1.04, left: 3.3, top: 40.7 }
    const box = pixelBox(view, 2, { x: -12, y: -12, width: 384, height: 524 })
    for (const value of [box.x, box.y, box.width, box.height])
      expect(Number.isInteger(value)).toBe(true)
    expect(box.x).toBeLessThanOrEqual(6.6 - 12 * 2.08)
    expect(box.x + box.width).toBeGreaterThanOrEqual(6.6 + 372 * 2.08)
    expect(box.width).toBeLessThan(384 * 2.08 + 2)
  })

  it("does not add a pixel to a box that fits exactly", () => {
    const view = { scale: 1.0372340425531914, left: 8.297872340425556, top: 47.2 }
    const { scale, left, top } = view
    const size = { width: 390 / scale, height: 560 / scale }
    const box = pixelBox(view, 2, { x: -left / scale, y: -top / scale, ...size })
    expect([box.x, box.y].map(Math.abs)).toEqual([0, 0])
    expect([box.width, box.height]).toEqual([780, 1120])
  })

  it("follows the ratio of the canvas, up to the cap", () => {
    expect(canvasRatio()).toBe(1)
    Reflect.set(globalThis, "window", { devicePixelRatio: 3 })
    expect(canvasRatio()).toBe(2)
    capCanvasRatio(1.5)
    expect(canvasRatio()).toBe(1.5)
    Reflect.set(globalThis, "window", { devicePixelRatio: 1 })
    expect(canvasRatio()).toBe(1)
  })

  it("leaves the drawing to the caller without a document", () => {
    const box = { x: 0, y: 0, width: 9, height: 9 }
    const view = { scale: 1, left: 0, top: 0 }
    expect(cachedLayer()(fakeCanvas().ctx, "key", view, box, () => {})).toBe(false)
  })
})
