import type { Vec, View } from "./view.ts"

type Placing = Pick<View, "scale" | "left" | "top">

/** Returns the picture, or null until it can be drawn. */
export type Sprite = () => HTMLImageElement | null

const listeners = new Set<() => void>()

/** Start loading a picture. Node has no Image, so there it never becomes ready. */
export function loadSprite(url: string): Sprite {
  if (typeof Image === "undefined") return () => null
  const image = new Image()
  image.decoding = "async"
  image.addEventListener("load", () => {
    for (const listener of listeners) listener()
  })
  image.src = url
  return () => (image.complete && image.naturalWidth > 0 ? image : null)
}

/** Call back whenever one more picture is ready. Returns a function that stops this. */
export function onSpritesLoaded(callback: () => void): () => void {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}

export const MAX_PIXEL_RATIO = 2
let ratioCap = MAX_PIXEL_RATIO

/** Pixels of the game canvas per CSS px. The cached layers use the same number. */
export const canvasRatio = (): number =>
  typeof window === "undefined" ? 1 : Math.min(ratioCap, window.devicePixelRatio || 1)

export const capCanvasRatio = (cap: number): void => {
  ratioCap = cap
}

type Box = Vec & { width: number; height: number }

/** Floats must not add a pixel to an edge that is a whole number. */
const EDGE = 1e-6

/** The device pixels that a box in field units covers, and where the field begins in them. */
export function pixelBox({ scale, left, top }: Placing, ratio: number, box: Box) {
  const zoom = scale * ratio
  const origin = { x: left * ratio, y: top * ratio }
  const x = Math.floor(origin.x + box.x * zoom + EDGE)
  const y = Math.floor(origin.y + box.y * zoom + EDGE)
  return {
    zoom,
    origin,
    x,
    y,
    width: Math.ceil(origin.x + (box.x + box.width) * zoom - EDGE) - x,
    height: Math.ceil(origin.y + (box.y + box.height) * zoom - EDGE) - y,
  }
}

/**
 * Keep a static layer on an offscreen canvas until the key or the view changes.
 *
 * The layer has the pixel grid of the game canvas. At rest it is copied pixel by pixel, which is
 * sharp and cheap. The shake scales it. With parts, which are boxes that hold everything there is
 * to see, a copy skips the clear rest. Returns false when there is no canvas to keep the layer on,
 * so that the caller draws it directly.
 */
export function cachedLayer() {
  let held: { key: string; canvas: HTMLCanvasElement } | null = null
  return (
    ctx: CanvasRenderingContext2D,
    key: string,
    view: Placing,
    box: Box,
    draw: (ctx: CanvasRenderingContext2D) => void,
    parts?: readonly Box[],
  ): boolean => {
    if (typeof document === "undefined") return false
    const ratio = canvasRatio()
    const { zoom, origin, x, y, width, height } = pixelBox(view, ratio, box)
    if (width <= 0 || height <= 0) return false
    const fullKey = `${key}@${zoom}:${origin.x}:${origin.y}:${width}x${height}`
    if (held?.key !== fullKey) {
      const canvas = held?.canvas ?? document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      const layer = canvas.getContext("2d")
      if (!layer) return false
      layer.setTransform(zoom, 0, 0, zoom, origin.x - x, origin.y - y)
      draw(layer)
      held = { key: fullKey, canvas }
    }
    const { canvas } = held
    const now = ctx.getTransform()
    const still =
      Math.abs(now.a - zoom) < 1e-4 &&
      Math.abs(now.e - origin.x) < 0.01 &&
      Math.abs(now.f - origin.y) < 0.01
    if (!still) {
      const at = { x: (x - origin.x) / zoom, y: (y - origin.y) / zoom }
      ctx.drawImage(canvas, at.x, at.y, width / zoom, height / zoom)
      return true
    }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (parts) {
      for (const part of parts) {
        // Parts that touch share an edge, so both round it in the same way.
        const left = Math.max(x, Math.round(origin.x + part.x * zoom))
        const top = Math.max(y, Math.round(origin.y + part.y * zoom))
        const wide = Math.min(x + width, Math.round(origin.x + (part.x + part.width) * zoom)) - left
        const high =
          Math.min(y + height, Math.round(origin.y + (part.y + part.height) * zoom)) - top
        if (wide <= 0 || high <= 0) continue
        ctx.drawImage(canvas, left - x, top - y, wide, high, left, top, wide, high)
      }
    } else {
      ctx.drawImage(canvas, x, y)
    }
    ctx.restore()
    return true
  }
}
