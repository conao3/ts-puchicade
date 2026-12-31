import { ArrowDown, Check, ChevronRight, Copy as CopyIcon, Pencil, RotateCcw } from "lucide-react"
import { useContext, useEffect, useId, useRef, useState } from "react"
import type { FormEvent } from "react"
import { Button } from "react-aria-components"
import { playerProfile, submitScore } from "../api/client.ts"
import type { SubmitError } from "../api/client.ts"
import { PLAYER_NAME_MAX, isPlayerName, normalizePlayerName } from "../api/schema.ts"
import type { SubmitScoreResponse } from "../api/schema.ts"
import { COPY, formatScore } from "../copy.ts"
import type { Copy } from "../copy.ts"
import { thumbnailOf } from "../games/modules.ts"
import { GAMES } from "../games/registry.ts"
import type { GameEntry } from "../games/registry.ts"
import { NavigateContext } from "../navigate.ts"
import { routePath } from "../routes.ts"
import { shareResult } from "../share.ts"
import type { SharePayload } from "../share.ts"
import type { Lang } from "../site.ts"
import { DESKTOP_QUERY } from "../site.ts"
import { RESULT_GUARD_S } from "./machine.ts"
import type { Hud } from "./machine.ts"
import { progressOf } from "./progress.ts"

function ProgressBar({ hud, t }: { hud: Hud; t: Copy }) {
  const progress = progressOf(hud)
  const label =
    progress.kind === "stage"
      ? t.result.stage(progress.stage, progress.maxStage)
      : progress.kind === "gap"
        ? t.result.gap(formatScore(progress.points))
        : progress.points > 0
          ? t.result.gain(formatScore(progress.points))
          : t.result.tie
  return (
    <>
      <div
        className="progress"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        data-kind={progress.kind}
      >
        <span className="progress-fill" style={{ width: `${progress.percent}%` }} />
        {progress.kind === "gain" && progress.mark < 100 && (
          <span className="progress-mark" style={{ left: `${progress.mark}%` }} />
        )}
      </div>
      <p className="text-sm font-bold">{label}</p>
    </>
  )
}

/** The score goes to the ranking only when the player enters a name and submits it. */
function RankForm({
  slug,
  score,
  stage,
  t,
  onOpenRanking,
  onSaved,
}: {
  slug: string
  score: number
  stage: number
  t: Copy
  onOpenRanking?: () => void
  onSaved?: (result: SubmitScoreResponse) => void
}) {
  const [name, setName] = useState(() => playerProfile().name())
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<SubmitError | null>(null)
  const [saved, setSaved] = useState<SubmitScoreResponse | null>(null)
  const [editing, setEditing] = useState(false)
  const id = useId()
  const ready = isPlayerName(normalizePlayerName(name))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || sending) return
    setSending(true)
    setError(null)
    // Saving first also fixes the id that every later run uses.
    const { name: savedName, playerId } = playerProfile().saveName(name)
    const result = await submitScore({ slug, playerId, name: savedName, score, stage })
    setSending(false)
    setName(savedName)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // Sending the same run again only changes the name.
    setSaved((before) => ({ ...result.data, improved: before?.improved || result.data.improved }))
    onSaved?.(result.data)
    setEditing(false)
  }

  if (saved && !editing) {
    return (
      <div className="rank-saved">
        <p role="status" className="flex items-center justify-center gap-2">
          <strong className="text-lg leading-7 font-black tabular-nums">
            {t.ranking.of(formatScore(saved.rank), formatScore(saved.totalEntries))}
          </strong>
          <span className="verdict" data-improved={saved.improved}>
            {saved.improved ? t.ranking.improved : t.ranking.kept}
          </span>
        </p>
        <div className="mt-1 flex items-center justify-center gap-4">
          <a
            href="#ranking"
            className="rank-link"
            onClick={(event) => {
              if (!onOpenRanking) return
              event.preventDefault()
              onOpenRanking()
            }}
          >
            <ArrowDown aria-hidden size={14} strokeWidth={3} />
            {t.ranking.view}
          </a>
          <Button className="rank-link" onPress={() => setEditing(true)}>
            <Pencil aria-hidden size={13} strokeWidth={3} />
            {t.ranking.edit}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <form className="rank-form" onSubmit={(event) => void submit(event)}>
      <label htmlFor={id} className="block text-left text-xs font-bold text-mute">
        {t.ranking.name}
      </label>
      <div className="mt-1 flex gap-1.5">
        <input
          id={id}
          name="player-name"
          type="text"
          required
          maxLength={PLAYER_NAME_MAX}
          autoComplete="nickname"
          enterKeyHint="send"
          placeholder={t.ranking.placeholder}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (!window.matchMedia(DESKTOP_QUERY).matches) {
              window.scrollTo({ top: 0, behavior: "instant" })
            }
          }}
        />
        <Button type="submit" className="rank-submit" isDisabled={!ready || sending}>
          {sending ? t.ranking.submitting : t.ranking.submit}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-left text-xs font-bold text-alarm">
          {t.ranking.errors[error]}
        </p>
      )}
    </form>
  )
}

function XMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={15} height={15} fill="currentColor">
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  )
}

function ShareRow({ share, t }: { share: SharePayload; t: Copy }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) return
      await navigator.clipboard.writeText(`${share.text}\n${share.url}`)
    } catch {
      return
    }
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      setCopied(false)
    }, 2000)
  }
  return (
    <div className="share-row">
      <a
        className="share-action share-x"
        href={share.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        <XMark />
        {t.result.share.x}
      </a>
      <Button
        className="share-action share-copy"
        data-copied={copied ? "true" : undefined}
        onPress={() => void copy()}
      >
        {copied ? (
          <Check aria-hidden size={15} strokeWidth={3} />
        ) : (
          <CopyIcon aria-hidden size={15} strokeWidth={3} />
        )}
        <span aria-live="polite">{copied ? t.result.share.copied : t.result.share.copy}</span>
      </Button>
    </div>
  )
}

/** Mounted for one result, so nothing of it stays for the next run. */
export function ResultCard({
  game,
  lang,
  hud,
  leaving,
  onLeave,
  onRestart,
  onOpenRanking,
}: {
  game: GameEntry
  lang: Lang
  hud: Hud
  leaving: boolean
  onLeave: (name: "retry" | "next-game", go: () => void) => Promise<void>
  onRestart: () => void
  onOpenRanking?: () => void
}) {
  const t = COPY[lang]
  const navigate = useContext(NavigateContext)
  const shownAt = useRef(Infinity)
  useEffect(() => {
    shownAt.current = performance.now()
  }, [])

  const { score, stage, record, prevRecord } = hud
  const next = GAMES[(GAMES.indexOf(game) + 1) % GAMES.length]!
  const [saved, setSaved] = useState<SubmitScoreResponse | null>(null)
  const share =
    score > 0
      ? shareResult({
          game,
          lang,
          score,
          stage,
          rank: saved ? { rank: saved.runRank, totalEntries: saved.totalEntries } : undefined,
        })
      : null

  const leave = (name: "retry" | "next-game", go: () => void) => {
    // The last tap of the run may land on a button that has just appeared.
    if (leaving || performance.now() - shownAt.current < RESULT_GUARD_S * 1000) return
    void onLeave(name, go)
  }

  return (
    <div className="result" role="group" aria-label={t.result.label} aria-busy={leaving}>
      <div role="status" className="flex flex-col items-center">
        <p className="text-2xl leading-8 font-black text-alarm">
          {game.seconds === null ? t.result.overflow : t.result.time}
        </p>
        <p className="mb-1 text-5xl font-black tabular-nums">{formatScore(score)}</p>
        <p className="font-bold">
          {score > prevRecord && score === record
            ? t.result.best
            : t.result.record(formatScore(record))}
        </p>
        <ProgressBar hud={hud} t={t} />
      </div>
      {score > 0 && (
        <RankForm
          slug={game.slug}
          score={score}
          stage={stage}
          t={t}
          onOpenRanking={onOpenRanking}
          onSaved={(result) => setSaved(result)}
        />
      )}
      <Button className="replay" isDisabled={leaving} onPress={() => leave("retry", onRestart)}>
        <RotateCcw aria-hidden size={18} strokeWidth={3} />
        {t.bar.retry}
      </Button>
      <Button
        className="next-game"
        isDisabled={leaving}
        onPress={() =>
          leave("next-game", () => navigate(PAGE_BASE + routePath({ lang, slug: next.slug })))
        }
      >
        <img src={thumbnailOf(next.slug)} alt="" width={64} height={40} />
        <span className="min-w-0 flex-1 text-left leading-tight">
          <span className="block text-xs text-mute">{t.result.next}</span>
          <span className="block">{next.copy[lang].name}</span>
        </span>
        <ChevronRight aria-hidden size={18} strokeWidth={3} />
      </Button>
      {share && <ShareRow share={share} t={t} />}
    </div>
  )
}
