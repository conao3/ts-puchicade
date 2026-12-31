import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { handleApiRequest } from "../src/worker.ts"
import { memoryD1 } from "./d1.ts"

const SLUG = "cork-pull"
const PLAYER = "00000000-0000-4000-8000-000000000001"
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
    const { fetchLeaderboard, liveStore, recordPlay, submitScore } = await load()
    await fetchLeaderboard(SLUG, PLAYER)
    expect(liveStore.state.boards[SLUG]).toEqual({ totalEntries: 0, entries: [], self: null })
    await recordPlay(SLUG)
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
    const { fetchLeaderboard, liveStore, recordPlay, submitScore } = await load()
    const old = await send(`/games/api/leaderboard?slug=${SLUG}&playerId=${PLAYER}`)
    const waiting: ((response: Response) => void)[] = []
    const current = send
    send = () => new Promise((resolve) => waiting.push(resolve))
    const late = fetchLeaderboard(SLUG, PLAYER)
    send = current
    await recordPlay(SLUG)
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
    const { fetchLeaderboard, fetchStats, liveStore, recordPlay } = await load()
    send = answer
    await Promise.all([fetchStats(), recordPlay(SLUG), fetchLeaderboard(SLUG, PLAYER)])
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
