import { describe, expect, it } from "vite-plus/test"
import { openRecord, recordKey } from "../src/cabinet/records.ts"
import type { RecordStorage } from "../src/cabinet/records.ts"
import { GAMES } from "../src/games/registry.ts"

const NOW = () => 1_800_000_000_000
const RESULT = { score: 500, stage: 4, plays: 1 }

function memory(first: Record<string, string> = {}): RecordStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(first))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

const saved = (record: object) => JSON.stringify(record)

describe("records", () => {
  it("uses one versioned key per game", () => {
    expect(GAMES.map(({ slug }) => recordKey(slug))).toEqual([
      "games.split-blade.v1",
      "games.ice-fishing.v1",
      "games.cork-pull.v1",
    ])
  })

  it("saves the best result and counts the plays", () => {
    const storage = memory()
    const record = openRecord("cork-pull", storage, NOW)
    record.add(RESULT)
    record.add({ score: 200, stage: 6, plays: 1 })
    expect(JSON.parse(storage.data.get("games.cork-pull.v1") ?? "")).toEqual({
      bestScore: 500,
      bestStage: 6,
      plays: 2,
      updatedAt: NOW(),
    })
    expect(openRecord("cork-pull", storage).current().bestScore).toBe(500)
  })

  it("keeps the first stored record before the first update, once", () => {
    const first = saved({ bestScore: 10, bestStage: 2, plays: 1, updatedAt: 5, later: "kept" })
    const storage = memory({ "games.cork-pull.v1": first })
    openRecord("cork-pull", storage, NOW).add(RESULT)
    openRecord("cork-pull", storage, NOW).add({ ...RESULT, score: 900 })
    expect(storage.data.get("games.cork-pull.v1.original")).toBe(first)
    expect(JSON.parse(storage.data.get("games.cork-pull.v1") ?? "")).toMatchObject({
      bestScore: 900,
      plays: 3,
      later: "kept",
    })
  })

  it.each([
    "{broken",
    "null",
    "[]",
    "",
    saved({ bestScore: "10", bestStage: 2, plays: 1, updatedAt: 5 }),
    saved({ bestScore: -1, bestStage: 2, plays: 1, updatedAt: 5 }),
    saved({ bestScore: 10 }),
  ])("never writes over data that it cannot read: %s", (raw) => {
    const storage = memory({ "games.cork-pull.v1": raw })
    const record = openRecord("cork-pull", storage, NOW)
    expect(record.current().bestScore).toBe(0)
    record.add(RESULT)
    record.add({ ...RESULT, score: 700 })
    expect(record.current()).toMatchObject({ bestScore: 700, plays: 2 })
    expect([...storage.data]).toEqual([["games.cork-pull.v1", raw]])
  })

  it("stops writing when the stored data breaks while playing", () => {
    const storage = memory()
    const record = openRecord("cork-pull", storage, NOW)
    record.add(RESULT)
    storage.setItem("games.cork-pull.v1", "{broken")
    record.add({ ...RESULT, score: 700 })
    expect(record.current()).toMatchObject({ bestScore: 700, plays: 2 })
    expect(storage.data.get("games.cork-pull.v1")).toBe("{broken")
  })

  it("adds to what another tab saved", () => {
    const storage = memory()
    const [one, two] = [openRecord("cork-pull", storage), openRecord("cork-pull", storage)]
    one.add({ ...RESULT, score: 900 })
    expect(two.add(RESULT)).toMatchObject({ bestScore: 900, plays: 2 })
  })

  it("works in memory without storage or without space", () => {
    const full = memory()
    full.setItem = () => {
      throw new Error("QuotaExceededError")
    }
    for (const storage of [null, full]) {
      const record = openRecord("cork-pull", storage, NOW)
      record.add(RESULT)
      record.add(RESULT)
      expect(record.current()).toMatchObject({ bestScore: 500, plays: 2 })
    }
  })
})
