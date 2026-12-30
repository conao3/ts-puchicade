// Draw the share images and the icons that are committed in public/. Run it
// with `nix develop --command pnpm run assets` after changing a game's name,
// tagline or thumbnail, or the icon.
import { execFile } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { ROUTES } from "../src/routes.ts"
import type { Route } from "../src/routes.ts"
import { cardName, pageText } from "../src/seo.ts"

const run = promisify(execFile)
const root = join(import.meta.dirname, "..")
const fonts = process.env.PUCHICADE_FONTS
if (!fonts) throw new Error("PUCHICADE_FONTS is not set. Run this in `nix develop`.")

const WIDTH = 1200
const HEIGHT = 630
const TEXT = { x: 88, y: 100, width: 530, bottom: 440 }
const BRAND = { left: 88, right: 1112, top: 492, icon: 72 }
const TITLE_COLOR = "#f2f2f2"
/** The picture of one game, and the three of the list. */
const PICTURE = { x: 672, y: 104, width: 440, radius: 20 }
const CASCADE = [
  { x: 660, y: 74 },
  { x: 660, y: 267 },
  { x: 856, y: 170 },
].map((at) => ({ ...at, width: 264, radius: 16 }))

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
const uri = (data: Buffer, type: string) => `data:${type};base64,${data.toString("base64")}`

const segmenters = {
  ja: new Intl.Segmenter("ja", { granularity: "word" }),
  en: new Intl.Segmenter("en", { granularity: "word" }),
}
/** Widths in em, a little wider than the font so that a line never runs out of the card. */
const widthOf = (text: string) =>
  Array.from(text).reduce((sum, letter) => sum + (letter > "\u2e80" ? 1 : 0.6), 0)

const KATAKANA = /^[ァ-ヴー]+$/u

/** Break between words, and never put closing punctuation at the start of a line. */
function wrap(text: string, lang: Route["lang"], ems: number): string[] {
  const words: string[] = []
  for (const { segment } of segmenters[lang].segment(text)) {
    const sticks = /^[、。!?,.:;%)」-]/u.test(segment) || /^[ぁ-んー]+$/u.test(segment)
    const last = words.at(-1) ?? ""
    // Keep "Bite-sized" and a number with its unit together.
    const open = /(-|\d ?)$/.test(last)
    // The segmenter cuts some loanwords in two, and a suffix such as 集 belongs to its word.
    const loan =
      KATAKANA.test(last) && (KATAKANA.test(segment) || /^\p{Script=Han}$/u.test(segment))
    if (words.length > 0 && (sticks || open || loan)) words[words.length - 1] += segment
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
  let ems = TEXT.width / size
  let lines = wrap(text, lang, ems)
  if (lines.some((line) => widthOf(line) > ems)) return null
  // Narrow the column while the number of lines stays, so that no word is left alone at the end.
  for (;;) {
    ems -= 0.25
    const next = wrap(text, lang, ems)
    if (next.length > lines.length || next.some((line) => widthOf(line) > ems)) break
    lines = next
  }
  return { size, step, lines }
}

const drawLines = ({ lines, step }: Block, top: number) =>
  lines
    .map((line, index) => `<text x="${TEXT.x}" y="${top + index * step}">${escape(line)}</text>`)
    .join("")

/** The largest name that leaves room for the tagline. */
function arrange(route: Route): string {
  const { heading, tagline } = pageText(route)
  const lead = layOut(tagline, route.lang, 30, 48)
  for (const size of [72, 66, 60, 56, 52, 48]) {
    const title = layOut(heading, route.lang, size, size * 1.3)
    if (!title || !lead) continue
    const top = TEXT.y + size * 0.88
    const leadTop = top + (title.lines.length - 1) * title.step + 40 + lead.size
    if (leadTop + (lead.lines.length - 1) * lead.step > TEXT.bottom) continue
    return `<g font-size="${size}" font-weight="700" fill="${TITLE_COLOR}">${drawLines(title, top)}</g>
<g font-size="${lead.size}" fill="#b8c0cc">${drawLines(lead, leadTop)}</g>`
  }
  throw new Error(`The share image has no room for: ${heading}`)
}

const FRAME_COLORS = ["rgb(12, 173, 142)", "rgb(24, 142, 220)", "rgb(86, 129, 255)"]

/** The corner of the cards on every site of conao3.com. It is a file of its own, so its ids stay its own. */
function frame(width: number, height: number, flip: boolean): string {
  const thickness = 38
  const radius = 40
  const fade = 0.25
  const corner = thickness + radius
  const path = `M 0 0 H ${width} V ${thickness} H ${corner} A ${radius} ${radius} 0 0 0 ${thickness} ${corner} V ${height} H 0 Z`
  const stops = FRAME_COLORS.map(
    (color, index) => `<stop offset="${index / (FRAME_COLORS.length - 1)}" stop-color="${color}"/>`,
  ).join("")
  const fades = `<stop offset="0" stop-color="#fff"/><stop offset="${1 - fade}" stop-color="#fff"/><stop offset="1" stop-color="#000"/>`
  const turn = flip ? ` transform="rotate(180 ${width / 2} ${height / 2})"` : ""
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="${height}" x2="${width}" y2="0">${stops}</linearGradient><linearGradient id="fx" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${width}" y2="0">${fades}</linearGradient><linearGradient id="fy" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${height}">${fades}</linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${corner}" fill="url(#fx)"/><rect width="${corner}" height="${height}" fill="url(#fy)"/><rect width="${corner}" height="${corner}" fill="#fff"/></mask></defs><path d="${path}" fill="url(#g)" mask="url(#m)"${turn}/></svg>`
  return uri(Buffer.from(svg), "image/svg+xml")
}

type Pictures = { icon: string; mark: string; thumbnails: Map<string, string> }
type Spot = { x: number; y: number; width: number; radius: number }

function picture(href: string, { x, y, width, radius }: Spot, id: string): string {
  const height = (width * 5) / 8
  const box = `x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"`
  return `<clipPath id="${id}"><rect ${box}/></clipPath>
<rect ${box} fill="#000" filter="url(#shadow)"/>
<image href="${href}" x="${x}" y="${y}" width="${width}" height="${height}" clip-path="url(#${id})"/>
<rect ${box} fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3"/>`
}

function card(route: Route, { icon, mark, thumbnails }: Pictures): string {
  const own = thumbnails.get(route.slug ?? "")
  const pictures = own
    ? picture(own, PICTURE, "own")
    : CASCADE.map((spot, index) =>
        picture([...thumbnails.values()][index]!, spot, `p${index}`),
      ).join("")
  const middle = BRAND.top + BRAND.icon / 2
  const face = BRAND.left + BRAND.icon / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Noto Sans CJK JP">
<filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.75"/></filter>
<rect width="${WIDTH}" height="${HEIGHT}" fill="rgb(17, 17, 17)"/>
<image href="${frame(760, 420, false)}" x="0" y="0" width="760" height="420"/>
<image href="${frame(400, 220, true)}" x="800" y="410" width="400" height="220"/>
${pictures}
${arrange(route)}
<clipPath id="face"><circle cx="${face}" cy="${middle}" r="${BRAND.icon / 2}"/></clipPath>
<image href="${icon}" x="${BRAND.left}" y="${BRAND.top}" width="${BRAND.icon}" height="${BRAND.icon}" clip-path="url(#face)"/>
<g font-weight="700" fill="${TITLE_COLOR}">
<text x="${BRAND.left + BRAND.icon + 22}" y="${middle + 13}" font-size="36">conao3</text>
<text x="${BRAND.right}" y="${BRAND.top + 28}" font-size="38" text-anchor="end">puchicade</text>
</g>
<image href="${mark}" x="${BRAND.right - 252}" y="${BRAND.top - 8}" width="48" height="48"/>
<text x="${BRAND.right}" y="${BRAND.top + 70}" font-size="26" fill="#afafaf" text-anchor="end">s.conao3.com/games</text>
</svg>`
}

const work = await mkdtemp(join(tmpdir(), "puchicade-assets-"))
try {
  /** resvg gets every picture as PNG. */
  const png = async (path: string) => {
    const file = join(work, `${path.replaceAll("/", "-")}.png`)
    await run("magick", [join(root, path), "-strip", file])
    return uri(await readFile(file), "image/png")
  }
  const slugs = ROUTES.flatMap(({ lang, slug }) => (lang === "ja" && slug ? [slug] : []))
  const pictures: Pictures = {
    icon: uri(await readFile(join(root, "src/assets/icon.jpg")), "image/jpeg"),
    mark: await png("src/assets/mark.webp"),
    thumbnails: new Map(
      await Promise.all(
        slugs.map(async (slug) => [slug, await png(`src/games/${slug}/thumbnail.webp`)] as const),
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
  const appleIcon = join(root, "public/apple-touch-icon.png")
  const fit = "-filter Lanczos -resize 154x154"
  const place =
    "-background #fff3d6 -gravity center -extent 180x180 -alpha remove -alpha off -strip"
  const options = `${fit} ${place}`.split(" ")
  await run("magick", [join(root, "src/assets/mark.webp"), ...options, `PNG24:${appleIcon}`])
  console.log(`Wrote ${ROUTES.length} share images and the icons to public/`)
} finally {
  await rm(work, { recursive: true, force: true })
}
