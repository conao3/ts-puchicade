// The rest of the host belongs to other Workers, so every local reference in
// the build must stay under the base path and point to a file that exists.
// Usage: node scripts/check-dist.mjs [DIRECTORY [BASE]]
import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"

const root = join(import.meta.dirname, "..")
const dist = resolve(process.argv[2] ?? join(root, "dist"))
const site = "/games/"
const base = process.argv[3] ?? site
const origin = "https://s.conao3.com"
const read = (name) => readFileSync(join(dist, name), "utf8")
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1])

const names = readdirSync(dist, { recursive: true }).map(String)
const pages = names.filter((name) => name.endsWith("index.html"))
const urlOf = (page) => origin + site + page.replace(/index\.html$/, "")

const slugs = readdirSync(join(root, "src/games")).filter((name) =>
  existsSync(join(root, "src/games", name, "play.ts")),
)
const expected = ["", ...slugs.map((slug) => `${slug}/`)]
  .flatMap((path) => [path, `en/${path}`])
  .map((path) => `${path}index.html`)
assert.deepEqual(new Set(pages), new Set(expected), "every game has a page in each language")

for (const name of [
  "404.html",
  "sitemap.xml",
  "llms.txt",
  "robots.txt",
  "_headers",
  "favicon.svg",
  "favicon.ico",
  "apple-touch-icon.png",
]) {
  assert.ok(names.includes(name), `${name} is missing`)
}

const titles = new Set()
const descriptions = new Set()
for (const page of pages) {
  const html = read(page)
  const url = urlOf(page)
  const one = (pattern, what) => {
    const found = all(html, pattern)
    assert.equal(found.length, 1, `${page} must have one ${what}`)
    assert.ok(found[0].trim(), `${page} has an empty ${what}`)
    return found[0]
  }
  titles.add(one(/<title>([^<]*)</g, "title"))
  descriptions.add(one(/<meta name="description" content="([^"]*)"/g, "description"))
  one(/<h1[^>]*>([^<]*)</g, "h1")
  assert.equal(one(/<link rel="canonical" href="([^"]*)"/g, "canonical"), url)
  assert.equal(one(/<html lang="([^"]*)"/g, "lang"), page.startsWith("en/") ? "en" : "ja")
  assert.equal(html.includes("<footer"), true, `${page} has no footer`)
  assert.equal(html.includes("<!--seo-head-->"), false)
  JSON.parse(one(/<script type="application\/ld\+json">(.*?)<\/script>/gs, "JSON-LD"))

  // Every page that this one names as a translation must name it back.
  const links = new Map(
    [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((match) => [
      match[1],
      match[2],
    ]),
  )
  assert.deepEqual([...links.keys()], ["ja", "en", "x-default"], page)
  assert.equal(links.get("x-default"), links.get("ja"))
  assert.ok([...links.values()].includes(url))
  for (const href of links.values()) {
    const other = `${href.slice((origin + site).length)}index.html`
    assert.ok(read(other).includes(`rel="alternate" hreflang="ja" href="${links.get("ja")}"`))
  }

  const card = one(/<meta property="og:image" content="([^"]*)"/g, "og:image")
  const png = readFileSync(join(dist, card.slice((origin + site).length)))
  assert.equal(png.toString("latin1", 1, 4), "PNG")
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], card)
}
assert.equal(titles.size, pages.length, "titles are unique")
assert.equal(descriptions.size, pages.length, "descriptions are unique")
assert.deepEqual(new Set(all(read("sitemap.xml"), /<loc>([^<]+)</g)), new Set(pages.map(urlOf)))
assert.ok(read("404.html").includes('<meta name="robots" content="noindex" />'))

const icon = readFileSync(join(dist, "favicon.ico"))
assert.deepEqual([icon.readUInt16LE(0), icon.readUInt16LE(2)], [0, 1], "favicon.ico is an icon")
assert.deepEqual([icon[6], icon[22]], [16, 32], "favicon.ico has 16 and 32 px")
const touch = readFileSync(join(dist, "apple-touch-icon.png"))
assert.deepEqual([touch.readUInt32BE(16), touch.readUInt32BE(20)], [180, 180])
assert.ok([0, 2, 3].includes(touch[25]), "apple-touch-icon.png has no alpha channel")

let checked = 0
for (const name of names) {
  if (!/\.(html|css|js|svg|txt|xml|_headers)$|^_headers$/.test(name)) continue
  const text = read(name)
  // Scripts include libraries, whose messages are not ours to change.
  const ours = name.endsWith(".js") ? "" : text
  assert.equal(/[\u00b7\u30fb\u2014\u00b6\u00a7]/u.test(ours), false, `${name} has a banned symbol`)
  if (name === "404.html" || !/\.(html|css|js)$/.test(name)) continue
  const pattern = name.endsWith(".html")
    ? /\s(?:href|src)="(\/[^"]*)"/g
    : /(?:url\(|["'`])(\/(?:games|assets|og|src)\/[^"'`)]*)/g
  for (const url of all(text, pattern)) {
    // Scripts also hold the published path for the metadata.
    if (name.endsWith(".js") && url === site) continue
    assert.ok(url.startsWith(base), `${name} refers to ${url}`)
    const path = url.slice(base.length)
    const file = path === "" || path.endsWith("/") ? `${path}index.html` : path
    if (/\.\w+$/.test(file)) {
      assert.ok(existsSync(join(dist, file)), `${name} refers to missing ${url}`)
    }
    checked += 1
  }
}
assert.ok(checked > 50)
console.log(`${pages.length} pages and ${checked} local references are correct under ${base}`)
