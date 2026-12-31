import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vite-plus/test"
import { COPY } from "../src/copy.ts"
import { GAMES } from "../src/games/registry.ts"
import { renderFiles } from "../src/prerender.tsx"
import { ROUTES, parseRoute, routeFile, routePath } from "../src/routes.ts"
import { cardName, pageText, pageUrl } from "../src/seo.ts"
import { ADSENSE_CLIENT, ADSENSE_SLOTS, LANGS, ORIGIN, SITE_BASE } from "../src/site.ts"

const root = join(import.meta.dirname, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")
const files = new Map(renderFiles(read("index.html")).map(({ file, text }) => [file, text]))
const all = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1])

describe("routes", () => {
  it("has a page per game and language", () => {
    expect(ROUTES.map(routePath)).toEqual([
      "",
      "en/",
      "split-blade/",
      "en/split-blade/",
      "ice-fishing/",
      "en/ice-fishing/",
      "cork-pull/",
      "en/cork-pull/",
    ])
  })

  it.each(["/games/", "/scratch/puchicade-preview/"])("reads its own paths under %s", (base) => {
    for (const route of ROUTES) {
      const path = base + routePath(route)
      expect(parseRoute(path, base)).toEqual(route)
      expect(parseRoute(path.slice(0, -1), base)).toEqual(route)
      expect(parseRoute(`${path}index.html`, base)).toEqual(route)
    }
    for (const path of ["/", "/blog/", `${base}nope/`, `${base}en/nope/`, `${base}cork-pull/x/`]) {
      expect(parseRoute(path, base), path).toBeNull()
    }
  })

  it("has the files that every registered game needs", () => {
    for (const { slug } of GAMES) {
      expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/)
      for (const file of ["play.ts", "thumbnail.webp"]) {
        expect(existsSync(join(root, "src/games", slug, file)), `${slug}/${file}`).toBe(true)
      }
    }
    const cards = readdirSync(join(root, "public/og"))
    expect(new Set(cards)).toEqual(new Set(ROUTES.map(cardName)))
  })

  it("uses a viewport without safe-area cover", () => {
    const template = read("index.html")
    expect(template).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    )
    expect(template).not.toContain("viewport-fit")
  })

  it("wraps game pages in the info sheet shell and keeps the footer inside it", () => {
    for (const route of ROUTES) {
      const html = files.get(routeFile(route)) ?? ""
      if (route.slug) {
        expect(html).toContain('class="game-page"')
        expect(html).toContain('class="sheet-bar"')
        expect(html).toContain('class="sheet-body"')
        expect(html).not.toContain('role="dialog"')
        expect(html.indexOf('class="sheet-body"')).toBeLessThan(html.indexOf("<footer"))
      } else {
        expect(html).not.toContain('class="game-page"')
        expect(html).not.toContain('class="sheet-body"')
      }
    }
  })
})

describe.each(ROUTES.map((route) => [routePath(route) || "/", route] as const))(
  "%s",
  (_, route) => {
    const html = files.get(routeFile(route)) ?? ""
    const head = html.slice(0, html.indexOf("</head>"))
    const text = pageText(route)

    it("has one of each search tag", () => {
      expect(html).toContain(`<html lang="${route.lang}">`)
      expect(all(head, /<title>([^<]+)</g)).toEqual([text.title.replaceAll("&", "&amp;")])
      expect(text.title).toMatch(/ \| puchicade$/)
      expect(all(head, /<meta name="description" content="([^"]+)"/g)).toEqual([text.description])
      expect(text.description.length).toBeLessThanOrEqual(route.lang === "ja" ? 120 : 170)
      expect(all(head, /<link rel="canonical" href="([^"]+)"/g)).toEqual([pageUrl(route)])
      expect(all(head, /<meta name="author" content="([^"]+)"/g)).toEqual(["conao3"])
      expect(all(head, /<meta property="og:image" content="([^"]+)"/g)).toEqual([
        `${ORIGIN}${SITE_BASE}og/${cardName(route)}`,
      ])
      expect(head).toContain('name="twitter:card" content="summary_large_image"')
      const properties = all(head, /<meta property="([^"]+)"/g)
      expect(new Set(properties).size).toBe(properties.length)
    })

    it("links both languages, with Japanese as the default", () => {
      const [ja, en] = LANGS.map((lang) => pageUrl({ ...route, lang }))
      expect(all(head, /hreflang="([^"]+" href="[^"]+)"/g)).toEqual([
        `ja" href="${ja}`,
        `en" href="${en}`,
        `x-default" href="${ja}`,
      ])
    })

    it("has parseable structured data", () => {
      const [json] = all(head, /<script type="application\/ld\+json">(.*?)<\/script>/g)
      const data: { "@graph": { "@type": string }[] } = JSON.parse(json ?? "")
      expect(data["@graph"].map((node) => node["@type"])).toEqual([
        "WebPage",
        route.slug ? "VideoGame" : "WebApplication",
        "BreadcrumbList",
        "Person",
      ])
    })

    it("can be read and followed without JavaScript", () => {
      expect(all(html, /<h1[^>]*>([^<]+)</g)).toEqual([text.heading])
      expect(html).toContain("<footer")
      const links = new Set(all(html, /<a [^>]*href="([^"]+)"/g))
      for (const { slug, copy } of GAMES) {
        if (slug === route.slug) {
          for (const line of [...copy[route.lang].howTo, ...copy[route.lang].tips]) {
            expect(html).toContain(line)
          }
        } else {
          expect(links).toContain(SITE_BASE + routePath({ ...route, slug }))
        }
      }
      for (const lang of LANGS) {
        const own = SITE_BASE + routePath({ ...route, lang })
        if (lang !== route.lang) expect(links).toContain(own)
      }
      if (route.slug) expect(links).toContain(SITE_BASE + routePath({ ...route, slug: null }))
      else expect(links).toContain(COPY[route.lang].pekora.href)
      expect(html).not.toContain('class="best"')
    })

    it("links to the privacy policy in the page language", () => {
      const privacy = COPY[route.lang].footer
      const expected =
        route.lang === "ja"
          ? ["https://s.conao3.com/ja/privacy/", "プライバシーポリシー"]
          : ["https://s.conao3.com/en/privacy/", "Privacy Policy"]
      expect([privacy.privacyHref, privacy.privacy]).toEqual(expected)
      const pattern = new RegExp(`<a [^>]*href="${expected[0]}"[^>]*>${expected[1]}</a>`)
      expect(html).toMatch(pattern)
    })
  },
)

const thumbnails = (html: string) =>
  [...html.matchAll(/<img [^>]*thumbnail\.webp[^>]*>/g)].map(([tag]) => tag)

describe("pictures", () => {
  it.each(ROUTES.filter(({ slug }) => slug !== null))(
    "keeps the cards below the game away from the first load of $lang/$slug",
    (route) => {
      const html = files.get(routeFile(route))!
      expect(thumbnails(html)).toHaveLength(GAMES.length - 1)
      for (const tag of thumbnails(html)) expect(tag).toContain('loading="lazy"')
      expect(html).not.toMatch(/<link rel="preload"[^>]*thumbnail/)
    },
  )

  it("loads the cards of the front page at once", () => {
    for (const tag of thumbnails(files.get("index.html")!)) {
      expect(tag).toContain('loading="eager"')
      expect(tag).toContain('decoding="async"')
    }
  })
})

describe("ads", () => {
  it("renders AdSense head tags and slot ids on public routes only", () => {
    expect(ADSENSE_CLIENT).toBe("ca-pub-6967466971667895")
    for (const route of ROUTES) {
      const html = files.get(routeFile(route)) ?? ""
      const slot = route.slug ? ADSENSE_SLOTS.gameGuide : ADSENSE_SLOTS.portal
      expect(html).toContain(`name="google-adsense-account" content="${ADSENSE_CLIENT}"`)
      expect(html).toContain(`adsbygoogle.js?client=${ADSENSE_CLIENT}`)
      expect(html).toContain(`data-ad-client="${ADSENSE_CLIENT}"`)
      expect(html).toContain(`data-ad-slot="${slot}"`)
    }
    for (const text of [
      read("public/404.html"),
      files.get("sitemap.xml") ?? "",
      files.get("llms.txt") ?? "",
    ]) {
      expect(text).not.toContain("data-ad-slot")
      expect(text).not.toContain("adsbygoogle")
    }
  })
})

describe("discovery files", () => {
  it("has distinct titles and descriptions", () => {
    for (const key of ["title", "description"] as const) {
      expect(new Set(ROUTES.map((route) => pageText(route)[key])).size).toBe(ROUTES.length)
    }
  })

  it("lists every page in the sitemap and in llms.txt", () => {
    const sitemap = files.get("sitemap.xml") ?? ""
    expect(all(sitemap, /<loc>([^<]+)</g)).toEqual(ROUTES.map(pageUrl))
    expect(all(sitemap, /hreflang="([^"]+)"/g)).toHaveLength(ROUTES.length * 3)
    for (const route of ROUTES) expect(files.get("llms.txt")).toContain(`(${pageUrl(route)})`)
  })

  it("opens the site to search and AI answers, but not to training", () => {
    const robots = read("public/robots.txt")
    expect(robots.match(/^User-agent: /gm)).toHaveLength(12)
    expect(robots.match(/^Content-Signal: search=yes, ai-input=yes, ai-train=no$/gm)).toHaveLength(
      2,
    )
    expect(robots.trimEnd()).toMatch(/\nSitemap: https:\/\/s\.conao3\.com\/games\/sitemap\.xml$/)
  })

  it("keeps the 404 page out of search and links back", () => {
    expect(read("public/404.html")).toContain('<meta name="robots" content="noindex" />')
    expect(read("public/404.html")).toContain(`href="${SITE_BASE}"`)
  })

  it("limits every header rule to the base path", () => {
    const rules = read("public/_headers")
      .split("\n")
      .filter((line) => /^\S/.test(line))
    expect(rules.length).toBeGreaterThan(5)
    for (const rule of rules) expect(rule.startsWith(SITE_BASE), rule).toBe(true)
  })
})

const digest = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16)
const partsOf = (text: string) => [
  ...(text.toLowerCase().match(/[a-z]+/g) ?? []),
  ...(text.match(/\p{Script=Han}+/gu) ?? []).flatMap((word) =>
    Array.from(word, (_, index) => word.slice(index, index + 2)),
  ),
]

describe("published text", () => {
  const banned = /[\u00b7\u30fb\u2014\u00b6\u00a7]/u
  // The name is stored as digests, so that this file does not publish it.
  const names = new Set([
    "3e77d1cf75a28b22",
    "ee63713002b5c3a3",
    "559f1660d3a84246",
    "20153d520927e517",
  ])
  const hasName = (text: string) =>
    [...new Set(partsOf(text))].some((part) => names.has(digest(part)))

  const inside = (directory: string): string[] =>
    readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
  /** Tracked and new files. The Nix build has no repository. */
  const sources = existsSync(join(root, ".git"))
    ? execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
        cwd: root,
        encoding: "utf8",
      })
        .trim()
        .split("\n")
        .filter((file) => existsSync(join(root, file)))
    : ["src", "scripts", "public"].flatMap(inside)
  const texts = [
    ...sources
      .filter((file) => !/\.(png|jpg|ico|webp|mp3)$/.test(file))
      .map((file) => [file, read(file)] as const),
    ...files,
  ]

  it("covers the sources and the pages", () => {
    const covered = texts.map(([file]) => file)
    for (const file of ["src/copy.ts", "index.html", "public/404.html", "llms.txt"]) {
      expect(covered).toContain(file)
    }
  })

  it("does not use banned symbols", () => {
    expect(banned.test("\u30fb")).toBe(true)
    expect(texts.filter(([, text]) => banned.test(text)).map(([file]) => file)).toEqual([])
  })

  it("names the author only as conao3", () => {
    expect(partsOf("Ada ab, 漢字名")).toEqual(["ada", "ab", "漢字", "字名", "名"])
    expect(texts.filter(([, text]) => hasName(text)).map(([file]) => file)).toEqual([])
  })
})
