import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { RouterProvider } from "react-aria-components"
import { Footer } from "./Footer.tsx"
import { GamePage } from "./GamePage.tsx"
import { Portal } from "./Portal.tsx"
import { configureAds, syncAdSound } from "./ads/adBreak.ts"
import { findGame } from "./games/registry.ts"
import { loadMuted, mutedStore } from "./games/shared/sound.ts"
import { NavigateContext } from "./navigate.ts"
import { parseRoute } from "./routes.ts"
import type { Route } from "./routes.ts"
import { pageText, pageUrl } from "./seo.ts"

/** Keep the parts of the head that a reader or a bookmark uses. */
function updateHead(route: Route): void {
  const { title, description } = pageText(route)
  document.documentElement.lang = route.lang
  document.title = title
  document.querySelector('meta[name="description"]')?.setAttribute("content", description)
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", pageUrl(route))
}

export function App({ first }: { first: Route }) {
  const [route, setRoute] = useState(first)
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    // Render before the browser restores the scroll position.
    const onPopState = () => {
      const next = parseRoute(location.pathname, PAGE_BASE)
      if (!next) return
      flushSync(() => setRoute(next))
      updateHead(next)
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  useEffect(() => {
    loadMuted()
    configureAds(mutedStore.state)
    const { unsubscribe } = mutedStore.subscribe((muted) => syncAdSound(muted))
    return unsubscribe
  }, [])

  const navigate = (href: string) => {
    const url = new URL(href, location.href)
    const next = url.origin === location.origin ? parseRoute(url.pathname, PAGE_BASE) : null
    if (!next) {
      location.assign(url)
      return
    }
    history.pushState(null, "", url)
    flushSync(() => setRoute(next))
    updateHead(next)
    if (next.slug !== route.slug) window.scrollTo({ top: 0, behavior: "instant" })
    main.current?.focus({ preventScroll: true })
  }

  const game = findGame(route.slug)
  return (
    <RouterProvider navigate={navigate}>
      <NavigateContext value={navigate}>
        <main ref={main} tabIndex={-1} className="outline-none">
          {game ? (
            <GamePage key={game.slug} game={game} lang={route.lang} />
          ) : (
            <Portal route={route} />
          )}
        </main>
      </NavigateContext>
      {!game && <Footer route={route} />}
    </RouterProvider>
  )
}
