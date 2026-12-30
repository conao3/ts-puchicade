export const ORIGIN = "https://s.conao3.com"
/** The published path. Metadata uses it even when a preview is built for another path. */
export const SITE_BASE = "/games/"
export const REPOSITORY = "https://github.com/conao3/ts-puchicade"
export const BRAND = "puchicade"

export const ADSENSE_CLIENT = ""
export const ADSENSE_SLOTS = { portal: "", gameGuide: "" } as const

export const validAdsenseClient = (client: string): boolean =>
  client === "" || /^ca-pub-\d{16}$/.test(client)

if (!validAdsenseClient(ADSENSE_CLIENT)) {
  throw new Error("ADSENSE_CLIENT must be empty or ca-pub- followed by 16 digits")
}

export const LANGS = ["ja", "en"] as const
export type Lang = (typeof LANGS)[number]
