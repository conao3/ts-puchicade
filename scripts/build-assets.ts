// Draw the share images and the icons that are committed in public/. Run it
// with `nix develop --command pnpm run assets` after changing a game's name,
// tagline, color or thumbnail, or the icon.
import { execFile } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { findGame } from "../src/games/registry.ts"
import { ROUTES } from "../src/routes.ts"
import type { Route } from "../src/routes.ts"
import { cardName, pageText } from "../src/seo.ts"

const run = promisify(execFile)
const root = join(import.meta.dirname, "..")
const fonts = process.env.PUCHICADE_FONTS
if (!fonts) throw new Error("PUCHICADE_FONTS is not set. Run this in `nix develop`.")

const INK = "#2a1b3d"
const WIDTH = 1200
const HEIGHT = 630
const PICTURE = { x: 680, y: 100, width: 464, height: 290 }
const TEXT_WIDTH = 500
const BRAND_TOP = 528

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
const uri = (data: Buffer, type: string) => `data:${type};base64,${data.toString("base64")}`

const segmenters = {
  ja: new Intl.Segmenter("ja", { granularity: "word" }),
  en: new Intl.Segmenter("en", { granularity: "word" }),
}
/** Widths in em, a little wider than the font so that a line never runs out of the card. */
const widthOf = (text: string) =>
  Array.from(text).reduce((sum, letter) => sum + (letter > "\u2e80" ? 1 : 0.6), 0)

/** Break between words, and never put closing punctuation at the start of a line. */
function wrap(text: string, lang: Route["lang"], ems: number): string[] {
  const words: string[] = []
  for (const { segment } of segmenters[lang].segment(text)) {
    const sticks = /^[、。!?,.:;%)」-]/u.test(segment) || /^[ぁ-んー]+$/u.test(segment)
    // Keep "Bite-sized" and a number with its unit together.
    const open = /(-|\d ?)$/.test(words.at(-1) ?? "")
    if (words.length > 0 && (sticks || open)) words[words.length - 1] += segment
    else words.push(segment)
  }
  const lines = [""]
  for (const word of words) {
    const line = lines.at(-1) ?? ""
    if (line && widthOf(line + word.trimEnd()) > ems) lines.push(word.trimStart())
    else lines[lines.length - 1] = line + word
  }
  return lines.map((line) => line.trim()).filter(Boolean)
}

type Block = { size: number; step: number; lines: string[] }

/** Lines at this size, or null when a line is too wide. */
function layOut(text: string, lang: Route["lang"], size: number, step: number): Block | null {
  const lines = wrap(text, lang, TEXT_WIDTH / size)
  return lines.every((line) => widthOf(line) * size <= TEXT_WIDTH) ? { size, step, lines } : null
}

const drawLines = ({ lines, step }: Block, top: number) =>
  lines
    .map((line, index) => `<text x="60" y="${top + index * step}">${escape(line)}</text>`)
    .join("")

/** The largest name that leaves room for the tagline. */
function arrange(route: Route): string {
  const { heading, tagline } = pageText(route)
  const lead = layOut(tagline, route.lang, 30, 48)
  for (const size of [84, 76, 68, 62, 56, 50]) {
    const title = layOut(heading, route.lang, size, size * 1.25)
    if (!title || !lead) continue
    const top = 90 + size
    const leadTop = top + (title.lines.length - 1) * title.step + 44 + lead.size
    if (leadTop + (lead.lines.length - 1) * lead.step > BRAND_TOP - 30) continue
    return `<g font-size="${size}" font-weight="700">${drawLines(title, top)}</g>
<g font-size="${lead.size}">${drawLines(lead, leadTop)}</g>`
  }
  throw new Error(`The share image has no room for: ${heading}`)
}

type Pictures = { icon: string; mark: string; thumbnails: Map<string, string> }

function card(route: Route, { icon, mark, thumbnails }: Pictures): string {
  const game = findGame(route.slug)
  const picture = (href: string, x: number, y: number, width: number, id: string) => {
    const height = (width * 5) / 8
    const box = `x="${x}" y="${y}" width="${width}" height="${height}" rx="22"`
    return `<clipPath id="${id}"><rect ${box}/></clipPath><image href="${href}" x="${x}" y="${y}" width="${width}" height="${height}" clip-path="url(#${id})"/><rect ${box} fill="none" stroke="${INK}" stroke-width="7"/>`
  }
  const own = thumbnails.get(route.slug ?? "")
  const pictures = own
    ? picture(own, PICTURE.x, PICTURE.y, PICTURE.width, "own")
    : [...thumbnails.values()]
        .slice(0, 3)
        .map((href, index) =>
          picture(href, [680, 870, 660][index]!, [36, 170, 304][index]!, 300, `p${index}`),
        )
        .join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Noto Sans CJK JP" fill="${INK}">
<rect width="${WIDTH}" height="${HEIGHT}" fill="#fff3d6"/>
<path d="M650 0H${WIDTH}V${HEIGHT}H580Z" fill="${game?.color ?? "#ffd98a"}"/>
${pictures}
${arrange(route)}
<image href="${mark}" x="60" y="${BRAND_TOP}" width="58" height="58"/>
<text x="132" y="571" font-size="38" font-weight="700">puchicade</text>
<clipPath id="face"><circle cx="1002" cy="557" r="29"/></clipPath>
<image href="${icon}" x="973" y="528" width="58" height="58" clip-path="url(#face)"/>
<text x="1046" y="570" font-size="32" font-weight="700">conao3</text>
</svg>`
}

const work = await mkdtemp(join(tmpdir(), "puchicade-assets-"))
try {
  const svg = async (path: string) => uri(await readFile(join(root, path)), "image/svg+xml")
  const slugs = ROUTES.flatMap(({ lang, slug }) => (lang === "ja" && slug ? [slug] : []))
  const pictures: Pictures = {
    icon: uri(await readFile(join(root, "src/assets/icon.jpg")), "image/jpeg"),
    mark: await svg("public/favicon.svg"),
    thumbnails: new Map(
      await Promise.all(
        slugs.map(async (slug) => [slug, await svg(`src/games/${slug}/thumbnail.svg`)] as const),
      ),
    ),
  }
  const render = async (name: string, source: string, out: string, ...options: string[]) => {
    const file = join(work, `${name}.svg`)
    await writeFile(file, source)
    const font = ["--skip-system-fonts", "--use-fonts-dir", fonts]
    await run("resvg", [...font, ...options, file, out])
    return out
  }

  const cards = ROUTES.map((route) => ({ name: cardName(route), source: card(route, pictures) }))
  const og = join(root, "public/og")
  await rm(og, { recursive: true, force: true })
  await mkdir(og, { recursive: true })
  await Promise.all(cards.map(({ name, source }) => render(name, source, join(og, name))))

  const icon = await readFile(join(root, "public/favicon.svg"), "utf8")
  const sizes = await Promise.all(
    ["16", "32"].map((size) => render(`icon-${size}`, icon, join(work, `${size}.png`), "-w", size)),
  )
  await run("magick", [...sizes, join(root, "public/favicon.ico")])
  // Apple shows transparent parts in black, so the background is opaque.
  const touch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#fff3d6"/><svg x="8" y="8" width="48" height="48" viewBox="0 0 64 64">${icon.replace(/^<svg[^>]*>|<\/svg>\s*$/g, "")}</svg></svg>`
  const touchFile = await render("touch", touch, join(work, "touch.png"), "-w", "180")
  const appleIcon = join(root, "public/apple-touch-icon.png")
  await run("magick", [touchFile, "-alpha", "off", "-strip", `PNG24:${appleIcon}`])
  console.log(`Wrote ${ROUTES.length} share images and the icons to public/`)
} finally {
  await rm(work, { recursive: true, force: true })
}
