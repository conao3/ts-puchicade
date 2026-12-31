import {
  LEADERBOARD_LIMIT_DEFAULT,
  LEADERBOARD_LIMIT_MAX,
  PlayRequestSchema,
  PlayerIdSchema,
  SLUGS,
  SlugSchema,
  SubmitScoreRequestSchema,
} from "./api/schema.ts"
import type {
  LeaderboardEntry,
  LeaderboardResponse,
  PlayResponse,
  StatsResponse,
  SubmitScoreResponse,
} from "./api/schema.ts"
import { ORIGIN, SITE_BASE } from "./site.ts"

/** The parts of the Cloudflare runtime that this Worker uses. */
export type D1Row = Record<string, string | number>
export interface D1Result {
  results: D1Row[]
}
export interface D1PreparedStatement {
  bind(...values: (string | number)[]): D1PreparedStatement
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement
  /** Runs the statements in order in one transaction. */
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}
export interface Fetcher {
  fetch(request: Request): Promise<Response>
}
export interface Env {
  DB: D1Database
  ASSETS: Fetcher
}

const API_BASE = `${SITE_BASE}api/`

class ApiError extends Error {
  readonly status: number
  readonly headers: Record<string, string>
  constructor(status: number, code: string, headers: Record<string, string> = {}) {
    super(code)
    this.status = status
    this.headers = headers
  }
}

const json = (body: object, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  })

const rowsOf = (result: D1Result | undefined): D1Row[] => result?.results ?? []
const totalOf = (result: D1Result | undefined): number => Number(rowsOf(result)[0]?.total ?? 0)
/** The rows of a query that returns one number per game. */
const perSlug = (result: D1Result | undefined, column: string): Map<string, number> =>
  new Map(rowsOf(result).map((row) => [String(row.slug), Number(row[column])]))

const ENTRY = "player_id, player_name, score, stage, updated_at"
/** On a tie, the player who reached the score first is ahead. */
const BEST_FIRST = "ORDER BY score DESC, updated_at ASC, id ASC"

const topRows = (db: D1Database, slug: string, limit: number) =>
  db
    .prepare(`SELECT ${ENTRY} FROM leaderboard_entries WHERE slug = ? ${BEST_FIRST} LIMIT ?`)
    .bind(slug, limit)

const selfRow = (db: D1Database, slug: string, playerId: string) =>
  db
    .prepare(
      `SELECT ${ENTRY}, 1 + (
        SELECT COUNT(*) FROM leaderboard_entries AS other
        WHERE other.slug = own.slug AND (
          other.score > own.score
          OR (other.score = own.score AND other.updated_at < own.updated_at)
          OR (other.score = own.score AND other.updated_at = own.updated_at AND other.id < own.id)
        )
      ) AS rank
      FROM leaderboard_entries AS own WHERE slug = ? AND player_id = ?`,
    )
    .bind(slug, playerId)

const entryCount = (db: D1Database, slug: string) =>
  db.prepare("SELECT COUNT(*) AS total FROM leaderboard_entries WHERE slug = ?").bind(slug)

const allPlays = (db: D1Database) => db.prepare("SELECT slug, plays FROM play_stats")

/** The plays of every game on the site, also of those that nobody has played. */
function playsOf(result: D1Result | undefined) {
  const stored = perSlug(result, "plays")
  const plays = new Map(SLUGS.map((slug) => [slug, stored.get(slug) ?? 0]))
  return { plays, totalPlays: [...plays.values()].reduce((sum, count) => sum + count, 0) }
}

/** The id lets its owner change the entry, so it never leaves the Worker. */
const entryOf = (row: D1Row, rank: number, playerId: string | null): LeaderboardEntry => ({
  rank,
  name: String(row.player_name),
  score: Number(row.score),
  stage: Number(row.stage),
  updatedAt: Number(row.updated_at),
  isSelf: row.player_id === playerId,
})

const entriesOf = (result: D1Result | undefined, playerId: string | null) =>
  rowsOf(result).map((row, index) => entryOf(row, index + 1, playerId))

function selfOf(result: D1Result | undefined, playerId: string | null): LeaderboardEntry | null {
  const row = rowsOf(result)[0]
  return row ? entryOf(row, Number(row.rank), playerId) : null
}

type Schema<T> = {
  safeParse: (
    value: unknown,
  ) =>
    | { success: true; data: T }
    | { success: false; error: { issues: readonly { path: readonly PropertyKey[] }[] } }
}

async function readBody<T>(request: Request, schema: Schema<T>): Promise<T> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new ApiError(400, "invalid_json")
  }
  const parsed = schema.safeParse(body)
  if (parsed.success) return parsed.data
  const field = parsed.error.issues[0]?.path[0]
  throw new ApiError(400, `invalid_${String(field ?? "request")}`)
}

async function getStats(db: D1Database): Promise<StatsResponse> {
  const [plays, counts, ...tops] = await db.batch([
    allPlays(db),
    db.prepare("SELECT slug, COUNT(*) AS total FROM leaderboard_entries GROUP BY slug"),
    ...SLUGS.map((slug) => topRows(db, slug, 1)),
  ])
  const { plays: perGame, totalPlays } = playsOf(plays)
  const entries = perSlug(counts, "total")
  const games = SLUGS.map((slug, index) => {
    const [top] = entriesOf(tops[index], null)
    return [
      slug,
      {
        plays: perGame.get(slug) ?? 0,
        entries: entries.get(slug) ?? 0,
        top: top ? { name: top.name, score: top.score, stage: top.stage } : null,
      },
    ] as const
  })
  return { totalPlays, games: Object.fromEntries(games) }
}

/** The UTC day of the daily statistics. */
const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10)

async function postPlay(request: Request, db: D1Database, now: number): Promise<PlayResponse> {
  const batch = await readBody(request, PlayRequestSchema)
  const { slug, lang, device } = batch
  const day = dayOf(now)
  const stages = new Map<number, number>()
  for (const { stage, count } of batch.stages) stages.set(stage, (stages.get(stage) ?? 0) + count)
  const results = await db.batch([
    ...(batch.plays > 0
      ? [
          db
            .prepare(
              `INSERT INTO play_stats (slug, plays, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(slug) DO UPDATE SET
                plays = plays + excluded.plays,
                updated_at = excluded.updated_at`,
            )
            .bind(slug, batch.plays, now),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO daily_stats
          (day, slug, plays, completed, retries, next_games, duration_ms, score_sum, max_score,
          mobile_plays, desktop_plays, ja_plays, en_plays, ad_viewed, ad_skipped, ad_timeout,
          updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(day, slug) DO UPDATE SET
          plays = plays + excluded.plays,
          completed = completed + excluded.completed,
          retries = retries + excluded.retries,
          next_games = next_games + excluded.next_games,
          duration_ms = duration_ms + excluded.duration_ms,
          score_sum = score_sum + excluded.score_sum,
          max_score = MAX(max_score, excluded.max_score),
          mobile_plays = mobile_plays + excluded.mobile_plays,
          desktop_plays = desktop_plays + excluded.desktop_plays,
          ja_plays = ja_plays + excluded.ja_plays,
          en_plays = en_plays + excluded.en_plays,
          ad_viewed = ad_viewed + excluded.ad_viewed,
          ad_skipped = ad_skipped + excluded.ad_skipped,
          ad_timeout = ad_timeout + excluded.ad_timeout,
          updated_at = excluded.updated_at`,
      )
      .bind(
        day,
        slug,
        batch.plays,
        batch.completed,
        batch.retries,
        batch.nextGames,
        batch.durationMs,
        batch.scoreSum,
        batch.maxScore,
        device === "mobile" ? batch.plays : 0,
        device === "desktop" ? batch.plays : 0,
        lang === "ja" ? batch.plays : 0,
        lang === "en" ? batch.plays : 0,
        batch.adViewed,
        batch.adSkipped,
        batch.adTimeout,
        now,
      ),
    ...[...stages].map(([stage, count]) =>
      db
        .prepare(
          `INSERT INTO daily_stage_stats (day, slug, stage, count) VALUES (?, ?, ?, ?)
          ON CONFLICT(day, slug, stage) DO UPDATE SET count = count + excluded.count`,
        )
        .bind(day, slug, stage, count),
    ),
    allPlays(db),
  ])
  const { plays, totalPlays } = playsOf(results.at(-1))
  return { slug, plays: plays.get(slug) ?? 0, totalPlays }
}

function limitOf(raw: string | null): number {
  const limit = Number(raw || LEADERBOARD_LIMIT_DEFAULT)
  if (!Number.isFinite(limit)) return LEADERBOARD_LIMIT_DEFAULT
  return Math.min(LEADERBOARD_LIMIT_MAX, Math.max(1, Math.trunc(limit)))
}

async function getLeaderboard(
  params: URLSearchParams,
  db: D1Database,
): Promise<LeaderboardResponse> {
  const slug = SlugSchema.safeParse(params.get("slug"))
  if (!slug.success) throw new ApiError(400, "invalid_slug")
  const playerId = PlayerIdSchema.nullable().safeParse(params.get("playerId") || null)
  if (!playerId.success) throw new ApiError(400, "invalid_playerId")
  const [plays, total, top, self] = await db.batch([
    allPlays(db),
    entryCount(db, slug.data),
    topRows(db, slug.data, limitOf(params.get("limit"))),
    ...(playerId.data ? [selfRow(db, slug.data, playerId.data)] : []),
  ])
  return {
    slug: slug.data,
    plays: playsOf(plays).plays.get(slug.data) ?? 0,
    totalEntries: totalOf(total),
    entries: entriesOf(top, playerId.data),
    self: selfOf(self, playerId.data),
  }
}

async function postScore(
  request: Request,
  db: D1Database,
  now: number,
): Promise<SubmitScoreResponse> {
  const run = await readBody(request, SubmitScoreRequestSchema)
  const { slug, playerId, name, score, stage } = run
  // One statement decides what to keep, so two submissions at once cannot lower a score.
  const [before, , ahead, total, top, self] = await db.batch([
    db
      .prepare("SELECT score FROM leaderboard_entries WHERE slug = ? AND player_id = ?")
      .bind(slug, playerId),
    db
      .prepare(
        `INSERT INTO leaderboard_entries
          (slug, player_id, player_name, score, stage, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug, player_id) DO UPDATE SET
          player_name = excluded.player_name,
          updated_at = CASE WHEN excluded.score > score THEN excluded.updated_at ELSE updated_at END,
          score = MAX(score, excluded.score),
          stage = MAX(stage, excluded.stage)`,
      )
      .bind(slug, playerId, name, score, stage, now, now),
    db
      .prepare(
        `SELECT COUNT(*) AS total FROM leaderboard_entries
        WHERE slug = ? AND player_id <> ? AND score >= ?`,
      )
      .bind(slug, playerId, score),
    entryCount(db, slug),
    topRows(db, slug, LEADERBOARD_LIMIT_DEFAULT),
    selfRow(db, slug, playerId),
    db
      .prepare(
        `INSERT INTO daily_stats (day, slug, submissions, updated_at) VALUES (?, ?, 1, ?)
        ON CONFLICT(day, slug) DO UPDATE SET
          submissions = submissions + 1,
          updated_at = excluded.updated_at`,
      )
      .bind(dayOf(now), slug, now),
  ])
  const best = rowsOf(before)[0]
  const improved = !best || score > Number(best.score)
  const entry = selfOf(self, playerId)
  if (!entry) throw new Error("The saved entry is missing")
  return {
    slug,
    improved,
    rank: entry.rank,
    runRank: improved ? entry.rank : totalOf(ahead) + 1,
    totalEntries: totalOf(total),
    entry,
    entries: entriesOf(top, playerId),
  }
}

const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/

async function route(request: Request, db: D1Database, now: number): Promise<object> {
  const { pathname, searchParams } = new URL(request.url)
  const path = pathname.startsWith(API_BASE) ? pathname.slice(API_BASE.length) : ""
  const routes = new Map<string, Record<string, () => Promise<object>>>([
    ["stats", { GET: () => getStats(db) }],
    ["plays", { POST: () => postPlay(request, db, now) }],
    [
      "leaderboard",
      {
        GET: () => getLeaderboard(searchParams, db),
        POST: () => postScore(request, db, now),
      },
    ],
  ])
  const methods = routes.get(path)
  if (!methods) throw new ApiError(404, "not_found")
  const handle = methods[request.method]
  if (!handle) {
    throw new ApiError(405, "method_not_allowed", { Allow: Object.keys(methods).join(", ") })
  }
  const origin = request.headers.get("Origin")
  if (
    request.method === "POST" &&
    origin !== null &&
    origin !== ORIGIN &&
    !LOCAL_ORIGIN.test(origin)
  ) {
    throw new ApiError(403, "forbidden_origin")
  }
  return handle()
}

export async function handleApiRequest(
  request: Request,
  env: Pick<Env, "DB">,
  now: number = Date.now(),
): Promise<Response> {
  try {
    return json(await route(request, env.DB, now))
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: error.message }, error.status, error.headers)
    }
    console.error(error)
    return json({ error: "internal" }, 500)
  }
}

export default {
  fetch: async (request: Request, env: Env): Promise<Response> =>
    new URL(request.url).pathname.startsWith(API_BASE)
      ? handleApiRequest(request, env)
      : env.ASSETS.fetch(request),
}
