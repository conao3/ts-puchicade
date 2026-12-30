import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"
import { AdSlot } from "../src/AdSlot.tsx"
import { Cabinet } from "../src/cabinet/Cabinet.tsx"
import { GAMES } from "../src/games/registry.ts"
import type { Lang } from "../src/site.ts"
import { ADSENSE_CLIENT, ADSENSE_SLOTS, validAdsenseClient } from "../src/site.ts"

const CLIENT = "ca-pub-1234567890123456"
const SLOT = "1234567890"

const render = (client: string, slot: string, lang: Lang) =>
  renderToStaticMarkup(createElement(AdSlot, { client, slot, lang }))

describe("ad configuration", () => {
  it("configures a valid client and distinct slots", () => {
    expect(ADSENSE_CLIENT).toBe("ca-pub-6967466971667895")
    expect(ADSENSE_SLOTS).toEqual({ portal: "5207176632", gameGuide: "4920924538" })
    expect(ADSENSE_SLOTS.portal).not.toBe(ADSENSE_SLOTS.gameGuide)
    expect(validAdsenseClient("")).toBe(true)
    expect(validAdsenseClient(ADSENSE_CLIENT)).toBe(true)
    expect(validAdsenseClient(CLIENT)).toBe(true)
    expect(validAdsenseClient("ca-pub-123")).toBe(false)
    expect(validAdsenseClient("pub-1234567890123456")).toBe(false)
  })

  it("renders nothing without a client and slot", () => {
    expect(render("", "", "ja")).toBe("")
    expect(render(CLIENT, "", "ja")).toBe("")
    expect(render("", SLOT, "en")).toBe("")
  })
})

describe("ad slot", () => {
  const ja = render(CLIENT, SLOT, "ja")
  const en = render(CLIENT, SLOT, "en")

  it("labels the slot with the allowed wording", () => {
    expect(ja).toContain('aria-label="広告"')
    expect(ja).toContain(">広告</p>")
    expect(en).toContain('aria-label="Advertisements"')
    expect(en).toContain(">Advertisements</p>")
    for (const html of [ja, en]) {
      expect(html).not.toContain("スポンサーリンク")
      expect(html).not.toContain("Sponsored")
    }
  })

  it("reserves the height to prevent layout shifts", () => {
    for (const html of [ja, en]) {
      expect(html).toContain("min-h-[250px]")
      expect(html).toContain("md:min-h-[280px]")
      expect(html).toContain("overflow-hidden")
      expect(html).toContain('class="adsbygoogle"')
      expect(html).toContain(`data-ad-client="${CLIENT}"`)
      expect(html).toContain(`data-ad-slot="${SLOT}"`)
      expect(html).toContain('data-ad-format="auto"')
      expect(html).toContain('data-full-width-responsive="true"')
      expect(html).toContain("mt-12 rounded-2xl border-2 border-line bg-sunken p-4")
    }
  })

  it("keeps the cabinet screen free of ads", () => {
    for (const game of GAMES) {
      for (const lang of ["ja", "en"] as const) {
        const html = renderToStaticMarkup(createElement(Cabinet, { game, lang }))
        expect(html).not.toContain("data-ad-slot")
        expect(html).not.toContain("adsbygoogle")
      }
    }
  })
})
