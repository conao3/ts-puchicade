import { Link } from "react-aria-components"
import { COPY } from "./copy.ts"
import { otherLang, routePath } from "./routes.ts"
import type { Route } from "./routes.ts"

/** A link to the same page in the other language, named in that language. */
export function LangLink({ route, className = "lang" }: { route: Route; className?: string }) {
  const lang = otherLang(route.lang)
  return (
    <Link
      href={PAGE_BASE + routePath({ ...route, lang })}
      hrefLang={lang}
      lang={lang}
      className={className}
    >
      {COPY[lang].langName}
    </Link>
  )
}
