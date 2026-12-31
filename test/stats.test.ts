import { expect, it } from "vite-plus/test"
import { statsQueries, statsTable } from "../scripts/stats.ts"
import { handleApiRequest } from "../src/worker.ts"
import { memoryD1 } from "./d1.ts"

const NOW = Date.UTC(2026, 11, 31, 12)
const DAY_MS = 86_400_000

it("prints the last days with their stages", async () => {
  const db = memoryD1()
  const add = async (daysAgo: number, body: object) => {
    const request = new Request("https://s.conao3.com/games/api/plays", {
      method: "POST",
      body: JSON.stringify(body),
    })
    const { status } = await handleApiRequest(request, { DB: db }, NOW - daysAgo * DAY_MS)
    expect(status).toBe(200)
  }
  const table = (days: number) => {
    const [byDay, byStage] = statsQueries(days, NOW).map((query) => db.sqlite.prepare(query).all())
    return statsTable(byDay, byStage)
  }
  expect(table(14)).toBe("No statistics in this time.")
  await add(0, {
    slug: "cork-pull",
    plays: 4,
    completed: 3,
    durationMs: 90_000,
    scoreSum: 3000,
    maxScore: 2000,
    stages: [
      { stage: 5, count: 1 },
      { stage: 3, count: 2 },
    ],
    lang: "en",
    device: "desktop",
    adSkipped: 3,
  })
  await add(1, { slug: "split-blade", plays: 0, adViewed: 1 })
  await add(2, { slug: "split-blade" })
  const lines = table(2)
    .split("\n")
    .map((line) => line.split(/ {2,}/))
  expect(lines).toHaveLength(3)
  expect(lines[0]).toHaveLength(14)
  expect(lines[1]?.join(" ")).toBe(
    "2026-12-31 cork-pull 4 75% 0 0 0 22.5s 1000 2000 0/4 0/4 0/3/0 3:2 5:1",
  )
  expect(lines[2]?.join(" ")).toBe("2026-12-30 split-blade 0 - 0 0 0 - - 0 0/0 0/0 1/0/0 -")
  expect(table(3).split("\n")).toHaveLength(4)
})
