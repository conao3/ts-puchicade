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

/** What happens to a run. A run that nobody touches reports nothing. */
export type RunEvents = {
  /** The first press or key of a run. */
  onStart?: () => void
  onFinish?: (run: { score: number; stage: number; durationMs: number }) => void
  /** The run was left before its end. */
  onAbort?: (run: { durationMs: number; reason: "restart" | "detach" }) => void
}

/** Runs one game after another, and connects them to the page. */
export function createMachine(
  slug: string,
  start: Reading,
  firstLang: Lang,
  { onStart, onFinish, onAbort }: RunEvents = {},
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
  let runs = 0
  let counted = false
  /** Time that the run was played. Before the first input and in a pause it stands still. */
  let activeSeconds = 0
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
    onStart?.()
  }

  const activeMs = () => Math.round(activeSeconds * 1000)

  const abort = (reason: "restart" | "detach") => {
    if (touched && !hud.state.over) onAbort?.({ durationMs: activeMs(), reason })
    touched = false
    activeSeconds = 0
  }

  const cancel = () => {
    press = null
    keys.clear()
    play?.cancel()
  }

  const restart = () => {
    commit()
    cancel()
    abort("restart")
    counted = false
    prevRecord = record?.current().bestScore ?? 0
    runs += 1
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
      abort("detach")
      module = null
      play = null
    },
    activeMs,
    /** Goes up with every new run. */
    runs: () => runs,
    /** Somebody plays: after the first input, and before the end. */
    isActive: () => play !== null && touched && !hud.state.over,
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
        if (touched) activeSeconds += seconds
        const { score, stage, over } = play.read(lang)
        if (over) {
          cancel()
          commit()
          if (touched) onFinish?.({ score, stage, durationMs: activeMs() })
        }
        publish()
      }
      play.draw(ctx, seconds, calm)
    },
  }
}

export type Machine = ReturnType<typeof createMachine>
