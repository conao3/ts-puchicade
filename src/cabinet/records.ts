import * as z from "zod"

const count = z.int().nonnegative()
/** Loose, so that a page from an older deploy keeps the fields it does not know. */
const Schema = z.looseObject({
  bestScore: count,
  bestStage: count,
  plays: count,
  updatedAt: z.number().nonnegative(),
})
export type GameRecord = z.infer<typeof Schema>
export type RecordStorage = Pick<Storage, "getItem" | "setItem">

export type Result = { score: number; stage: number; plays: number }

export const recordKey = (slug: string): string => `games.${slug}.v1`

const EMPTY: GameRecord = { bestScore: 0, bestStage: 0, plays: 0, updatedAt: 0 }

type Stored = { raw: string | null; record: GameRecord }

/** Throws when the stored text is not a record. */
function read(storage: RecordStorage, slug: string): Stored {
  const raw = storage.getItem(recordKey(slug))
  return { raw, record: raw === null ? EMPTY : Schema.parse(JSON.parse(raw)) }
}

const merge = (record: GameRecord, { score, stage, plays }: Result, now: number): GameRecord => ({
  ...record,
  bestScore: Math.max(record.bestScore, score),
  bestStage: Math.max(record.bestStage, stage),
  plays: record.plays + plays,
  updatedAt: now,
})

/**
 * The best score of one game. Data that cannot be read stays as it is: the
 * record then lives in memory only.
 */
export function openRecord(slug: string, storage: RecordStorage | null, now = Date.now) {
  const key = recordKey(slug)
  let record = EMPTY
  let target = storage

  /** Another tab may have written since, so every update starts from the stored record. */
  const load = (): Stored | null => {
    if (!target) return null
    try {
      return read(target, slug)
    } catch {
      target = null
      return null
    }
  }

  const stored = load()
  if (stored) record = stored.record

  return {
    current: (): GameRecord => record,
    add: (result: Result): GameRecord => {
      const latest = load()
      record = merge(latest?.record ?? record, result, now())
      if (!latest || !target) return record
      try {
        const original = `${key}.original`
        if (latest.raw !== null && target.getItem(original) === null) {
          target.setItem(original, latest.raw)
        }
        target.setItem(key, JSON.stringify(record))
      } catch {
        target = null
      }
      return record
    },
  }
}

/** Reading localStorage throws when the browser blocks site data. */
export function browserStorage(): RecordStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
