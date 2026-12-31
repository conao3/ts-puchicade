import { ArrowUpRight, Gamepad2 } from "lucide-react"
import { useSelector } from "@tanstack/react-store"
import { useEffect } from "react"
import { Link } from "react-aria-components"
import { AdSlot } from "./AdSlot.tsx"
import { GameCard, Tags } from "./GameCard.tsx"
import { LangLink } from "./LangLink.tsx"
import mark from "./assets/mark.webp"
import pekora from "./assets/pekora.webp"
import { fetchStats, liveStore } from "./api/client.ts"
import { COPY, formatScore } from "./copy.ts"
import { GAMES } from "./games/registry.ts"
import { routePath } from "./routes.ts"
import type { Route } from "./routes.ts"
import { ADSENSE_CLIENT, ADSENSE_SLOTS } from "./site.ts"

export function Portal({ route }: { route: Route }) {
  const { lang } = route
  const t = COPY[lang]
  const stats = useSelector(liveStore, (live) => live.stats)
  useEffect(() => void fetchStats(), [])
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:px-8">
        <Link
          href={PAGE_BASE + routePath(route)}
          aria-current="page"
          className="flex items-center gap-2 text-xl font-black"
        >
          <img src={mark} alt="" width={36} height={36} />
          puchicade
        </Link>
        <Link href={t.footer.portfolioHref} className="hidden text-sm font-bold text-mute md:block">
          {t.by}
        </Link>
        <nav className="ml-auto flex items-center gap-2" aria-label={t.langNav}>
          <LangLink route={route} />
          <Link href="https://s.conao3.com/" className="lang">
            {t.blog}
          </Link>
        </nav>
      </header>
      <div className="mx-auto max-w-6xl px-4 pt-4 pb-14 md:px-8 md:pt-8">
        <h1 className="text-3xl leading-tight font-black md:text-5xl">{t.home.heading}</h1>
        <p className="mt-3 max-w-2xl">{t.home.lead}</p>
        <p className="mt-3 h-8">
          {stats && (
            <span className="plays">
              <Gamepad2 aria-hidden size={16} strokeWidth={2.5} />
              {t.home.plays(formatScore(stats.totalPlays))}
            </span>
          )}
        </p>
        <section aria-labelledby="games" className="mt-5">
          <h2 id="games" className="sr-only">
            {t.home.games}
          </h2>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {GAMES.map((game) => (
              <GameCard
                key={game.slug}
                game={game}
                lang={lang}
                stats={stats?.games[game.slug] ?? null}
              />
            ))}
          </div>
        </section>
        <section aria-labelledby="more" className="mt-12">
          <h2 id="more" className="text-2xl font-black">
            {t.home.more}
          </h2>
          <article className="card mt-4 md:flex-row">
            <div className="thumb bg-[#cfe6ff] md:w-72 md:border-r-3 md:border-b-0">
              <img src={pekora} alt="" width={800} height={500} className="size-full" />
            </div>
            <div className="flex flex-1 flex-col justify-center gap-2 p-4 md:p-6">
              <h3 className="text-xl font-black">
                <Link href={t.pekora.href} className="cover">
                  {t.pekora.name}
                  <ArrowUpRight aria-hidden size={18} strokeWidth={3} className="ml-1 inline" />
                </Link>
              </h3>
              <p>{t.pekora.note}</p>
              <Tags tags={t.pekora.tags} />
            </div>
          </article>
        </section>
        <AdSlot client={ADSENSE_CLIENT} slot={ADSENSE_SLOTS.portal} lang={lang} />
      </div>
    </>
  )
}
