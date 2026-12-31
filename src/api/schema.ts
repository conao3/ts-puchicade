import * as z from "zod"
import { GAMES, findGame } from "../games/registry.ts"
import { LANGS } from "../site.ts"

/** The contract between src/worker.ts and src/api/client.ts. Both sides check it. */
export const MAX_SCORE = 10_000_000
export const PLAYER_NAME_MAX = 16
export const LEADERBOARD_LIMIT_DEFAULT = 20
export const LEADERBOARD_LIMIT_MAX = 50

export type Slug = string
export const SLUGS: readonly Slug[] = GAMES.map(({ slug }) => slug)
export const maxStageOf = (slug: Slug): number => findGame(slug)?.maxStage ?? 0

/** Remove what cannot be seen, including half of a surrogate pair, and tidy the spaces. */
export const normalizePlayerName = (raw: string): string =>
  raw
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()

/** Takes a normalized name. */
export const isPlayerName = (name: string): boolean =>
  name !== "" && Array.from(name).length <= PLAYER_NAME_MAX

export const ErrorResponseSchema = z.object({ error: z.string() })

const count = z.int().nonnegative()
export const SlugSchema = z.string().refine((slug) => SLUGS.includes(slug))
export const PlayerIdSchema = z.uuid()
const NameSchema = z.string().transform(normalizePlayerName).refine(isPlayerName)

/** The most that one request may add to a counter, and to the duration. */
const BATCH_MAX = 100
export const DURATION_MAX_MS = 86_400_000
export const DEVICES = ["mobile", "desktop"] as const
export type Device = (typeof DEVICES)[number]

const delta = (initial: number) => z.int().nonnegative().max(BATCH_MAX).default(initial)

/** What the runs of one page add to the statistics. A body with only a slug is one play. */
export const PlayRequestSchema = z
  .object({
    slug: SlugSchema,
    plays: delta(1),
    completed: delta(0),
    retries: delta(0),
    nextGames: delta(0),
    /** Time in which a run was played, without pauses. */
    durationMs: z.int().nonnegative().max(DURATION_MAX_MS).default(0),
    /** The scores of the completed runs. */
    scoreSum: z
      .int()
      .nonnegative()
      .max(MAX_SCORE * BATCH_MAX)
      .default(0),
    maxScore: z.int().nonnegative().max(MAX_SCORE).default(0),
    /** The completed runs, by the highest stage that each one reached. */
    stages: z
      .array(z.object({ stage: z.int().min(1), count: z.int().positive().max(BATCH_MAX) }))
      .max(20)
      .default([]),
    lang: z.enum(LANGS).optional(),
    device: z.enum(DEVICES).optional(),
    adViewed: delta(0),
    adSkipped: delta(0),
    adTimeout: delta(0),
  })
  .refine(({ slug, stages }) => stages.every(({ stage }) => stage <= maxStageOf(slug)), {
    path: ["stages"],
  })
  .refine(({ maxScore, scoreSum }) => maxScore <= scoreSum, { path: ["maxScore"] })
  .refine(
    (batch) =>
      batch.plays > 0 ||
      batch.completed > 0 ||
      batch.retries > 0 ||
      batch.nextGames > 0 ||
      batch.durationMs > 0 ||
      batch.adViewed > 0 ||
      batch.adSkipped > 0 ||
      batch.adTimeout > 0 ||
      batch.stages.length > 0,
    { path: ["plays"] },
  )
export type PlayRequest = z.infer<typeof PlayRequestSchema>

export const PlayResponseSchema = z.object({ slug: z.string(), plays: count, totalPlays: count })
export type PlayResponse = z.infer<typeof PlayResponseSchema>

const GameStatsSchema = z.object({
  plays: count,
  entries: count,
  top: z.object({ name: z.string(), score: count, stage: count }).nullable(),
})
export type GameStats = z.infer<typeof GameStatsSchema>

export const StatsResponseSchema = z.object({
  totalPlays: count,
  games: z.record(z.string(), GameStatsSchema),
})
export type StatsResponse = z.infer<typeof StatsResponseSchema>

const LeaderboardEntrySchema = z.object({
  rank: z.int().positive(),
  name: z.string(),
  score: count,
  stage: count,
  updatedAt: count,
  isSelf: z.boolean(),
})
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>

export const LeaderboardResponseSchema = z.object({
  slug: z.string(),
  plays: count,
  totalEntries: count,
  entries: z.array(LeaderboardEntrySchema),
  self: LeaderboardEntrySchema.nullable(),
})
export type LeaderboardResponse = z.infer<typeof LeaderboardResponseSchema>

export const SubmitScoreRequestSchema = z
  .object({
    slug: SlugSchema,
    playerId: PlayerIdSchema,
    name: NameSchema,
    score: z.int().min(1).max(MAX_SCORE),
    stage: z.int().min(1),
  })
  .refine(({ slug, stage }) => stage <= maxStageOf(slug), { path: ["stage"] })
export type SubmitScoreRequest = z.infer<typeof SubmitScoreRequestSchema>

export const SubmitScoreResponseSchema = z.object({
  slug: z.string(),
  /** Whether this score is a new best of the player. */
  improved: z.boolean(),
  /** The rank of the best score of the player. */
  rank: z.int().positive(),
  /** The rank that this score alone would have. */
  runRank: z.int().positive(),
  totalEntries: count,
  entry: LeaderboardEntrySchema,
  entries: z.array(LeaderboardEntrySchema),
})
export type SubmitScoreResponse = z.infer<typeof SubmitScoreResponseSchema>
