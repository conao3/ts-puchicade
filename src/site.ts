export const ORIGIN = "https://s.conao3.com"
/** The published path. Metadata uses it even when a preview is built for another path. */
export const SITE_BASE = "/games/"
export const REPOSITORY = "https://github.com/conao3/ts-puchicade"
export const BRAND = "Puchicade"

export const LANGS = ["ja", "en"] as const
export type Lang = (typeof LANGS)[number]
