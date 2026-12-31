import { Store } from "@tanstack/store"
import { browserStorage, openPlayerProfile } from "../cabinet/records.ts"
import {
  ErrorResponseSchema,
  LeaderboardResponseSchema,
  PlayResponseSchema,
  StatsResponseSchema,
  SubmitScoreResponseSchema,
  isPlayerName,
  normalizePlayerName,
} from "./schema.ts"
import type {
  LeaderboardEntry,
  PlayRequest,
  Slug,
  StatsResponse,
  SubmitScoreRequest,
  SubmitScoreResponse,
} from "./schema.ts"

const TIMEOUT_MS = 10_000

export type Board = {
  totalEntries: number
  entries: readonly LeaderboardEntry[]
  self: LeaderboardEntry | null
}

type Live = {
  stats: StatsResponse | null
  /** Plays per game. A count only grows, so a late answer cannot lower it. */
  plays: Readonly<Record<Slug, number>>
  /** null when the ranking cannot be reached. */
  boards: Readonly<Record<Slug, Board | null>>
}

/** What the server said last. It is empty in the prerendered page. */
export const liveStore = new Store<Live>({ stats: null, plays: {}, boards: {} })

const withPlays = (live: Live, slug: Slug, plays: number): Live["plays"] => ({
  ...live.plays,
  [slug]: Math.max(plays, live.plays[slug] ?? 0),
})

let profile: ReturnType<typeof openPlayerProfile> | null = null
/** One profile for the whole page, so that every part sends the same id without storage. */
export const playerProfile = () => (profile ??= openPlayerProfile(browserStorage()))

type Schema<T> = { parse: (value: unknown) => T }

const urlOf = (path: string): string => `${PAGE_BASE}api/${path}`

const request = (path: string, init: RequestInit = {}): Promise<Response> =>
  fetch(urlOf(path), { signal: AbortSignal.timeout(TIMEOUT_MS), ...init })

async function read<T>(path: string, schema: Schema<T>): Promise<T> {
  const response = await request(path)
  if (!response.ok) throw new Error(`${path} returned ${response.status}`)
  return schema.parse(await response.json())
}

const postInit = (body: object): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
})

/** The last report. It never rejects. */
let reporting: Promise<void> = Promise.resolve()

/**
 * The pages work without the API, so a failure only leaves the counts out. The
 * report of a game that was just left comes first, so that its plays are in the
 * answer. A report has no time limit of its own, so the wait for it has one.
 */
export async function fetchStats(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TIMEOUT_MS)
  })
  await Promise.race([reporting, limit])
  clearTimeout(timer)
  try {
    const stats = await read("stats", StatsResponseSchema)
    liveStore.setState((live) => ({ ...live, stats }))
  } catch {
    // The site is offline or served without the Worker.
  }
}

/** A time limit would also end a report that outlives its page, so there is none. */
async function sendPlays(batch: PlayRequest): Promise<void> {
  const { slug } = batch
  try {
    const response = await fetch(urlOf("plays"), { ...postInit(batch), keepalive: true })
    if (!response.ok) return
    const { plays } = PlayResponseSchema.parse(await response.json())
    liveStore.setState((live) => ({ ...live, plays: withPlays(live, slug, plays) }))
  } catch {
    // The game goes on without the count.
  }
}

/** Add the runs of a page to the statistics. */
export function reportPlays(batch: PlayRequest): Promise<void> {
  reporting = sendPlays(batch)
  return reporting
}

/** A ranking that was asked for before a submission is older than its answer. */
let submissions = 0

export async function fetchLeaderboard(
  slug: Slug,
  playerId: string,
  limit?: number,
): Promise<void> {
  const query = new URLSearchParams({ slug, playerId })
  if (limit !== undefined) query.set("limit", String(limit))
  const asked = submissions
  try {
    const { plays, totalEntries, entries, self } = await read(
      `leaderboard?${query}`,
      LeaderboardResponseSchema,
    )
    liveStore.setState((live) => ({
      ...live,
      plays: withPlays(live, slug, plays),
      boards:
        asked === submissions
          ? { ...live.boards, [slug]: { totalEntries, entries, self } }
          : live.boards,
    }))
  } catch {
    liveStore.setState((live) => ({
      ...live,
      boards: { ...live.boards, [slug]: live.boards[slug] ?? null },
    }))
  }
}

export type SubmitError = "invalid_name" | "network" | "server"
export type SubmitResult =
  | { ok: true; data: SubmitScoreResponse }
  | { ok: false; error: SubmitError }

export async function submitScore(run: SubmitScoreRequest): Promise<SubmitResult> {
  const name = normalizePlayerName(run.name)
  if (!isPlayerName(name)) return { ok: false, error: "invalid_name" }
  let response: Response
  try {
    response = await request("leaderboard", postInit({ ...run, name }))
  } catch {
    return { ok: false, error: "network" }
  }
  try {
    const body: unknown = await response.json()
    if (!response.ok) {
      const { error } = ErrorResponseSchema.parse(body)
      return { ok: false, error: error === "invalid_name" ? error : "server" }
    }
    const data = SubmitScoreResponseSchema.parse(body)
    const { totalEntries, entries, entry } = data
    submissions += 1
    liveStore.setState((live) => ({
      ...live,
      boards: { ...live.boards, [run.slug]: { totalEntries, entries, self: entry } },
    }))
    return { ok: true, data }
  } catch {
    return { ok: false, error: "server" }
  }
}
