import { useSelector } from "@tanstack/react-store"
import { ArrowDown, ArrowLeft, RotateCcw, Volume2, VolumeX } from "lucide-react"
import { useEffect, useRef } from "react"
import { Button, Link } from "react-aria-components"
import { COPY, formatDelta, formatScore } from "../copy.ts"
import type { Copy } from "../copy.ts"
import { thumbnailOf } from "../games/modules.ts"
import { GAMES } from "../games/registry.ts"
import type { GameEntry } from "../games/registry.ts"
import { loadMuted, mutedStore, setMuted } from "../games/shared/sound.ts"
import { onSpritesLoaded } from "../games/shared/sprites.ts"
import { LangLink } from "../LangLink.tsx"
import { routePath } from "../routes.ts"
import type { Lang } from "../site.ts"
import type { Hud, Machine } from "./machine.ts"
import type { PlayModule } from "./play.ts"
import { progressOf } from "./progress.ts"
import { pointerProps, useCabinet } from "./useCabinet.ts"

const ICON_PX = 30

const useHud = <T,>({ hud }: Machine, select: (hud: Hud) => T): T => useSelector(hud, select)

function BestIcon({
  machine,
  module,
  t,
}: {
  machine: Machine
  module: PlayModule | null
  t: Copy
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useHud(machine, (hud) => hud.stage)

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d")
    if (!ctx || !module) return undefined
    const draw = () => {
      ctx.setTransform(2, 0, 0, 2, 0, 0)
      ctx.clearRect(0, 0, ICON_PX, ICON_PX)
      module.drawIcon(ctx, stage, ICON_PX / 2, ICON_PX / 2 + 1, 10.5)
    }
    draw()
    return onSpritesLoaded(draw)
  }, [module, stage])

  return (
    <canvas
      ref={canvas}
      className="size-7.5 shrink-0"
      width={ICON_PX * 2}
      height={ICON_PX * 2}
      role="img"
      aria-label={t.bar.stage(stage)}
    />
  )
}

function Meter({ machine, t }: { machine: Machine; t: Copy }) {
  const seconds = useHud(machine, (hud) => hud.seconds)
  const danger = useHud(machine, (hud) => hud.danger) ?? 0
  if (seconds !== null) {
    return (
      <span className="time" data-hurry={seconds <= 10}>
        {t.bar.seconds(seconds)}
      </span>
    )
  }
  return (
    <span
      className="danger"
      role="meter"
      aria-label={t.bar.dangerLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={danger}
      data-hot={danger > 0}
    >
      <span className="danger-fill" style={{ width: `${danger}%` }} />
      <span className="danger-label">{t.bar.danger}</span>
    </span>
  )
}

function Score({ machine, t }: { machine: Machine; t: Copy }) {
  const score = useHud(machine, (hud) => hud.score)
  return (
    <strong className="score">
      <span className="sr-only">{t.bar.score} </span>
      {formatScore(score)}
    </strong>
  )
}

/** How far the run is ahead of the best one at the same time. */
function Ghost({ machine, t }: { machine: Machine; t: Copy }) {
  const delta = useHud(machine, (hud) => hud.ghostDelta)
  if (delta === null) return null
  const ahead = delta >= 0
  return (
    <span
      className="ghost"
      role="img"
      aria-label={t.bar.ghost(formatScore(Math.abs(delta)), ahead)}
      data-ahead={ahead}
    >
      {formatDelta(delta)}
    </span>
  )
}

function Hint({ machine }: { machine: Machine }) {
  return <p className="hint">{useHud(machine, (hud) => hud.hint)}</p>
}

function Retry({ machine, t, onPress }: { machine: Machine; t: Copy; onPress: () => void }) {
  const over = useHud(machine, (hud) => hud.over)
  return (
    <Button className="again" data-over={over} onPress={onPress}>
      <RotateCcw aria-hidden size={15} strokeWidth={3} />
      {t.bar.retry}
    </Button>
  )
}

function SoundToggle({ t, backToGame }: { t: Copy; backToGame: () => void }) {
  const muted = useSelector(mutedStore)
  // The prerendered page cannot know the choice, so it is read after mounting.
  useEffect(loadMuted, [])
  const Icon = muted ? VolumeX : Volume2
  return (
    <Button
      className="sound"
      aria-label={t.bar.sound}
      aria-pressed={!muted}
      // On a slow phone the browser gives the focus to the button after the press.
      preventFocusOnPress
      onPress={({ pointerType }) => {
        setMuted(!muted)
        if (pointerType !== "keyboard" && pointerType !== "virtual") backToGame()
      }}
    >
      <Icon aria-hidden size={18} strokeWidth={2.5} />
    </Button>
  )
}

function ProgressBar({ machine, t }: { machine: Machine; t: Copy }) {
  const progress = progressOf(useHud(machine, (hud) => hud))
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

function Result({
  machine,
  t,
  timed,
  onRetry,
}: {
  machine: Machine
  t: Copy
  timed: boolean
  onRetry: () => void
}) {
  const over = useHud(machine, (hud) => hud.over)
  const score = useHud(machine, (hud) => hud.score)
  const record = useHud(machine, (hud) => hud.record)
  const prevRecord = useHud(machine, (hud) => hud.prevRecord)
  if (!over) return null
  return (
    <div className="result" role="status">
      <p className="text-2xl font-black text-alarm">{timed ? t.result.time : t.result.overflow}</p>
      <p className="text-5xl font-black tabular-nums">{formatScore(score)}</p>
      <p className="font-bold">
        {score > prevRecord && score === record
          ? t.result.best
          : t.result.record(formatScore(record))}
      </p>
      <ProgressBar machine={machine} t={t} />
      <Button className="replay" onPress={onRetry}>
        <RotateCcw aria-hidden size={18} strokeWidth={3} />
        {t.bar.retry}
      </Button>
    </div>
  )
}

export function Cabinet({ game, lang }: { game: GameEntry; lang: Lang }) {
  const t = COPY[lang]
  const { machine, module, canvas } = useCabinet(game, lang)
  // A button would take the next key press if it kept the focus.
  const backToGame = () => canvas.current?.focus({ preventScroll: true })
  const retry = () => {
    machine.restart()
    backToGame()
  }
  const replay = () => {
    machine.retry()
    backToGame()
  }
  return (
    <section id="play" className="cabinet">
      <div className="bar">
        <Link
          href={PAGE_BASE + routePath({ lang, slug: null })}
          aria-label={t.bar.backLabel}
          className="back"
        >
          <ArrowLeft aria-hidden size={16} strokeWidth={3} />
          {t.bar.back}
        </Link>
        <h1 className="title">{game.copy[lang].name}</h1>
        <LangLink route={{ lang, slug: game.slug }} />
        <Retry machine={machine} t={t} onPress={retry} />
      </div>
      <div className="status">
        <Meter machine={machine} t={t} />
        <div className="tally">
          <Score machine={machine} t={t} />
          <Ghost machine={machine} t={t} />
        </div>
        <BestIcon machine={machine} module={module} t={t} />
        <SoundToggle t={t} backToGame={backToGame} />
        <nav aria-label={t.bar.others} className="flex gap-1.5">
          {GAMES.filter(({ slug }) => slug !== game.slug).map(({ slug, copy, color }) => (
            <Link
              key={slug}
              href={PAGE_BASE + routePath({ lang, slug })}
              aria-label={copy[lang].name}
              className="switch"
              style={{ backgroundColor: color }}
            >
              <img src={thumbnailOf(slug)} alt="" className="size-full object-cover" />
            </Link>
          ))}
        </nav>
      </div>
      <div className="hints">
        <Hint machine={machine} />
        <a href="#guide" className="how">
          {t.bar.how}
          <ArrowDown aria-hidden size={13} strokeWidth={3} />
        </a>
      </div>
      <div className="field">
        <canvas
          ref={canvas}
          className="stage"
          tabIndex={-1}
          role="img"
          aria-label={t.bar.canvas}
          {...pointerProps(machine)}
        />
        <Result machine={machine} t={t} timed={game.seconds !== null} onRetry={replay} />
      </div>
    </section>
  )
}
