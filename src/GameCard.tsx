import { useEffect, useState } from "react"
import { Trophy } from "lucide-react"
import { Link } from "react-aria-components"
import type { GameStats } from "./api/schema.ts"
import { browserStorage, openRecord } from "./cabinet/records.ts"
import { COPY, formatScore } from "./copy.ts"
import { thumbnailOf } from "./games/modules.ts"
import type { GameEntry } from "./games/registry.ts"
import { routePath } from "./routes.ts"
import type { Lang } from "./site.ts"

export function Tags({ tags }: { tags: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="tag">
          {tag}
        </li>
      ))}
    </ul>
  )
}

export function GameCard({
  game,
  lang,
  stats,
  lazy = false,
}: {
  game: GameEntry
  lang: Lang
  /** null keeps the space free until the counts arrive. */
  stats?: GameStats | null
  /** Load the picture only when it comes near the screen. */
  lazy?: boolean
}) {
  const t = COPY[lang]
  const { name, tagline, controls } = game.copy[lang]
  // The prerendered page cannot know the score, so it appears after mounting.
  const [best, setBest] = useState(0)
  useEffect(() => setBest(openRecord(game.slug, browserStorage()).current().bestScore), [game.slug])
  return (
    <article className="card">
      <div className="thumb" style={{ backgroundColor: game.color }}>
        <img
          src={thumbnailOf(game.slug)}
          alt=""
          width={800}
          height={500}
          loading={lazy ? "lazy" : "eager"}
          decoding="async"
          className="size-full"
        />
        {best > 0 && (
          <p className="best">
            {t.best} <strong className="tabular-nums">{formatScore(best)}</strong>
          </p>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-xl font-black">
          <Link href={PAGE_BASE + routePath({ lang, slug: game.slug })} className="cover">
            {name}
          </Link>
        </h3>
        <p className="flex-1">{tagline}</p>
        <Tags tags={controls} />
        {stats !== undefined && (
          <p className="card-stats">
            {stats && <span>{t.card.plays(formatScore(stats.plays))}</span>}
            {stats?.top && (
              <span className="champion">
                <Trophy aria-hidden size={14} strokeWidth={2.75} className="shrink-0" />
                {t.card.top} <span className="truncate">{stats.top.name}</span>{" "}
                <span className="tabular-nums">{formatScore(stats.top.score)}</span>
              </span>
            )}
          </p>
        )}
      </div>
    </article>
  )
}
