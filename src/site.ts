export const ORIGIN = "https://s.conao3.com"
/** The published path. Metadata uses it even when a preview is built for another path. */
export const SITE_BASE = "/games/"
export const REPOSITORY = "https://github.com/conao3/ts-puchicade"
export const BRAND = "puchicade"

export const ADSENSE_CLIENT = "ca-pub-6967466971667895"
export const ADSENSE_SLOTS = {
  portal: "5207176632",
  gameGuide: "4920924538",
} as const

export const validAdsenseClient = (client: string): boolean =>
  client === "" || /^ca-pub-\d{16}$/.test(client)

if (!validAdsenseClient(ADSENSE_CLIENT)) {
  throw new Error("ADSENSE_CLIENT must be empty or ca-pub- followed by 16 digits")
}

export const LANGS = ["ja", "en"] as const
export type Lang = (typeof LANGS)[number]

/** Matches the desktop layout media query in style.css. */
export const DESKTOP_QUERY = "(min-width: 64rem) and (hover: hover) and (pointer: fine)"
