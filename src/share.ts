import { formatScore } from "./copy.ts"
import type { GameEntry } from "./games/registry.ts"
import { routePath } from "./routes.ts"
import type { Lang } from "./site.ts"
import { ORIGIN, SITE_BASE } from "./site.ts"

export type SharePayload = { text: string; url: string; href: string }

/** The published page, even when a preview is served from another path. */
export const shareUrl = (lang: Lang, slug: string): string =>
  `${ORIGIN}${SITE_BASE}${routePath({ lang, slug })}`

export function shareResult({
  game,
  lang,
  score,
  stage,
  rank,
}: {
  game: GameEntry
  lang: Lang
  score: number
  stage: number
  rank?: { rank: number; totalEntries: number }
}): SharePayload {
  const name = game.copy[lang].name
  const points = formatScore(score)
  const detail = rank
    ? lang === "ja"
      ? `(${formatScore(rank.rank)}位 / ${formatScore(rank.totalEntries)}人)`
      : `(#${formatScore(rank.rank)} of ${formatScore(rank.totalEntries)})`
    : lang === "ja"
      ? `(${stage}段目)`
      : `(Stage ${stage})`
  const text =
    lang === "ja"
      ? `${name} ${points}点 ${detail} #puchicade`
      : `${name}: ${points} pts ${detail} #puchicade`
  const url = shareUrl(lang, game.slug)
  const href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`
  return { text, url, href }
}
