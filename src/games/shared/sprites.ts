/** Returns the picture, or null until it can be drawn. */
export type Sprite = () => HTMLImageElement | null

const listeners = new Set<() => void>()

/** Start loading a picture. Node has no Image, so there it never becomes ready. */
export function loadSprite(url: string): Sprite {
  if (typeof Image === "undefined") return () => null
  const image = new Image()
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

/** Cache a static layer on an offscreen canvas until the key changes. */
export function cachedLayer(): (
  key: string,
  width: number,
  height: number,
  scale: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) => HTMLCanvasElement | null {
  let held: { key: string; canvas: HTMLCanvasElement } | null = null
  return (key, width, height, scale, draw) => {
    if (typeof document === "undefined" || width <= 0 || height <= 0) return null
    const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1)
    const pixelScale = Math.max(1, scale * dpr)
    const fullKey = `${key}@${pixelScale.toFixed(2)}`
    if (held?.key === fullKey) return held.canvas
    const canvas = held?.canvas ?? document.createElement("canvas")
    canvas.width = Math.ceil(width * pixelScale)
    canvas.height = Math.ceil(height * pixelScale)
    const layer = canvas.getContext("2d")
    if (!layer) return null
    layer.setTransform(pixelScale, 0, 0, pixelScale, 0, 0)
    draw(layer)
    held = { key: fullKey, canvas }
    return canvas
  }
}
