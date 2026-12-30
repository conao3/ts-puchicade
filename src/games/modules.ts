import type { PlayModule } from "../cabinet/play.ts"

const plays = import.meta.glob<PlayModule>("./*/play.ts")
const thumbnails = import.meta.glob<string>("./*/thumbnail.webp", {
  eager: true,
  query: "?url",
  import: "default",
})

export function loadPlay(slug: string): Promise<PlayModule> {
  const load = plays[`./${slug}/play.ts`]
  if (!load) throw new Error(`src/games/${slug}/play.ts is missing`)
  return load()
}

export function thumbnailOf(slug: string): string {
  const url = thumbnails[`./${slug}/thumbnail.webp`]
  if (!url) throw new Error(`src/games/${slug}/thumbnail.webp is missing`)
  return url
}
