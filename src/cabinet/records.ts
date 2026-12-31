import * as z from "zod"
import { normalizePlayerName } from "../api/schema.ts"

const count = z.int().nonnegative()
/** Loose, so that a page from an older deploy keeps the fields it does not know. */
const Schema = z.looseObject({
  bestScore: count,
  bestStage: count,
  plays: count,
  updatedAt: z.number().nonnegative(),
  /** Scores of the best run in steps of PACE_STEP_S. */
  bestPace: z.array(count).optional(),
})
export type GameRecord = z.infer<typeof Schema>
export type RecordStorage = Pick<Storage, "getItem" | "setItem">

export type Result = { score: number; stage: number; plays: number; pace?: number[] }

export const recordKey = (slug: string): string => `games.${slug}.v1`

const EMPTY: GameRecord = { bestScore: 0, bestStage: 0, plays: 0, updatedAt: 0 }

const merge = (
  record: GameRecord,
  { score, stage, plays, pace }: Result,
  now: number,
): GameRecord => ({
  ...record,
  bestScore: Math.max(record.bestScore, score),
  bestStage: Math.max(record.bestStage, stage),
  plays: record.plays + plays,
  updatedAt: now,
  ...(pace && pace.length > 0 && score >= record.bestScore ? { bestPace: pace } : {}),
})

/**
 * One value under one key. Data that cannot be read stays as it is: the value
 * then lives in memory only.
 */
function openStored<T extends object>(
  key: string,
  schema: z.ZodType<T>,
  first: T,
  storage: RecordStorage | null,
) {
  let value = first
  let target = storage

  /** Another tab may have written since, so every update starts from the stored value. */
  const load = (): { raw: string | null; value: T } | null => {
    if (!target) return null
    try {
      const raw = target.getItem(key)
      return { raw, value: raw === null ? first : schema.parse(JSON.parse(raw)) }
    } catch {
      target = null
      return null
    }
  }

  value = load()?.value ?? first

  return {
    current: (): T => value,
    update: (change: (latest: T) => T): T => {
      const latest = load()
      value = change(latest?.value ?? value)
      if (!latest || !target) return value
      try {
        const original = `${key}.original`
        if (latest.raw !== null && target.getItem(original) === null) {
          target.setItem(original, latest.raw)
        }
        target.setItem(key, JSON.stringify(value))
      } catch {
        target = null
      }
      return value
    },
  }
}

/** The best score of one game. */
export function openRecord(slug: string, storage: RecordStorage | null, now = Date.now) {
  const { current, update } = openStored(recordKey(slug), Schema, EMPTY, storage)
  return {
    current,
    add: (result: Result): GameRecord => update((record) => merge(record, result, now())),
  }
}

export const SOUND_KEY = "games.sound.v1"
const SoundSchema = z.looseObject({ muted: z.boolean(), updatedAt: z.number().nonnegative() })
export type SoundChoice = z.infer<typeof SoundSchema>

/** Whether the player turned the sound off, for all games. */
export function openSoundChoice(storage: RecordStorage | null, now = Date.now) {
  const first: SoundChoice = { muted: false, updatedAt: 0 }
  const { current, update } = openStored(SOUND_KEY, SoundSchema, first, storage)
  return {
    muted: (): boolean => current().muted,
    setMuted: (muted: boolean): void => {
      update((choice) => ({ ...choice, muted, updatedAt: now() }))
    },
  }
}

export const PROFILE_KEY = "games.profile.v1"
const ProfileSchema = z.looseObject({
  playerId: z.uuid(),
  name: z.string(),
  updatedAt: z.number().nonnegative(),
})
export type PlayerProfile = z.infer<typeof ProfileSchema>

/** crypto.randomUUID is missing on a page without HTTPS. */
function newPlayerId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")
}

/** Who the player is in the rankings. Nothing is stored before the first name. */
export function openPlayerProfile(storage: RecordStorage | null, now = Date.now) {
  const first: PlayerProfile = { playerId: newPlayerId(), name: "", updatedAt: 0 }
  const { current, update } = openStored(PROFILE_KEY, ProfileSchema, first, storage)
  return {
    playerId: (): string => current().playerId,
    name: (): string => current().name,
    saveName: (name: string): PlayerProfile =>
      update((profile) => ({ ...profile, name: normalizePlayerName(name), updatedAt: now() })),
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
