import { Store, shallow } from "@tanstack/store"
import type { Size, Vec } from "../games/shared/view.ts"
import type { Lang } from "../site.ts"
import { closePace, ghostDeltaAt, notePace } from "./pace.ts"
import type { Drag, Play, PlayModule, Reading } from "./play.ts"
import { browserStorage, openRecord } from "./records.ts"

const MAX_FRAME_S = 0.05
/** Ignore taps right after the end, so that the result can be read. */
export const RESULT_GUARD_S = 0.35

export type Hud = Reading & {
  record: number
  /** The best score before this run. */
  prevRecord: number
  /** Points ahead of the best run at the same time, or null without a ghost to race. */
  ghostDelta: number | null
}

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!

/**
 * Runs one game after another, and connects them to the page. onPlayStart gets
 * the first press or key of every run, so a visit without play does not count.
 */
export function createMachine(
  slug: string,
  start: Reading,
  firstLang: Lang,
  onPlayStart?: () => void,
) {
  const hud = new Store<Hud>({ ...start, record: 0, prevRecord: 0, ghostDelta: null })
  const keys = new Set<string>()
  let lang = firstLang
  let size: Size = { width: 390, height: 580 }
  let module: PlayModule | null = null
  let play: Play | null = null
  let press: (Drag & { id: number }) | null = null
  let record: ReturnType<typeof openRecord> | null = null
  let touched = false
  let counted = false
  let overSeconds = 0
  let prevRecord = 0
  let prevPace: readonly number[] = []
  let pace: number[] = []
  /** Seconds since the first press of this run. */
  let activeSeconds = 0

  const publish = () => {
    if (!play) return
    const reading = play.read(lang)
    const racing = touched && !reading.over
    const next: Hud = {
      ...reading,
      record: record?.current().bestScore ?? 0,
      prevRecord,
      ghostDelta: racing ? ghostDeltaAt(prevPace, activeSeconds, reading.score) : null,
    }
    if (!shallow(next, hud.state)) hud.setState(() => next)
  }

  /** Save the run once, and again only when it improved. */
  const commit = () => {
    if (!play || !record || !touched) return
    const { score, stage } = play.read(lang)
    const { bestScore, bestStage } = record.current()
    if (counted && score <= bestScore && stage <= bestStage) return
    const result = { score, stage, plays: counted ? 0 : 1 }
    record.add(score > 0 ? { ...result, pace: closePace(pace, score) } : result)
    counted = true
  }

  const touch = () => {
    if (touched) return
    touched = true
    onPlayStart?.()
  }

  const cancel = () => {
    press = null
    keys.clear()
    play?.cancel()
  }

  const restart = () => {
    commit()
    cancel()
    touched = false
    counted = false
    overSeconds = 0
    activeSeconds = 0
    pace = []
    prevRecord = record?.current().bestScore ?? 0
    prevPace = record?.current().bestPace ?? []
    play = module?.open({ size, seed: newSeed(), lang: () => lang }) ?? null
    publish()
  }

  /** Restart from the result, unless it has just appeared. */
  const retry = () => {
    if (!hud.state.over || overSeconds > RESULT_GUARD_S) restart()
  }

  return {
    hud,
    attach: (loaded: PlayModule) => {
      module = loaded
      record = openRecord(slug, browserStorage())
      restart()
    },
    detach: () => {
      commit()
      cancel()
      module = null
      play = null
    },
    commit,
    cancel,
    restart,
    retry,
    setLang: (next: Lang) => {
      lang = next
      publish()
    },
    resize: (next: Size) => {
      size = next
      play?.resize(next)
    },
    /** A new press replaces one that never got its release. */
    pointerDown: (id: number, at: Vec, mouse: boolean) => {
      if (!play) return
      if (hud.state.over) {
        retry()
        return
      }
      if (press) play.cancel()
      press = { id, from: at, last: at, startedAt: performance.now(), mouse }
      touch()
      play.press(at)
    },
    pointerMove: (id: number, at: Vec) => {
      if (press && press.id !== id) return
      play?.move(at, press)
      if (press) press.last = at
    },
    pointerUp: (id: number, at: Vec) => {
      if (press?.id !== id) return
      const drag = press
      press = null
      play?.release(at, drag)
    },
    pointerLost: (id: number) => {
      if (press?.id === id) cancel()
    },
    /** Returns true when the game or its result uses the key. */
    key: (key: string, down: boolean, repeat = false): boolean => {
      const used = module?.keys?.has(key) ?? false
      if (hud.state.over) {
        // A key held since the run ended repeats, and must not skip the result.
        const fresh = down && !repeat
        if (fresh && key === "enter") restart()
        if (fresh && key === " ") retry()
        return used || key === "enter" || key === " "
      }
      if (!used) return false
      if (down) {
        keys.add(key)
        touch()
      } else {
        keys.delete(key)
      }
      return true
    },
    frame: (ctx: CanvasRenderingContext2D, elapsed: number, calm: boolean) => {
      if (!play) return
      const seconds = Math.min(MAX_FRAME_S, Math.max(0, elapsed))
      if (hud.state.over) {
        overSeconds += seconds
      } else {
        play.step(seconds, { held: press !== null, keys })
        const { score, over } = play.read(lang)
        if (touched) {
          activeSeconds += seconds
          notePace(pace, activeSeconds, score)
        }
        if (over) {
          cancel()
          commit()
        }
        publish()
      }
      play.draw(ctx, seconds, calm)
    },
  }
}

export type Machine = ReturnType<typeof createMachine>
