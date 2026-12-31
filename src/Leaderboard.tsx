import { useSelector } from "@tanstack/react-store"
import { useEffect } from "react"
import { fetchLeaderboard, liveStore, playerProfile } from "./api/client.ts"
import type { Board } from "./api/client.ts"
import type { LeaderboardEntry } from "./api/schema.ts"
import { COPY, formatScore } from "./copy.ts"
import type { Copy } from "./copy.ts"
import type { Lang } from "./site.ts"

function Row({ entry, t, apart = false }: { entry: LeaderboardEntry; t: Copy; apart?: boolean }) {
  return (
    <li className="rank-row" data-self={entry.isSelf} data-apart={apart}>
      <span className="rank" data-rank={entry.rank}>
        {t.ranking.rank(formatScore(entry.rank))}
      </span>
      <span className="min-w-0 flex-1 truncate font-bold">{entry.name}</span>
      {entry.isSelf && <span className="you">{t.ranking.you}</span>}
      <span className="shrink-0 text-sm text-mute">{t.ranking.stage(entry.stage)}</span>
      <strong className="points">{formatScore(entry.score)}</strong>
    </li>
  )
}

function Entries({ board, t }: { board: Board | null | undefined; t: Copy }) {
  if (!board) {
    return <p className="rank-note">{board === null ? t.ranking.unavailable : t.ranking.loading}</p>
  }
  const { entries, self } = board
  if (entries.length === 0) return <p className="rank-note">{t.ranking.empty}</p>
  return (
    <ol className="rank-list">
      {entries.map((entry) => (
        <Row key={entry.rank} entry={entry} t={t} />
      ))}
      {self && !entries.some(({ isSelf }) => isSelf) && <Row entry={self} t={t} apart />}
    </ol>
  )
}

/** The best score of each player. The prerendered page does not know them yet. */
export function Leaderboard({ slug, lang }: { slug: string; lang: Lang }) {
  const t = COPY[lang]
  const board = useSelector(liveStore, (live) => live.boards[slug])
  const plays = useSelector(liveStore, (live) => live.plays[slug])
  useEffect(() => void fetchLeaderboard(slug, playerProfile().playerId()), [slug])
  return (
    <section id="ranking" className="leaderboard" aria-labelledby="ranking-heading">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="ranking-heading" className="text-2xl font-black">
          {t.ranking.heading}
        </h2>
        {plays !== undefined && (
          <span className="plays">{t.ranking.plays(formatScore(plays))}</span>
        )}
        {board && board.totalEntries > 0 && (
          <span className="text-sm font-bold text-mute">
            {t.ranking.players(formatScore(board.totalEntries))}
          </span>
        )}
      </div>
      <Entries board={board} t={t} />
    </section>
  )
}
