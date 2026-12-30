import type { Lang } from "../site.ts"
import type { Size, Vec } from "../games/shared/view.ts"

/** What the cabinet shows around the canvas. */
export type Reading = {
  score: number
  /** The highest stage of this run. */
  stage: number
  /** The highest stage that the game has. */
  maxStage: number
  /** Seconds left, or null in a game without a clock. */
  seconds: number | null
  /** 0 to 100, or null in a game that cannot overflow. */
  danger: number | null
  hint: string
  over: boolean
}

/** Points are CSS px in the canvas. */
export type Drag = { from: Vec; last: Vec; startedAt: number; mouse: boolean }

export type Input = { held: boolean; keys: ReadonlySet<string> }

/** One run of a game, from the first frame to the result. */
export type Play = {
  resize: (size: Size) => void
  press: (at: Vec) => void
  /** drag is null while a mouse moves without a button. */
  move: (at: Vec, drag: Drag | null) => void
  release: (at: Vec, drag: Drag) => void
  /** Forget a press that will not get a release. */
  cancel: () => void
  step: (seconds: number, input: Input) => void
  draw: (ctx: CanvasRenderingContext2D, seconds: number, calm: boolean) => void
  read: (lang: Lang) => Reading
}

export type OpenOptions = { size: Size; seed: number; lang: () => Lang }

/** The exports of src/games/<slug>/play.ts. */
export type PlayModule = {
  open: (options: OpenOptions) => Play
  /** Keys that the game takes from the page, in lower case. */
  keys?: ReadonlySet<string>
  drawIcon: (ctx: CanvasRenderingContext2D, stage: number, x: number, y: number, r: number) => void
}

export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y)
