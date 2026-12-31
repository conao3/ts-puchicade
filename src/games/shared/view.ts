export type Vec = { x: number; y: number }
export type Size = { width: number; height: number }

/** Height of the growth strip at the top of the canvas, in CSS px. */
export const STRIP_PX = 34
/** Sky clearance above the field origin, for gauges and blade icons. */
export const FIELD_TOP = 28
/** Every game draws in a field this wide. The view adds a small margin. */
export const WIDTH = 360
const FIELD_WIDTH = WIDTH + 16
const FIELD_FOOT = 14
const FLOOR_MIN = 500
const FLOOR_MAX = 640

export type View = Size & {
  scale: number
  /** Where the field origin is, in CSS px. */
  left: number
  top: number
}

/** Taller screens get a deeper field. */
export function floorFor({ width, height }: Size): number {
  const floor = (height - STRIP_PX) / (width / FIELD_WIDTH) - FIELD_FOOT - FIELD_TOP
  return Math.round(Math.max(FLOOR_MIN, Math.min(FLOOR_MAX, floor)))
}

export function fitView({ width, height }: Size, floorY: number): View {
  const scale = Math.min(
    width / FIELD_WIDTH,
    (height - STRIP_PX) / (floorY + FIELD_FOOT + FIELD_TOP),
  )
  return {
    width,
    height,
    scale,
    left: (width - WIDTH * scale) / 2,
    top: height - (floorY + FIELD_FOOT) * scale,
  }
}

export const toField = (view: View, { x, y }: Vec): Vec => ({
  x: (x - view.left) / view.scale,
  y: (y - view.top) / view.scale,
})

export const toScreen = (view: View, { x, y }: Vec): Vec => ({
  x: view.left + x * view.scale,
  y: view.top + y * view.scale,
})
