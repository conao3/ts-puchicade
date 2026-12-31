import type { PlayModule } from "../cabinet/play.ts"
import { loadSprite } from "./shared/sprites.ts"

const plays = import.meta.glob<PlayModule>("./*/play.ts")
const thumbnails = import.meta.glob<string>("./*/thumbnail.webp", {
  eager: true,
  query: "?url",
  import: "default",
})

const backgrounds = import.meta.glob<string>("./*/bg*.webp", {
  eager: true,
  query: "?url",
  import: "default",
})

export function loadPlay(slug: string): Promise<PlayModule> {
  const load = plays[`./${slug}/play.ts`]
  if (!load) throw new Error(`src/games/${slug}/play.ts is missing`)
  return load()
}

/**
 * Ask for the pictures that fill the canvas before the code of the game arrives.
 *
 * A preload link in the page would ask even earlier, but then the pictures share a slow line with
 * the scripts, and the game starts later.
 */
export function preloadBackgrounds(slug: string): void {
  for (const [path, url] of Object.entries(backgrounds)) {
    if (path.startsWith(`./${slug}/`)) loadSprite(url)
  }
}

export function thumbnailOf(slug: string): string {
  const url = thumbnails[`./${slug}/thumbnail.webp`]
  if (!url) throw new Error(`src/games/${slug}/thumbnail.webp is missing`)
  return url
}
