import * as z from "zod"
import { GAMES, findGame } from "../games/registry.ts"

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

export const PlayRequestSchema = z.object({ slug: SlugSchema })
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
