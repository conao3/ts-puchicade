import { GAMES, findGame } from "./games/registry.ts"
import { LANGS } from "./site.ts"
import type { Lang } from "./site.ts"

/** slug is null on the list of games. */
export type Route = { lang: Lang; slug: string | null }

export const ROUTES: readonly Route[] = [null, ...GAMES.map(({ slug }) => slug)].flatMap((slug) =>
  LANGS.map((lang) => ({ lang, slug })),
)

/** The path under the base, such as "en/cork-pull/". */
export const routePath = ({ lang, slug }: Route): string =>
  `${lang === "en" ? "en/" : ""}${slug ? `${slug}/` : ""}`

export const routeFile = (route: Route): string => `${routePath(route)}index.html`

export const otherLang = (lang: Lang): Lang => (lang === "ja" ? "en" : "ja")

export function parseRoute(pathname: string, base: string): Route | null {
  const path = `${pathname.replace(/index\.html$/, "").replace(/\/+$/, "")}/`
  if (!path.startsWith(base)) return null
  const parts = path.slice(base.length).split("/").filter(Boolean)
  const lang = parts[0] === "en" ? "en" : "ja"
  const [slug = null, ...rest] = lang === "en" ? parts.slice(1) : parts
  if (rest.length > 0 || (slug !== null && !findGame(slug))) return null
  return { lang, slug }
}
