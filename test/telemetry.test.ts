import { describe, expect, it } from "vite-plus/test"
import { MAX_SCORE, PlayRequestSchema, maxStageOf } from "../src/api/schema.ts"
import type { Device, PlayRequest } from "../src/api/schema.ts"
import { createRunTelemetry } from "../src/cabinet/telemetry.ts"
import type { Lang } from "../src/site.ts"

const SLUG = "cork-pull"
const NOTHING: PlayRequest = {
  slug: SLUG,
  plays: 0,
  completed: 0,
  retries: 0,
  nextGames: 0,
  durationMs: 0,
  scoreSum: 0,
  maxScore: 0,
  stages: [],
  adViewed: 0,
  adSkipped: 0,
  adTimeout: 0,
}
const ON_PHONE = { lang: "ja", device: "mobile" } as const

function open(lang: () => Lang = () => "ja", device: () => Device = () => "mobile") {
  const sent: PlayRequest[] = []
  const telemetry = createRunTelemetry({
    slug: SLUG,
    lang,
    device,
    send: (batch) => {
      // The server must accept everything that is sent.
      expect(PlayRequestSchema.parse(batch)).toEqual(batch)
      sent.push(batch)
    },
  })
  return { telemetry, sent }
}

const sum = (sent: PlayRequest[], name: "plays" | "completed" | "durationMs" | "scoreSum") =>
  sent.reduce((total, batch) => total + batch[name], 0)

describe("a completed run", () => {
  it("is one request with its transition and its ad", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: 500, stage: 4, durationMs: 30_000 })
    expect(sent).toEqual([])
    telemetry.onTransition("next-game", "viewed")
    telemetry.flush()
    expect(sent).toEqual([
      {
        ...NOTHING,
        ...ON_PHONE,
        plays: 1,
        completed: 1,
        nextGames: 1,
        durationMs: 30_000,
        scoreSum: 500,
        maxScore: 500,
        stages: [{ stage: 4, count: 1 }],
        adViewed: 1,
      },
    ])
  })

  it.each([
    ["viewed", "adViewed"],
    ["skipped", "adSkipped"],
    ["timeout", "adTimeout"],
  ] as const)("counts an ad that was %s", (ad, counter) => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: 1, stage: 1, durationMs: 1 })
    telemetry.onTransition("retry", ad)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ retries: 1, nextGames: 0, [counter]: 1 })
  })

  it("is sent without a transition when the page is left from the result", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: 10, stage: 2, durationMs: 900 })
    telemetry.flush()
    expect(sent).toMatchObject([{ plays: 1, completed: 1, retries: 0, nextGames: 0 }])
  })

  it("adds only the transition after the result was hidden", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: 10, stage: 2, durationMs: 900 })
    telemetry.onHide(900)
    telemetry.onTransition("retry", "skipped")
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ plays: 1, completed: 1, durationMs: 900 })
    expect(sent[1]).toEqual({ ...NOTHING, retries: 1, adSkipped: 1 })
  })

  it("reports the language and the device of the moment it is sent", () => {
    let lang: Lang = "ja"
    const { telemetry, sent } = open(
      () => lang,
      () => "desktop",
    )
    telemetry.onStart()
    lang = "en"
    telemetry.onHide(100)
    expect(sent).toMatchObject([{ lang: "en", device: "desktop" }])
  })

  it("stays inside the limits of the server", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: MAX_SCORE + 5, stage: 99, durationMs: 1e12 })
    telemetry.flush()
    expect(sent).toMatchObject([
      { scoreSum: MAX_SCORE, maxScore: MAX_SCORE, stages: [{ stage: maxStageOf(SLUG), count: 1 }] },
    ])
  })
})

describe("a page that is hidden", () => {
  it("counts a run once when the player comes back and ends it", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onHide(12_000)
    telemetry.onFinish({ score: 700, stage: 3, durationMs: 20_000 })
    telemetry.onTransition("retry", "skipped")
    expect(sent).toHaveLength(2)
    expect(sent[0]).toEqual({ ...NOTHING, ...ON_PHONE, plays: 1, durationMs: 12_000 })
    expect(sent[1]).toEqual({
      ...NOTHING,
      completed: 1,
      retries: 1,
      durationMs: 8000,
      scoreSum: 700,
      maxScore: 700,
      stages: [{ stage: 3, count: 1 }],
      adSkipped: 1,
    })
    expect(sum(sent, "plays")).toBe(1)
    expect(sum(sent, "durationMs")).toBe(20_000)
  })

  it("leaves one play that was not completed when the player never comes back", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    // Both "visibilitychange" and "pagehide" call this.
    telemetry.onHide(5000)
    telemetry.onHide(5000)
    telemetry.flush()
    expect(sent).toEqual([{ ...NOTHING, ...ON_PHONE, plays: 1, durationMs: 5000 }])
  })

  it("does not send twice when sending hides the page again", () => {
    const sent: PlayRequest[] = []
    const telemetry = createRunTelemetry({
      slug: SLUG,
      lang: () => "ja",
      device: () => "mobile",
      send: (batch) => {
        sent.push(batch)
        telemetry.flush()
      },
    })
    telemetry.onStart()
    telemetry.onHide(1000)
    expect(sent).toHaveLength(1)
  })

  it("sends nothing before the first input", () => {
    const { telemetry, sent } = open()
    telemetry.onHide(0)
    telemetry.flush()
    expect(sent).toEqual([])
  })
})

describe("a run that is left early", () => {
  it("waits for more plays when it is only restarted", () => {
    const { telemetry, sent } = open()
    const giveUp = () => {
      telemetry.onStart()
      telemetry.onAbort({ durationMs: 400, reason: "restart" })
    }
    for (let run = 0; run < 4; run += 1) giveUp()
    expect(sent).toEqual([])
    giveUp()
    expect(sent).toEqual([{ ...NOTHING, ...ON_PHONE, plays: 5, retries: 5, durationMs: 2000 }])
    giveUp()
    expect(sent).toHaveLength(1)
    telemetry.onStart()
    telemetry.onAbort({ durationMs: 100, reason: "detach" })
    telemetry.flush()
    expect(sent.slice(1)).toEqual([
      { ...NOTHING, ...ON_PHONE, plays: 2, retries: 1, durationMs: 500 },
    ])
  })

  it("adds only the restart when the play was already sent", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onHide(1000)
    telemetry.onAbort({ durationMs: 1500, reason: "restart" })
    telemetry.flush()
    expect(sent[1]).toEqual({ ...NOTHING, retries: 1, durationMs: 500 })
  })
})

describe("a run that nobody touched", () => {
  it("counts the ad after it, but neither a play nor a retry", () => {
    const { telemetry, sent } = open()
    telemetry.onTransition("retry", "viewed")
    expect(sent).toEqual([{ ...NOTHING, adViewed: 1 }])
  })

  it("does not take over the run before it", () => {
    const { telemetry, sent } = open()
    telemetry.onStart()
    telemetry.onFinish({ score: 1, stage: 1, durationMs: 1 })
    telemetry.onTransition("retry", "skipped")
    telemetry.onTransition("retry", "skipped")
    expect(sent[1]).toEqual({ ...NOTHING, adSkipped: 1 })
    telemetry.onStart()
    telemetry.onAbort({ durationMs: 100, reason: "restart" })
    telemetry.onTransition("next-game", "skipped")
    expect(sent[2]).toMatchObject({ plays: 1, retries: 1, nextGames: 0, adSkipped: 1 })
  })
})
