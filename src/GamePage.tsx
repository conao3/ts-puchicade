import { ArrowUp } from "lucide-react"
import { AdSlot } from "./AdSlot.tsx"
import { GameCard } from "./GameCard.tsx"
import { Leaderboard } from "./Leaderboard.tsx"
import { Cabinet } from "./cabinet/Cabinet.tsx"
import { COPY } from "./copy.ts"
import { GAMES } from "./games/registry.ts"
import type { GameEntry } from "./games/registry.ts"
import { ADSENSE_CLIENT, ADSENSE_SLOTS } from "./site.ts"
import type { Lang } from "./site.ts"

export function GamePage({ game, lang }: { game: GameEntry; lang: Lang }) {
  const { guide } = COPY[lang]
  const { tagline, howTo, tips } = game.copy[lang]
  return (
    <>
      <Cabinet game={game} lang={lang} />
      <div id="guide" className="mx-auto max-w-6xl px-4 pt-10 pb-14 md:px-8">
        <Leaderboard slug={game.slug} lang={lang} />
        <p className="mt-12 max-w-3xl text-xl font-black md:text-2xl">{tagline}</p>
        <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <section aria-labelledby="how-to">
            <h2 id="how-to" className="text-2xl font-black">
              {guide.howTo}
            </h2>
            <ol className="mt-3 list-decimal space-y-3 pl-6 marker:font-black">
              {howTo.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="tips">
            <h2 id="tips" className="text-2xl font-black">
              {guide.tips}
            </h2>
            <ul className="mt-3 list-disc space-y-3 pl-6">
              {tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        </div>
        <a href="#play" className="again mt-8 inline-flex">
          <ArrowUp aria-hidden size={16} strokeWidth={3} />
          {guide.top}
        </a>
        <AdSlot client={ADSENSE_CLIENT} slot={ADSENSE_SLOTS.gameGuide} lang={lang} />
        <section aria-labelledby="others" className="mt-12">
          <h2 id="others" className="text-2xl font-black">
            {guide.others}
          </h2>
          <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {GAMES.filter(({ slug }) => slug !== game.slug).map((other) => (
              <GameCard key={other.slug} game={other} lang={lang} />
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
