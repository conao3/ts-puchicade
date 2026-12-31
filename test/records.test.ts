import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { PACE_LIMIT, closePace, ghostDeltaAt, ghostScoreAt, notePace } from "../src/cabinet/pace.ts"
import { progressOf } from "../src/cabinet/progress.ts"
import {
  PROFILE_KEY,
  SOUND_KEY,
  openPlayerProfile,
  openRecord,
  openSoundChoice,
  recordKey,
} from "../src/cabinet/records.ts"
import type { RecordStorage } from "../src/cabinet/records.ts"
import { formatDelta } from "../src/copy.ts"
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

const KEY = "games.cork-pull.v1"

const paceOf = (storage: ReturnType<typeof memory>) => {
  const stored: { bestPace?: number[] } = JSON.parse(storage.data.get(KEY) ?? "{}")
  return stored.bestPace
}

describe("pace of the best run", () => {
  it("saves the pace of a run that reaches the best score", () => {
    const storage = memory()
    const record = openRecord("cork-pull", storage, NOW)
    record.add({ ...RESULT, pace: [100, 500] })
    expect(paceOf(storage)).toEqual([100, 500])
    record.add({ ...RESULT, score: 400, pace: [300, 400] })
    expect(paceOf(storage)).toEqual([100, 500])
    record.add({ ...RESULT, pace: [200, 500] })
    expect(paceOf(storage)).toEqual([200, 500])
    expect(openRecord("cork-pull", storage).current().bestPace).toEqual([200, 500])
  })

  it("leaves the key out without a pace, and keeps the pace that is there", () => {
    const storage = memory()
    const record = openRecord("cork-pull", storage, NOW)
    record.add({ ...RESULT, pace: [] })
    expect(storage.data.get("games.cork-pull.v1")).not.toContain("bestPace")
    record.add({ ...RESULT, pace: [500] })
    record.add({ ...RESULT, score: 100 })
    expect(paceOf(storage)).toEqual([500])
  })

  it("notes a score every 2 seconds, up to 120 seconds", () => {
    const pace: number[] = []
    notePace(pace, 1.9, 10)
    expect(pace).toEqual([])
    notePace(pace, 2, 20)
    notePace(pace, 3, 30)
    notePace(pace, 4.1, 40)
    expect(pace).toEqual([20, 40])
    expect(closePace(pace, 45)).toEqual([20, 40, 45])
    notePace(pace, 500, 50)
    expect(pace).toHaveLength(PACE_LIMIT)
    expect(closePace(pace, 60)).toHaveLength(PACE_LIMIT)
  })

  it("moves the ghost evenly between two notes, and keeps its last score", () => {
    const pace = [100, 300]
    expect([0, 1, 2, 3, 4, 90].map((at) => ghostScoreAt(pace, at))).toEqual([
      0, 50, 100, 200, 300, 300,
    ])
    expect(ghostScoreAt([], 1)).toBeNull()
    const full = Array.from({ length: PACE_LIMIT }, (_, index) => index)
    expect(ghostScoreAt(full, 120)).toBe(PACE_LIMIT - 1)
    expect(ghostScoreAt(full, 121)).toBeNull()
    expect(ghostDeltaAt(pace, 3, 170)).toBe(-30)
    expect(ghostDeltaAt(pace, 3.4, 230)).toBe(30)
  })
})

describe("progress of the result", () => {
  const run = { stage: 4, maxStage: 7 }

  it("shows the true gap, and is never full below the best", () => {
    expect(progressOf({ ...run, score: 750, prevRecord: 1000 })).toEqual({
      kind: "gap",
      percent: 75,
      points: 250,
    })
    expect(progressOf({ ...run, score: 9999, prevRecord: 10_000 })).toMatchObject({
      percent: 99,
      points: 1,
    })
    expect(progressOf({ ...run, score: 0, prevRecord: 10 })).toMatchObject({ percent: 0 })
  })

  it("marks the old best on a full bar", () => {
    expect(progressOf({ ...run, score: 1250, prevRecord: 1000 })).toEqual({
      kind: "gain",
      percent: 100,
      points: 250,
      mark: 80,
    })
    expect(progressOf({ ...run, score: 1000, prevRecord: 1000 })).toMatchObject({ points: 0 })
  })

  it("shows the stage when there is no best yet", () => {
    expect(progressOf({ ...run, score: 500, prevRecord: 0 })).toEqual({
      kind: "stage",
      percent: 57,
      stage: 4,
      maxStage: 7,
    })
  })

  it("keeps the gap to the ghost short", () => {
    expect([0, 120, -40, 9999, 12_345, -1_234_567].map(formatDelta)).toEqual([
      "+0",
      "+120",
      "-40",
      "+9,999",
      "+12.3K",
      "-1.2M",
    ])
  })
})

describe("sound choice", () => {
  it("starts with sound, and keeps the choice", () => {
    const storage = memory()
    const choice = openSoundChoice(storage, NOW)
    expect(choice.muted()).toBe(false)
    expect(storage.data.size).toBe(0)
    choice.setMuted(true)
    expect(JSON.parse(storage.data.get("games.sound.v1") ?? "")).toEqual({
      muted: true,
      updatedAt: NOW(),
    })
    expect(storage.data.has("games.sound.v1.original")).toBe(false)
    expect(openSoundChoice(storage).muted()).toBe(true)
  })

  it("keeps the first stored choice before the first update, once", () => {
    const first = saved({ muted: true, updatedAt: 5, later: "kept" })
    const storage = memory({ [SOUND_KEY]: first })
    const choice = openSoundChoice(storage, NOW)
    expect(choice.muted()).toBe(true)
    choice.setMuted(false)
    choice.setMuted(true)
    choice.setMuted(false)
    expect(storage.data.get("games.sound.v1.original")).toBe(first)
    expect(JSON.parse(storage.data.get(SOUND_KEY) ?? "")).toEqual({
      muted: false,
      updatedAt: NOW(),
      later: "kept",
    })
  })

  it.each([
    "{broken",
    "null",
    "[]",
    "",
    saved({ muted: "yes", updatedAt: 5 }),
    saved({ muted: true, updatedAt: -1 }),
    saved({ muted: true }),
  ])("never writes over a choice that it cannot read: %s", (raw) => {
    const storage = memory({ [SOUND_KEY]: raw })
    const choice = openSoundChoice(storage, NOW)
    expect(choice.muted()).toBe(false)
    choice.setMuted(true)
    expect(choice.muted()).toBe(true)
    choice.setMuted(false)
    expect(choice.muted()).toBe(false)
    expect([...storage.data]).toEqual([[SOUND_KEY, raw]])
  })

  it("works in memory without storage", () => {
    const choice = openSoundChoice(null, NOW)
    choice.setMuted(true)
    expect(choice.muted()).toBe(true)
  })
})

describe("player profile", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("starts with a random id and no name, and stores nothing yet", () => {
    const storage = memory()
    const [one, two] = [openPlayerProfile(storage, NOW), openPlayerProfile(storage, NOW)]
    expect(one.playerId()).toMatch(UUID)
    expect(one.playerId()).not.toBe(two.playerId())
    expect(one.name()).toBe("")
    expect(storage.data.size).toBe(0)
  })

  it("makes a valid id without crypto.randomUUID", () => {
    vi.stubGlobal("crypto", { getRandomValues: (list: Uint8Array) => list.fill(255) })
    expect(openPlayerProfile(null).playerId()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff")
  })

  it("keeps the id and the name for the next visit", () => {
    const storage = memory()
    const profile = openPlayerProfile(storage, NOW)
    profile.saveName("  Ada \u3000 L ")
    expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? "")).toEqual({
      playerId: profile.playerId(),
      name: "Ada L",
      updatedAt: NOW(),
    })
    const again = openPlayerProfile(storage, NOW)
    expect([again.playerId(), again.name()]).toEqual([profile.playerId(), "Ada L"])
    again.saveName("Bob")
    expect(openPlayerProfile(storage).name()).toBe("Bob")
    expect(openPlayerProfile(storage).playerId()).toBe(profile.playerId())
  })

  it("takes the id that another tab stored first", () => {
    const storage = memory()
    const [one, two] = [openPlayerProfile(storage), openPlayerProfile(storage)]
    one.saveName("Ada")
    expect(two.saveName("Bob").playerId).toBe(one.playerId())
    expect(two.playerId()).toBe(one.playerId())
  })

  it("keeps the first stored profile before the first update", () => {
    const first = JSON.stringify({
      playerId: "00000000-0000-4000-8000-000000000001",
      name: "Ada",
      updatedAt: 5,
      later: "kept",
    })
    const storage = memory({ [PROFILE_KEY]: first })
    openPlayerProfile(storage, NOW).saveName("Bob")
    expect(storage.data.get(`${PROFILE_KEY}.original`)).toBe(first)
    expect(storage.data.get(PROFILE_KEY)).toContain('"later":"kept"')
  })

  it.each(["{broken", "null", '{"playerId":"me","name":"Ada","updatedAt":5}'])(
    "never writes over a profile that it cannot read: %s",
    (raw) => {
      const storage = memory({ [PROFILE_KEY]: raw })
      const profile = openPlayerProfile(storage, NOW)
      const id = profile.playerId()
      expect(id).toMatch(UUID)
      profile.saveName("Ada")
      expect([profile.playerId(), profile.name()]).toEqual([id, "Ada"])
      expect([...storage.data]).toEqual([[PROFILE_KEY, raw]])
    },
  )
})
