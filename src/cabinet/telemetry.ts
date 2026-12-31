import type { TransitionResult } from "../ads/adBreak.ts"
import { DURATION_MAX_MS, MAX_SCORE, maxStageOf } from "../api/schema.ts"
import type { Device, PlayRequest, Slug } from "../api/schema.ts"
import type { Lang } from "../site.ts"
import type { RunEvents } from "./machine.ts"

/** Quick restarts wait until there are this many plays to report. */
const PLAYS_PER_REPORT = 5

const AD_COUNTERS = {
  viewed: "adViewed",
  skipped: "adSkipped",
  timeout: "adTimeout",
} as const satisfies Record<TransitionResult, keyof PlayRequest>

const COUNTERS = [
  "plays",
  "completed",
  "retries",
  "nextGames",
  "durationMs",
  "adViewed",
  "adSkipped",
  "adTimeout",
] as const satisfies readonly (keyof PlayRequest)[]

const emptyBatch = () => ({
  plays: 0,
  completed: 0,
  retries: 0,
  nextGames: 0,
  durationMs: 0,
  scoreSum: 0,
  maxScore: 0,
  adViewed: 0,
  adSkipped: 0,
  adTimeout: 0,
  stages: new Map<number, number>(),
})

const newRun = () => ({
  started: false,
  /** Whether a batch already has the play. */
  playCounted: false,
  /** How much of the duration a batch already has. */
  flushedMs: 0,
  finished: false,
})

/** The server refuses a whole batch for one number out of range. */
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.trunc(value)))

/**
 * Collects what happens on one game page and sends it only when a run is over
 * and left, or when the page goes away. Nothing is sent while a run is played.
 */
export function createRunTelemetry({
  slug,
  lang,
  device,
  send,
}: {
  slug: Slug
  lang: () => Lang
  device: () => Device
  send: (batch: PlayRequest) => void
}) {
  let run = newRun()
  let pending = emptyBatch()

  /** Add the play and the time that no batch has yet. */
  const addProgress = (durationMs: number) => {
    if (!run.playCounted) pending.plays += 1
    run.playCounted = true
    const total = Math.max(run.flushedMs, durationMs)
    pending.durationMs += total - run.flushedMs
    run.flushedMs = total
  }

  const flush = () => {
    if (COUNTERS.every((name) => pending[name] === 0)) return
    const { stages, ...batch } = pending
    // The page may call this again before the request is on its way.
    pending = emptyBatch()
    send({
      slug,
      ...batch,
      durationMs: clamp(batch.durationMs, 0, DURATION_MAX_MS),
      stages: [...stages].map(([stage, count]) => ({ stage, count })),
      ...(batch.plays > 0 ? { lang: lang(), device: device() } : {}),
    })
  }

  return {
    onStart: () => {
      run = { ...newRun(), started: true }
    },
    /** The way out of the result follows, so this waits for it. */
    onFinish: ({ score, stage, durationMs }) => {
      if (!run.started || run.finished) return
      addProgress(durationMs)
      run.finished = true
      const points = clamp(score, 0, MAX_SCORE)
      const reached = clamp(stage, 1, maxStageOf(slug))
      pending.completed += 1
      pending.scoreSum += points
      pending.maxScore = Math.max(pending.maxScore, points)
      pending.stages.set(reached, (pending.stages.get(reached) ?? 0) + 1)
    },
    onAbort: ({ durationMs, reason }) => {
      if (!run.started || run.finished) return
      addProgress(durationMs)
      // The next run may be one that nobody touches, so nothing of this one stays.
      run = newRun()
      if (reason === "restart") pending.retries += 1
      if (reason === "detach" || pending.plays >= PLAYS_PER_REPORT) flush()
    },
    /** A result was left. Its run may be one that nobody touched, which only counts the ad. */
    onTransition: (name: "retry" | "next-game", ad: TransitionResult) => {
      if (run.started) pending[name === "retry" ? "retries" : "nextGames"] += 1
      pending[AD_COUNTERS[ad]] += 1
      run = newRun()
      flush()
    },
    /** The page may never come back. If it does, the run goes on and only the rest is added. */
    onHide: (durationMs: number) => {
      if (run.started && !run.finished) addProgress(durationMs)
      flush()
    },
    flush,
  } satisfies Required<RunEvents> & Record<string, unknown>
}

export type RunTelemetry = ReturnType<typeof createRunTelemetry>
