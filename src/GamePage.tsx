import { ArrowUp, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "react-aria-components"
import { AdSlot } from "./AdSlot.tsx"
import { Footer } from "./Footer.tsx"
import { GameCard } from "./GameCard.tsx"
import { Leaderboard } from "./Leaderboard.tsx"
import { Cabinet } from "./cabinet/Cabinet.tsx"
import { COPY } from "./copy.ts"
import { GAMES } from "./games/registry.ts"
import type { GameEntry } from "./games/registry.ts"
import { ADSENSE_CLIENT, ADSENSE_SLOTS, DESKTOP_QUERY } from "./site.ts"
import type { Lang } from "./site.ts"

type InfoTarget = "ranking" | "how-to"

export function GamePage({ game, lang }: { game: GameEntry; lang: Lang }) {
  const { guide } = COPY[lang]
  const { tagline, howTo, tips } = game.copy[lang]
  const [sheet, setSheet] = useState<InfoTarget | null>(null)
  const infoBody = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!window.matchMedia(DESKTOP_QUERY).matches) {
      window.scrollTo({ top: 0, behavior: "instant" })
    }
  }, [])

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY)
    const onChange = () => {
      if (media.matches) setSheet(null)
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  useEffect(() => {
    if (sheet === null) return
    const body = infoBody.current
    if (!body) return
    if (sheet === "ranking") {
      body.scrollTop = 0
    } else {
      const target = body.querySelector("#how-to")
      if (target) {
        body.scrollTop = Math.max(
          0,
          body.scrollTop +
            target.getBoundingClientRect().top -
            body.getBoundingClientRect().top -
            16,
        )
      }
    }
    closeButton.current?.focus({ preventScroll: true })
  }, [sheet])

  useEffect(() => {
    if (sheet === null) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      setSheet(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [sheet])

  const openInfo = (target: InfoTarget) => {
    if (window.matchMedia(DESKTOP_QUERY).matches) {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth" })
      return
    }
    setSheet(target)
  }
  const closeInfo = () => setSheet(null)

  return (
    <div className="game-page" data-sheet={sheet ?? undefined}>
      <Cabinet game={game} lang={lang} paused={sheet !== null} onOpenInfo={openInfo} />
      <div
        className="game-info"
        role={sheet ? "dialog" : undefined}
        aria-modal={sheet ? "true" : undefined}
        aria-label={sheet ? game.copy[lang].name : undefined}
      >
        <div className="sheet-bar">
          <p className="sheet-title">{game.copy[lang].name}</p>
          <Button ref={closeButton} className="sheet-close" onPress={closeInfo}>
            <X aria-hidden size={16} strokeWidth={3} />
            {guide.top}
          </Button>
        </div>
        <div className="sheet-body" ref={infoBody}>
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
            {sheet !== null ? (
              <Button className="again mt-8 inline-flex" onPress={closeInfo}>
                <ArrowUp aria-hidden size={16} strokeWidth={3} />
                {guide.top}
              </Button>
            ) : (
              <a href="#play" className="again mt-8 inline-flex">
                <ArrowUp aria-hidden size={16} strokeWidth={3} />
                {guide.top}
              </a>
            )}
            <AdSlot client={ADSENSE_CLIENT} slot={ADSENSE_SLOTS.gameGuide} lang={lang} />
            <section aria-labelledby="others" className="mt-12">
              <h2 id="others" className="text-2xl font-black">
                {guide.others}
              </h2>
              <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {GAMES.filter(({ slug }) => slug !== game.slug).map((other) => (
                  <GameCard key={other.slug} game={other} lang={lang} lazy />
                ))}
              </div>
            </section>
          </div>
          <Footer route={{ lang, slug: game.slug }} />
        </div>
      </div>
    </div>
  )
}
