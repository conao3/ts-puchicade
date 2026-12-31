import { describe, expect, it } from "vite-plus/test"
import { GAMES } from "../src/games/registry.ts"
import { shareResult, shareUrl } from "../src/share.ts"
import { ORIGIN, SITE_BASE } from "../src/site.ts"

const game = GAMES.find(({ slug }) => slug === "split-blade")!

describe("result sharing", () => {
  it("uses the published canonical URL in both languages", () => {
    expect(shareUrl("ja", game.slug)).toBe(`${ORIGIN}${SITE_BASE}split-blade/`)
    expect(shareUrl("en", game.slug)).toBe(`${ORIGIN}${SITE_BASE}en/split-blade/`)
  })

  it("shares the reached stage before the score is saved", () => {
    expect(shareResult({ game, lang: "ja", score: 12_340, stage: 5 }).text).toBe(
      "斬撃分裂 12,340点 (5段目) #puchicade",
    )
    expect(shareResult({ game, lang: "en", score: 12_340, stage: 5 }).text).toBe(
      "Split Blade: 12,340 pts (Stage 5) #puchicade",
    )
  })

  it("shares the rank after the score is saved", () => {
    const rank = { rank: 3, totalEntries: 42 }
    expect(shareResult({ game, lang: "ja", score: 12_340, stage: 5, rank }).text).toBe(
      "斬撃分裂 12,340点 (3位 / 42人) #puchicade",
    )
    expect(shareResult({ game, lang: "en", score: 12_340, stage: 5, rank }).text).toBe(
      "Split Blade: 12,340 pts (#3 of 42) #puchicade",
    )
  })

  it("builds an X intent link with the text and canonical URL", () => {
    const shared = shareResult({
      game,
      lang: "en",
      score: 12_340,
      stage: 5,
      rank: { rank: 3, totalEntries: 42 },
    })
    const href = new URL(shared.href)
    expect(`${href.origin}${href.pathname}`).toBe("https://x.com/intent/post")
    expect(href.searchParams.get("text")).toBe(shared.text)
    expect(href.searchParams.get("url")).toBe(shared.url)
    expect(shared.url).toBe(`${ORIGIN}${SITE_BASE}en/split-blade/`)
  })
})
