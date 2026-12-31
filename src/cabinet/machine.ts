import { Store, shallow } from "@tanstack/store"
import type { Size, Vec } from "../games/shared/view.ts"
import type { Lang } from "../site.ts"
import type { Drag, Play, PlayModule, Reading } from "./play.ts"
import { browserStorage, openRecord } from "./records.ts"

const MAX_FRAME_S = 0.05
/** Ignore taps right after the end, so that the result can be read. */
export const RESULT_GUARD_S = 0.35

export type Hud = Reading & {
  record: number
  /** The best score before this run. */
  prevRecord: number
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
  const hud = new Store<Hud>({ ...start, record: 0, prevRecord: 0 })
  const keys = new Set<string>()
  let lang = firstLang
  let size: Size = { width: 390, height: 580 }
  let module: PlayModule | null = null
  let play: Play | null = null
  let press: (Drag & { id: number }) | null = null
  let record: ReturnType<typeof openRecord> | null = null
  let touched = false
  let counted = false
  let prevRecord = 0

  const publish = () => {
    if (!play) return
    const next: Hud = {
      ...play.read(lang),
      record: record?.current().bestScore ?? 0,
      prevRecord,
    }
    if (!shallow(next, hud.state)) hud.setState(() => next)
  }

  /** Save the run once, and again only when it improved. */
  const commit = () => {
    if (!play || !record || !touched) return
    const { score, stage } = play.read(lang)
    const { bestScore, bestStage } = record.current()
    if (counted && score <= bestScore && stage <= bestStage) return
    record.add({ score, stage, plays: counted ? 0 : 1 })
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
    prevRecord = record?.current().bestScore ?? 0
    play = module?.open({ size, seed: newSeed(), lang: () => lang }) ?? null
    publish()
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
      if (!play || hud.state.over) return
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
    /** Returns true when the game uses the key during an active run. */
    key: (key: string, down: boolean): boolean => {
      if (hud.state.over || !module?.keys?.has(key)) return false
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
      if (!hud.state.over) {
        play.step(seconds, { held: press !== null, keys })
        if (play.read(lang).over) {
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
