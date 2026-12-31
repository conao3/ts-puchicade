// Print the daily statistics from the D1 database.
// Usage: pnpm run stats [--days N] [--local]
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { parseArgs } from "node:util"
import * as z from "zod"

const DAY_MS = 86_400_000
const DAYS_DEFAULT = 14

const count = z.number()
const DaySchema = z.object({
  day: z.string(),
  slug: z.string(),
  plays: count,
  completed: count,
  retries: count,
  next_games: count,
  submissions: count,
  duration_ms: count,
  score_sum: count,
  max_score: count,
  mobile_plays: count,
  desktop_plays: count,
  ja_plays: count,
  en_plays: count,
  ad_viewed: count,
  ad_skipped: count,
  ad_timeout: count,
})
const StageSchema = z.object({ day: z.string(), slug: z.string(), stage: count, count })
/** Wrangler prints one result per statement. */
const OutputSchema = z.tuple([
  z.object({ results: z.array(DaySchema) }),
  z.object({ results: z.array(StageSchema) }),
])

/** The last days in UTC, with today as one of them. */
export function statsQueries(days: number, now: number): [string, string] {
  const since = new Date(now - (days - 1) * DAY_MS).toISOString().slice(0, 10)
  return [
    `SELECT * FROM daily_stats WHERE day >= '${since}' ORDER BY day DESC, slug`,
    `SELECT * FROM daily_stage_stats WHERE day >= '${since}' ORDER BY day DESC, slug, stage`,
  ]
}

const HEAD = [
  ["day", "game", "plays", "done", "retry", "next", "submit", "avg time", "avg score", "max score"],
  ["mobile/desktop", "ja/en", "ad view/skip/timeout", "stage:runs"],
].flat()
/** The columns of words. Numbers are aligned to the right. */
const WORDS = new Set(["day", "game", "stage:runs"])

const ratio = (part: number, whole: number, show: (value: number) => string) =>
  whole > 0 ? show(part / whole) : "-"

/** Takes the rows of the two queries. */
export function statsTable(dayRows: unknown, stageRows: unknown): string {
  const stages = new Map<string, string[]>()
  for (const { day, slug, stage, count: runs } of z.array(StageSchema).parse(stageRows)) {
    const key = `${day} ${slug}`
    stages.set(key, [...(stages.get(key) ?? []), `${stage}:${runs}`])
  }
  const rows = z
    .array(DaySchema)
    .parse(dayRows)
    .map((row) => [
      row.day,
      row.slug,
      String(row.plays),
      ratio(row.completed, row.plays, (value) => `${Math.round(value * 100)}%`),
      String(row.retries),
      String(row.next_games),
      String(row.submissions),
      ratio(row.duration_ms, row.plays, (value) => `${(value / 1000).toFixed(1)}s`),
      ratio(row.score_sum, row.completed, (value) => String(Math.round(value))),
      String(row.max_score),
      `${row.mobile_plays}/${row.desktop_plays}`,
      `${row.ja_plays}/${row.en_plays}`,
      `${row.ad_viewed}/${row.ad_skipped}/${row.ad_timeout}`,
      stages.get(`${row.day} ${row.slug}`)?.join(" ") ?? "-",
    ])
  if (rows.length === 0) return "No statistics in this time."
  const widths = HEAD.map((name, index) =>
    Math.max(name.length, ...rows.map((row) => row[index]!.length)),
  )
  return [HEAD, ...rows]
    .map((row) =>
      row
        .map((cell, index) =>
          WORDS.has(HEAD[index]!) ? cell.padEnd(widths[index]!) : cell.padStart(widths[index]!),
        )
        .join("  ")
        .trimEnd(),
    )
    .join("\n")
}

function main(): void {
  const { values } = parseArgs({
    options: {
      days: { type: "string", default: String(DAYS_DEFAULT) },
      local: { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
    },
  })
  const days = z.coerce.number().int().min(1).max(3650).safeParse(values.days)
  if (!days.success) throw new Error("--days must be a whole number from 1 to 3650")
  if (values.local && values.remote) throw new Error("Use only one of --local and --remote")
  const place = values.local ? "--local" : "--remote"
  const command = statsQueries(days.data, Date.now()).join("; ")
  const { status, stdout, error } = spawnSync(
    "wrangler",
    ["d1", "execute", "puchicade", place, "--json", "--command", command],
    {
      cwd: join(import.meta.dirname, ".."),
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    },
  )
  if (error) throw error
  if (status !== 0) throw new Error(`wrangler failed: ${stdout}`)
  const [byDay, byStage] = OutputSchema.parse(JSON.parse(stdout))
  console.log(statsTable(byDay.results, byStage.results))
}

if (import.meta.main) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
