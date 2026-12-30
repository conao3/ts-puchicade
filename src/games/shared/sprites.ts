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
