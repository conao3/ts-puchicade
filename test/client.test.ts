import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { PlayRequestSchema } from "../src/api/schema.ts"
import { handleApiRequest } from "../src/worker.ts"
import { memoryD1 } from "./d1.ts"

const SLUG = "cork-pull"
const PLAYER = "00000000-0000-4000-8000-000000000001"
const PLAY = PlayRequestSchema.parse({ slug: SLUG })
const RUN = { slug: SLUG, playerId: PLAYER, name: "Ada", score: 100, stage: 3 }

type Send = (path: string, init?: RequestInit) => Promise<Response>
let send: Send
const load = async () => {
  vi.resetModules()
  return import("../src/api/client.ts")
}

beforeEach(() => {
  const DB = memoryD1()
  send = (path, init) =>
    handleApiRequest(new Request(new URL(path, "https://s.conao3.com"), init), { DB })
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => send(path, init))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const offline: Send = () => Promise.reject(new TypeError("Failed to fetch"))
const broken: Send = () => Promise.resolve(new Response("<html>", { status: 501 }))

describe("live counts and rankings", () => {
  it("shows a play and a submission at once", async () => {
    const { fetchLeaderboard, liveStore, reportPlays, submitScore } = await load()
    await fetchLeaderboard(SLUG, PLAYER)
    expect(liveStore.state.boards[SLUG]).toEqual({ totalEntries: 0, entries: [], self: null })
    await reportPlays(PLAY)
    expect(liveStore.state.plays[SLUG]).toBe(1)
    const result = await submitScore({ ...RUN, name: " Ada  L " })
    expect(result).toMatchObject({ ok: true, data: { improved: true, rank: 1 } })
    expect(liveStore.state.boards[SLUG]).toMatchObject({
      totalEntries: 1,
      entries: [{ name: "Ada L", isSelf: true }],
      self: { rank: 1 },
    })
  })

  it("does not let a late answer hide a submission or lower a count", async () => {
    const { fetchLeaderboard, liveStore, reportPlays, submitScore } = await load()
    const old = await send(`/games/api/leaderboard?slug=${SLUG}&playerId=${PLAYER}`)
    const waiting: ((response: Response) => void)[] = []
    const current = send
    send = () => new Promise((resolve) => waiting.push(resolve))
    const late = fetchLeaderboard(SLUG, PLAYER)
    send = current
    await reportPlays(PLAY)
    await submitScore(RUN)
    waiting[0]?.(old)
    await late
    expect(liveStore.state.plays[SLUG]).toBe(1)
    expect(liveStore.state.boards[SLUG]?.totalEntries).toBe(1)
  })

  it.each([
    ["offline", offline],
    ["without the Worker", broken],
  ])("works %s", async (_, answer) => {
    const { fetchLeaderboard, fetchStats, liveStore, reportPlays } = await load()
    send = answer
    await Promise.all([fetchStats(), reportPlays(PLAY), fetchLeaderboard(SLUG, PLAYER)])
    expect(liveStore.state).toEqual({ stats: null, plays: {}, boards: { [SLUG]: null } })
  })

  it("keeps the ranking that is on the page when a refresh fails", async () => {
    const { fetchLeaderboard, liveStore, submitScore } = await load()
    await submitScore(RUN)
    send = offline
    await fetchLeaderboard(SLUG, PLAYER)
    expect(liveStore.state.boards[SLUG]?.totalEntries).toBe(1)
  })
})

describe("reporting plays", () => {
  it("sends the whole batch in a request that outlives the page", async () => {
    const { reportPlays } = await load()
    const seen: [string, RequestInit | undefined][] = []
    const bodies: unknown[] = []
    const current = send
    send = (path, init) => {
      seen.push([path, init])
      bodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : null)
      return current(path, init)
    }
    const batch = { ...PLAY, completed: 1, scoreSum: 50, maxScore: 50, durationMs: 9000 }
    await reportPlays(batch)
    expect(seen).toHaveLength(1)
    const [path, init] = seen[0]!
    expect(path).toBe("/games/api/plays")
    expect(init).toMatchObject({ method: "POST", keepalive: true })
    expect(init?.signal).toBeUndefined()
    expect(bodies).toEqual([batch])
  })

  it("reads the counts after the report of the game that was just left", async () => {
    const { fetchStats, liveStore, reportPlays } = await load()
    const current = send
    const asked: string[] = []
    const waiting: (() => void)[] = []
    send = async (path, init) => {
      asked.push(path)
      if (init?.method === "POST") await new Promise<void>((resolve) => waiting.push(resolve))
      return current(path, init)
    }
    void reportPlays(PLAY)
    const stats = fetchStats()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(asked).toEqual(["/games/api/plays"])
    waiting[0]?.()
    await stats
    expect(asked).toEqual(["/games/api/plays", "/games/api/stats"])
    expect(liveStore.state.stats?.totalPlays).toBe(1)
  })

  it.each([
    ["fails", offline],
    ["is refused", broken],
  ])("still reads the counts when a report %s", async (_, answer) => {
    const { fetchStats, liveStore, reportPlays } = await load()
    const current = send
    send = (path, init) => (init?.method === "POST" ? answer : current)(path, init)
    await expect(reportPlays(PLAY)).resolves.toBeUndefined()
    await fetchStats()
    expect(liveStore.state).toMatchObject({ stats: { totalPlays: 0 }, plays: {} })
  })

  it("does not wait forever for a report", async () => {
    const { fetchStats, liveStore, reportPlays } = await load()
    vi.useFakeTimers()
    try {
      const current = send
      send = (path, init) =>
        init?.method === "POST" ? new Promise<Response>(() => {}) : current(path, init)
      void reportPlays(PLAY)
      const stats = fetchStats()
      await vi.advanceTimersByTimeAsync(10_000)
      await stats
      expect(liveStore.state.stats?.totalPlays).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("submitting", () => {
  it("tells why a score was not saved", async () => {
    const { submitScore } = await load()
    expect(await submitScore({ ...RUN, name: " \u200b " })).toEqual({
      ok: false,
      error: "invalid_name",
    })
    expect(await submitScore({ ...RUN, stage: 9 })).toEqual({ ok: false, error: "server" })
    send = () => Promise.resolve(Response.json({ error: "invalid_name" }, { status: 400 }))
    expect(await submitScore(RUN)).toEqual({ ok: false, error: "invalid_name" })
    send = broken
    expect(await submitScore(RUN)).toEqual({ ok: false, error: "server" })
    send = offline
    expect(await submitScore(RUN)).toEqual({ ok: false, error: "network" })
  })
})
