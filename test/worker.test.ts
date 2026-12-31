import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  LEADERBOARD_LIMIT_MAX,
  LeaderboardResponseSchema,
  MAX_SCORE,
  PlayResponseSchema,
  SLUGS,
  StatsResponseSchema,
  SubmitScoreResponseSchema,
  maxStageOf,
  normalizePlayerName,
} from "../src/api/schema.ts"
import worker, { handleApiRequest } from "../src/worker.ts"
import { memoryD1 } from "./d1.ts"

const API = "https://s.conao3.com/games/api/"
const SLUG = "cork-pull"
/** A valid UUID per player number. */
const idOf = (player: number) => `00000000-0000-4000-8000-${String(player).padStart(12, "0")}`

let db = memoryD1()
let now = 1000
beforeEach(() => {
  db = memoryD1()
  now = 1000
})

const call = (path: string, init?: RequestInit) =>
  handleApiRequest(new Request(API + path, init), { DB: db }, now)

const send = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })

const run = (player: number, score: number, more: object = {}) => ({
  slug: SLUG,
  playerId: idOf(player),
  name: `P${player}`,
  score,
  stage: 3,
  ...more,
})

async function submit(player: number, score: number, more: object = {}) {
  const response = await send("leaderboard", run(player, score, more))
  expect(response.status).toBe(200)
  return SubmitScoreResponseSchema.parse(await response.json())
}

async function board(query = "") {
  const response = await call(`leaderboard?slug=${SLUG}${query}`)
  expect(response.status).toBe(200)
  const text = await response.text()
  return { text, ...LeaderboardResponseSchema.parse(JSON.parse(text)) }
}

const stats = async () => StatsResponseSchema.parse(await (await call("stats")).json())

const failure = async (response: Response) => [response.status, await response.json()]

describe("stats", () => {
  it("lists every game before anyone has played", async () => {
    const response = await call("stats")
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(await response.json()).toEqual({
      totalPlays: 0,
      games: Object.fromEntries(SLUGS.map((slug) => [slug, { plays: 0, entries: 0, top: null }])),
    })
  })

  it("shows the plays, the players and the best score of each game", async () => {
    await send("plays", { slug: SLUG })
    await send("plays", { slug: SLUG })
    await send("plays", { slug: "ice-fishing" })
    await submit(1, 100)
    await submit(2, 300, { stage: 5 })
    const { totalPlays, games } = await stats()
    expect(totalPlays).toBe(3)
    expect(games[SLUG]).toEqual({
      plays: 2,
      entries: 2,
      top: { name: "P2", score: 300, stage: 5 },
    })
    expect(games["ice-fishing"]).toEqual({ plays: 1, entries: 0, top: null })
  })
})

describe("plays", () => {
  it("counts per game and for the whole site", async () => {
    const answers = []
    for (const slug of [SLUG, SLUG, "split-blade"]) {
      const response = await send("plays", { slug })
      answers.push(PlayResponseSchema.parse(await response.json()))
    }
    expect(answers).toEqual([
      { slug: SLUG, plays: 1, totalPlays: 1 },
      { slug: SLUG, plays: 2, totalPlays: 2 },
      { slug: "split-blade", plays: 1, totalPlays: 3 },
    ])
  })

  it("refuses an unknown game and a broken body", async () => {
    expect(await failure(await send("plays", { slug: "nope" }))).toEqual([
      400,
      { error: "invalid_slug" },
    ])
    expect(await failure(await send("plays", "{broken"))).toEqual([400, { error: "invalid_json" }])
    expect(await failure(await send("plays", "null"))).toEqual([400, { error: "invalid_request" }])
    expect((await stats()).totalPlays).toBe(0)
  })
})

async function add(body: object) {
  const response = await send("plays", body)
  expect(response.status).toBe(200)
  return PlayResponseSchema.parse(await response.json())
}

const DAY_MS = 86_400_000
const dailyRows = () =>
  db.sqlite
    .prepare("SELECT * FROM daily_stats ORDER BY day, slug")
    .all()
    .map((row) => ({ ...row }))
const stageRows = () =>
  db.sqlite
    .prepare("SELECT * FROM daily_stage_stats ORDER BY day, slug, stage")
    .all()
    .map(({ day, slug, stage, count }) => [day, slug, stage, count])
const NO_COUNTS = {
  plays: 0,
  completed: 0,
  retries: 0,
  next_games: 0,
  submissions: 0,
  duration_ms: 0,
  score_sum: 0,
  max_score: 0,
  mobile_plays: 0,
  desktop_plays: 0,
  ja_plays: 0,
  en_plays: 0,
  ad_viewed: 0,
  ad_skipped: 0,
  ad_timeout: 0,
}

describe("daily statistics", () => {
  const BATCH = {
    slug: SLUG,
    plays: 2,
    completed: 1,
    retries: 1,
    nextGames: 1,
    durationMs: 42_000,
    scoreSum: 900,
    maxScore: 900,
    stages: [{ stage: 4, count: 1 }],
    lang: "ja",
    device: "mobile",
    adViewed: 1,
    adSkipped: 2,
    adTimeout: 3,
  }
  it("counts a body with only a slug as one play", async () => {
    await add({ slug: SLUG })
    expect(dailyRows()).toEqual([
      { ...NO_COUNTS, day: "1970-01-01", slug: SLUG, plays: 1, updated_at: 1000 },
    ])
    expect(stageRows()).toEqual([])
  })

  it("adds every counter of a batch and keeps the highest score", async () => {
    expect(await add(BATCH)).toEqual({ slug: SLUG, plays: 2, totalPlays: 2 })
    now = 2000
    const more = { ...BATCH, plays: 1, scoreSum: 300, maxScore: 300, lang: "en", device: "desktop" }
    expect(await add(more)).toEqual({ slug: SLUG, plays: 3, totalPlays: 3 })
    expect(dailyRows()).toEqual([
      {
        day: "1970-01-01",
        slug: SLUG,
        plays: 3,
        completed: 2,
        retries: 2,
        next_games: 2,
        submissions: 0,
        duration_ms: 84_000,
        score_sum: 1200,
        max_score: 900,
        mobile_plays: 2,
        desktop_plays: 1,
        ja_plays: 2,
        en_plays: 1,
        ad_viewed: 2,
        ad_skipped: 4,
        ad_timeout: 6,
        updated_at: 2000,
      },
    ])
    expect(stageRows()).toEqual([["1970-01-01", SLUG, 4, 2]])
  })

  it("adds the end of a run whose play is already counted", async () => {
    await add({ slug: SLUG, durationMs: 5000 })
    const { updated_at: before } = db.sqlite.prepare("SELECT updated_at FROM play_stats").get()!
    now = 2000
    const rest = {
      slug: SLUG,
      plays: 0,
      completed: 1,
      durationMs: 3000,
      scoreSum: 70,
      maxScore: 70,
    }
    expect(await add(rest)).toEqual({ slug: SLUG, plays: 1, totalPlays: 1 })
    expect(dailyRows()).toMatchObject([
      { plays: 1, completed: 1, duration_ms: 8000, score_sum: 70, max_score: 70 },
    ])
    expect(db.sqlite.prepare("SELECT updated_at FROM play_stats").get()!.updated_at).toBe(before)
  })

  it("does not make a play from a batch without one", async () => {
    expect(await add({ slug: SLUG, plays: 0, adSkipped: 1, lang: "ja", device: "mobile" })).toEqual(
      {
        slug: SLUG,
        plays: 0,
        totalPlays: 0,
      },
    )
    expect(db.sqlite.prepare("SELECT * FROM play_stats").all()).toEqual([])
    expect(dailyRows()).toMatchObject([{ plays: 0, mobile_plays: 0, ja_plays: 0, ad_skipped: 1 }])
  })

  it("adds up a stage that a batch names twice", async () => {
    const stages = [
      { stage: 2, count: 1 },
      { stage: 5, count: 1 },
      { stage: 2, count: 3 },
    ]
    await add({ slug: SLUG, plays: 5, completed: 5, stages })
    expect(stageRows()).toEqual([
      ["1970-01-01", SLUG, 2, 4],
      ["1970-01-01", SLUG, 5, 1],
    ])
  })

  it("keeps the UTC days and the games apart", async () => {
    now = DAY_MS - 1
    await add(BATCH)
    now = DAY_MS
    await add(BATCH)
    await add({ ...BATCH, slug: "split-blade" })
    expect(dailyRows()).toMatchObject([
      { day: "1970-01-01", slug: SLUG, plays: 2 },
      { day: "1970-01-02", slug: SLUG, plays: 2 },
      { day: "1970-01-02", slug: "split-blade", plays: 2 },
    ])
    expect(stageRows()).toEqual([
      ["1970-01-01", SLUG, 4, 1],
      ["1970-01-02", SLUG, 4, 1],
      ["1970-01-02", "split-blade", 4, 1],
    ])
    expect((await stats()).totalPlays).toBe(6)
  })

  it("counts every saved submission", async () => {
    await submit(1, 100)
    await submit(1, 50)
    await add({ slug: SLUG })
    now = DAY_MS
    await submit(2, 100)
    await send("leaderboard", run(3, 0))
    expect(dailyRows()).toEqual([
      { ...NO_COUNTS, day: "1970-01-01", slug: SLUG, plays: 1, submissions: 2, updated_at: 1000 },
      { ...NO_COUNTS, day: "1970-01-02", slug: SLUG, submissions: 1, updated_at: DAY_MS },
    ])
  })

  it.each([
    ["plays", { plays: 0 }],
    ["plays", { plays: 0, scoreSum: 5 }],
    ["plays", { plays: -1 }],
    ["plays", { plays: 101 }],
    ["completed", { completed: 1.5 }],
    ["durationMs", { durationMs: DAY_MS + 1 }],
    ["maxScore", { scoreSum: 10, maxScore: 11 }],
    ["maxScore", { scoreSum: MAX_SCORE + 1, maxScore: MAX_SCORE + 1 }],
    ["stages", { stages: [{ stage: maxStageOf(SLUG) + 1, count: 1 }] }],
    ["stages", { stages: [{ stage: 0, count: 1 }] }],
    ["stages", { stages: [{ stage: 1, count: 0 }] }],
    ["stages", { stages: Array.from({ length: 21 }, () => ({ stage: 1, count: 1 })) }],
    ["lang", { lang: "fr" }],
    ["device", { device: "tv" }],
  ])("refuses a batch with a wrong %s: %j", async (field, more) => {
    expect(await failure(await send("plays", { slug: SLUG, ...more }))).toEqual([
      400,
      { error: `invalid_${field}` },
    ])
    expect(dailyRows()).toEqual([])
  })

  it("never shows the daily numbers", async () => {
    const answer = await (await send("plays", BATCH)).text()
    const texts = [answer, await (await call("stats")).text(), (await board()).text]
    for (const text of texts) expect(text).not.toMatch(/ad_?(viewed|skipped|timeout)|duration/i)
  })
})

describe("submitting a score", () => {
  it.each([
    ["name", ""],
    ["name", " \u3000\t "],
    ["name", "\u200b\u0007"],
    ["name", "a".repeat(17)],
    ["name", "\u{1f431}".repeat(17)],
    ["name", undefined],
    ["score", 0],
    ["score", -5],
    ["score", 1.5],
    ["score", "100"],
    ["score", MAX_SCORE + 1],
    ["stage", 0],
    ["stage", 8],
    ["playerId", "me"],
    ["playerId", undefined],
    ["slug", "nope"],
    ["slug", "constructor"],
  ])("refuses the %s %j", async (field, value) => {
    const response = await send("leaderboard", run(1, 100, { [field]: value }))
    expect(await failure(response)).toEqual([400, { error: `invalid_${field}` }])
    expect((await board()).totalEntries).toBe(0)
  })

  it("accepts every stage of a game and nothing above it", async () => {
    for (const slug of SLUGS) {
      const top = maxStageOf(slug)
      expect((await submit(1, 100, { slug, stage: top })).entry.stage).toBe(top)
      const above = await send("leaderboard", run(1, 100, { slug, stage: top + 1 }))
      expect(above.status).toBe(400)
    }
  })

  it("tidies the name", async () => {
    expect(normalizePlayerName(" \u0000a\u200b \u3000\n b\ud800 ")).toBe("a b")
    expect((await submit(1, 100, { name: "  Ada \u3000 \u0007 L  " })).entry.name).toBe("Ada L")
    const cats = "\u{1f431}".repeat(16)
    expect((await submit(1, MAX_SCORE, { name: ` ${cats} ` })).entry.name).toBe(cats)
  })

  it("adds a new player", async () => {
    await submit(1, 500)
    now = 2000
    const { entries, ...answer } = await submit(2, 200)
    const entry = { rank: 2, name: "P2", score: 200, stage: 3, updatedAt: 2000, isSelf: true }
    expect(answer).toEqual({
      slug: SLUG,
      improved: true,
      rank: 2,
      runRank: 2,
      totalEntries: 2,
      entry,
    })
    expect(entries).toEqual([
      { rank: 1, name: "P1", score: 500, stage: 3, updatedAt: 1000, isSelf: false },
      entry,
    ])
  })

  it("replaces the entry with a higher score, and keeps the highest stage", async () => {
    await submit(1, 100, { stage: 5 })
    now = 2000
    const answer = await submit(1, 400, { stage: 4 })
    expect(answer).toMatchObject({ improved: true, totalEntries: 1 })
    expect(answer.entry).toMatchObject({ score: 400, stage: 5, updatedAt: 2000 })
  })

  it.each([100, 400])("keeps the best score and its time after %i points", async (score) => {
    await submit(1, 400)
    await submit(2, 200)
    now = 2000
    const answer = await submit(1, score, { name: "New name", stage: 6 })
    expect(answer).toMatchObject({ improved: false, rank: 1, totalEntries: 2 })
    expect(answer.runRank).toBe(score === 100 ? 2 : 1)
    expect(answer.entry).toMatchObject({
      name: "New name",
      score: 400,
      stage: 6,
      updatedAt: 1000,
    })
  })

  it("puts the first of two equal scores ahead", async () => {
    now = 3000
    await submit(1, 100)
    now = 2000
    await submit(2, 100)
    await submit(3, 100)
    const { entries } = await board()
    expect(entries.map(({ name }) => name)).toEqual(["P2", "P3", "P1"])
    for (const [player, rank] of [
      [2, 1],
      [3, 2],
      [1, 3],
    ] as const) {
      expect((await board(`&playerId=${idOf(player)}`)).self?.rank).toBe(rank)
    }
  })

  it("keeps the games apart", async () => {
    await submit(1, 100)
    await submit(1, 50, { slug: "split-blade" })
    expect((await board()).entries).toHaveLength(1)
    expect((await stats()).games["split-blade"]?.top?.score).toBe(50)
  })
})

describe("reading a ranking", () => {
  it("is sorted, and finds the player outside the limit", async () => {
    await send("plays", { slug: SLUG })
    for (const [player, score] of [10, 50, 30, 40, 20].entries()) await submit(player, score)
    const { entries, self, plays, totalEntries, text } = await board(`&limit=2&playerId=${idOf(0)}`)
    expect(entries.map(({ rank, score, isSelf }) => [rank, score, isSelf])).toEqual([
      [1, 50, false],
      [2, 40, false],
    ])
    expect(self).toMatchObject({ rank: 5, score: 10, isSelf: true })
    expect([plays, totalEntries]).toEqual([1, 5])
    expect(text).not.toContain("00000000")
    expect(text).not.toMatch(/player_?id/i)
  })

  it("marks the player inside the limit, and nobody without an id", async () => {
    await submit(1, 100)
    await submit(2, 200)
    const mine = await board(`&playerId=${idOf(1)}`)
    expect(mine.entries.map(({ isSelf }) => isSelf)).toEqual([false, true])
    expect(mine.self).toEqual(mine.entries[1])
    const other = await board(`&playerId=${idOf(9)}`)
    const nobody = await board()
    for (const { self, entries } of [other, nobody]) {
      expect(self).toBeNull()
      expect(entries.some(({ isSelf }) => isSelf)).toBe(false)
    }
  })

  it("limits how many entries it returns", async () => {
    for (let player = 1; player <= LEADERBOARD_LIMIT_MAX + 5; player += 1) {
      await submit(player, player)
    }
    const lengths = []
    for (const limit of ["", "0", "-3", "2.9", "999", "many"]) {
      lengths.push((await board(`&limit=${limit}`)).entries.length)
    }
    expect(lengths).toEqual([20, 1, 1, 2, 50, 20])
  })

  it("refuses an unknown game and a broken id", async () => {
    expect(await failure(await call("leaderboard"))).toEqual([400, { error: "invalid_slug" }])
    expect(await failure(await call(`leaderboard?slug=${SLUG}&playerId=me`))).toEqual([
      400,
      { error: "invalid_playerId" },
    ])
  })
})

describe("requests", () => {
  it("accepts posts from the site and from this machine only", async () => {
    const statusOf = async (Origin: string) =>
      (await send("plays", { slug: SLUG }, { Origin })).status
    for (const origin of [
      "https://s.conao3.com",
      "http://127.0.0.1:4173",
      "http://127.0.0.1",
      "http://localhost:5173",
    ]) {
      expect(await statusOf(origin), origin).toBe(200)
    }
    for (const origin of [
      "https://example.com",
      "null",
      "http://s.conao3.com",
      "https://s.conao3.com.example.com",
      "http://localhost.example.com",
      "http://127.0.0.1:4173.example.com",
    ]) {
      expect(await statusOf(origin), origin).toBe(403)
    }
    const score = await send("leaderboard", run(1, 100), { Origin: "https://example.com" })
    expect(await failure(score)).toEqual([403, { error: "forbidden_origin" }])
    expect((await stats()).totalPlays).toBe(4)
  })

  it("answers unknown paths and methods with JSON", async () => {
    for (const path of ["", "nope", "constructor", "stats/"]) {
      expect(await failure(await call(path)), path).toEqual([404, { error: "not_found" }])
    }
    const response = await call("plays")
    expect(response.headers.get("Allow")).toBe("POST")
    expect(await failure(response)).toEqual([405, { error: "method_not_allowed" }])
  })

  it("hides the reason when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    db.sqlite.exec("DROP TABLE play_stats")
    expect(await failure(await call("stats"))).toEqual([500, { error: "internal" }])
    expect(log).toHaveBeenCalledOnce()
    log.mockRestore()
  })

  it("serves the pages from the assets", async () => {
    const ASSETS = { fetch: () => Promise.resolve(new Response("page")) }
    const get = async (path: string) =>
      (await worker.fetch(new Request(`https://s.conao3.com${path}`), { DB: db, ASSETS })).text()
    expect(await get("/games/cork-pull/")).toBe("page")
    expect(await get("/games/apiary")).toBe("page")
    expect(JSON.parse(await get("/games/api/stats"))).toMatchObject({ totalPlays: 0 })
  })
})
