import { PLAYER_NAME_MAX } from "./api/schema.ts"
import { COPY } from "./copy.ts"
import { GAMES, findGame } from "./games/registry.ts"
import { ROUTES, otherLang, routePath } from "./routes.ts"
import type { Route } from "./routes.ts"
import { ADSENSE_CLIENT, BRAND, LANGS, ORIGIN, REPOSITORY, SITE_BASE } from "./site.ts"
import type { Lang } from "./site.ts"

export const pageUrl = (route: Route): string => `${ORIGIN}${SITE_BASE}${routePath(route)}`
export const cardName = ({ lang, slug }: Route): string => `${slug ?? "home"}-${lang}.png`
const cardUrl = (route: Route): string => `${ORIGIN}${SITE_BASE}og/${cardName(route)}`

export type PageText = { heading: string; title: string; tagline: string; description: string }

export function pageText({ lang, slug }: Route): PageText {
  const game = findGame(slug)?.copy[lang]
  const { home } = COPY[lang]
  const heading = game?.name ?? home.heading
  return {
    heading,
    title: `${game?.title ?? home.title} | ${BRAND}`,
    tagline: game?.tagline ?? home.tagline,
    description: game?.description ?? home.description,
  }
}

const alternates = ({ slug }: Route) => [
  ...LANGS.map((lang) => ({ hreflang: lang as string, href: pageUrl({ lang, slug }) })),
  { hreflang: "x-default", href: pageUrl({ lang: "ja", slug }) },
]

const author = {
  "@type": "Person",
  "@id": `${ORIGIN}${SITE_BASE}#author`,
  name: "conao3",
  url: "https://s.conao3.com/en/portfolio/",
  image: "https://s.conao3.com/assets/icon.jpg",
  jobTitle: "Software Engineer",
  sameAs: [
    "https://github.com/conao3",
    "https://x.com/conao_3",
    "https://www.linkedin.com/in/conao3/",
    "https://techbookfest.org/organization/b48gui73eygdZDs02kqB1C",
  ],
}

/** The host's WebSite is the blog, so every page describes itself as a WebPage of it. */
export function structuredData(route: Route) {
  const { lang, slug } = route
  const text = pageText(route)
  const url = pageUrl(route)
  const free = { "@type": "Offer", price: 0, priceCurrency: "USD" }
  const main = {
    "@type": slug ? "VideoGame" : "WebApplication",
    "@id": `${url}#app`,
    url,
    name: slug ? text.heading : BRAND,
    description: text.description,
    inLanguage: lang,
    applicationCategory: "GameApplication",
    operatingSystem: "Any",
    ...(slug ? { gamePlatform: "Web browser", playMode: "https://schema.org/SinglePlayer" } : {}),
    isAccessibleForFree: true,
    offers: free,
    image: cardUrl(route),
    author: { "@id": author["@id"] },
  }
  const trail = [
    { name: "Conao3 Notes", item: `${ORIGIN}/` },
    { name: BRAND, item: pageUrl({ lang, slug: null }) },
    ...(slug ? [{ name: text.heading, item: url }] : []),
  ]
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: text.title,
        description: text.description,
        inLanguage: lang,
        isPartOf: { "@type": "WebSite", name: "Conao3 Notes", url: `${ORIGIN}/` },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        mainEntity: { "@id": `${url}#app` },
        primaryImageOfPage: cardUrl(route),
      },
      main,
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: trail.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          ...item,
        })),
      },
      author,
    ],
  }
}

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")

function tag(name: string, attributes: Record<string, string>) {
  const list = Object.entries(attributes).map(([key, value]) => `${key}="${escape(value)}"`)
  return `<${name} ${list.join(" ")} />`
}

const ogLocale: Record<Lang, string> = { ja: "ja_JP", en: "en_US" }

export function renderHead(route: Route): string {
  const text = pageText(route)
  const named = (name: string, content: string) => tag("meta", { name, content })
  const property = (key: string, content: string) => tag("meta", { property: key, content })
  return [
    `<title>${escape(text.title)}</title>`,
    named("description", text.description),
    named("author", "conao3"),
    tag("link", { rel: "canonical", href: pageUrl(route) }),
    ...alternates(route).map((link) => tag("link", { rel: "alternate", ...link })),
    property("og:title", text.title),
    property("og:description", text.description),
    property("og:type", "website"),
    property("og:url", pageUrl(route)),
    property("og:image", cardUrl(route)),
    property("og:image:width", "1200"),
    property("og:image:height", "630"),
    property("og:image:alt", text.heading),
    property("og:site_name", BRAND),
    property("og:locale", ogLocale[route.lang]),
    property("og:locale:alternate", ogLocale[otherLang(route.lang)]),
    named("twitter:card", "summary_large_image"),
    named("twitter:site", "@conao_3"),
    named("twitter:creator", "@conao_3"),
    ...(ADSENSE_CLIENT
      ? [
          named("google-adsense-account", ADSENSE_CLIENT),
          `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${escape(ADSENSE_CLIENT)}" data-ad-frequency-hint="30s" crossorigin="anonymous"></script>`,
        ]
      : []),
    `<script type="application/ld+json">${JSON.stringify(structuredData(route)).replaceAll("<", "\\u003c")}</script>`,
  ].join("\n    ")
}

export function renderSitemap(): string {
  const pages = ROUTES.map((route) => {
    const links = alternates(route).map((link) => tag("xhtml:link", { rel: "alternate", ...link }))
    return [`<loc>${pageUrl(route)}</loc>`, ...links].map((line) => `    ${line}\n`).join("")
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages.map((page) => `  <url>\n${page}  </url>\n`).join("")}</urlset>
`
}

const pageLink = (route: Route, note: string) =>
  `- [${pageText(route).heading}](${pageUrl(route)}): ${note}`

export function renderLlms(): string {
  const games = GAMES.flatMap(({ slug, copy }) => [
    `### ${copy.en.name}`,
    "",
    copy.en.description,
    "",
    ...copy.en.howTo.map((step) => `- ${step}`),
    "",
    pageLink({ lang: "en", slug }, "English"),
    pageLink({ lang: "ja", slug }, "Japanese"),
    "",
  ])
  const { pekora, home } = COPY.en
  return `# ${BRAND}

> ${home.description}

${BRAND} is a collection of small canvas games by conao3. Every game starts when its page opens, works with touch and mouse, and keeps the best score in the browser. After a run, the player can enter a name of up to ${PLAYER_NAME_MAX} characters and submit the score to the leaderboard of that game, which shows the best score of each player. The site also counts the runs played in each game. There is no account.

## Pages

${LANGS.map((lang) => pageLink({ lang, slug: null }, lang === "ja" ? "Japanese" : "English")).join("\n")}

## Games

${games.join("\n")}
## Related

- [${pekora.name}](${pekora.href}): ${pekora.note}
- [Source code](${REPOSITORY}): Apache-2.0
- [Sitemap](${ORIGIN}${SITE_BASE}sitemap.xml)
`
}
