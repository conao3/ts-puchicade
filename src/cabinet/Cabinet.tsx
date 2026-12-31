import { useSelector } from "@tanstack/react-store"
import { ArrowLeft, BookOpen, RotateCcw, Trophy, Volume2, VolumeX } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button, Link } from "react-aria-components"
import { showTransitionAd } from "../ads/adBreak.ts"
import { COPY, formatScore } from "../copy.ts"
import type { Copy } from "../copy.ts"
import type { GameEntry } from "../games/registry.ts"
import { holdSound, loadMuted, mutedStore, setMuted } from "../games/shared/sound.ts"
import { onSpritesLoaded } from "../games/shared/sprites.ts"
import { LangLink } from "../LangLink.tsx"
import { routePath } from "../routes.ts"
import type { Lang } from "../site.ts"
import type { Hud, Machine } from "./machine.ts"
import type { PlayModule } from "./play.ts"
import { ResultCard } from "./ResultCard.tsx"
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

function Hint({ machine }: { machine: Machine }) {
  return <p className="hint">{useHud(machine, (hud) => hud.hint)}</p>
}

function Retry({ leaving, t, onPress }: { leaving: boolean; t: Copy; onPress: () => void }) {
  return (
    <Button className="again" isDisabled={leaving} onPress={onPress}>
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

function Result({
  machine,
  game,
  lang,
  leaving,
  onLeave,
  onRestart,
  onOpenRanking,
}: {
  machine: Machine
  game: GameEntry
  lang: Lang
  leaving: boolean
  onLeave: (name: "retry" | "next-game", go: () => void) => Promise<void>
  onRestart: () => void
  onOpenRanking?: () => void
}) {
  const hud = useHud(machine, (state) => (state.over ? state : null))
  if (!hud) return null
  return (
    <ResultCard
      game={game}
      lang={lang}
      hud={hud}
      leaving={leaving}
      onLeave={onLeave}
      onRestart={onRestart}
      onOpenRanking={onOpenRanking}
    />
  )
}

export function Cabinet({
  game,
  lang,
  paused = false,
  onOpenInfo,
}: {
  game: GameEntry
  lang: Lang
  paused?: boolean
  onOpenInfo?: (target: "ranking" | "how-to") => void
}) {
  const t = COPY[lang]
  const { machine, telemetry, module, canvas } = useCabinet(game, lang, paused)
  const [leaving, setLeaving] = useState(false)
  const leavingRef = useRef(false)
  const wasPaused = useRef(false)
  useEffect(() => {
    if (wasPaused.current && !paused && !machine.hud.state.over) {
      canvas.current?.focus({ preventScroll: true })
    }
    wasPaused.current = paused
  }, [paused, machine, canvas])
  // A button would take the next key press if it kept the focus.
  const backToGame = () => canvas.current?.focus({ preventScroll: true })
  const restart = () => {
    machine.restart()
    backToGame()
  }
  /** Post-game transitions share one ad flow and lock out duplicate taps. */
  const leaveResult = async (name: "retry" | "next-game", go: () => void) => {
    if (leavingRef.current || !machine.hud.state.over) return
    leavingRef.current = true
    setLeaving(true)
    try {
      const ad = await showTransitionAd({
        name,
        onBeforeAd: () => holdSound(true),
        onAfterAd: () => holdSound(false),
      })
      if (!canvas.current?.isConnected || !machine.hud.state.over) return
      telemetry.onTransition(name, ad)
      go()
    } finally {
      leavingRef.current = false
      setLeaving(false)
    }
  }
  const retryFromBar = () => {
    if (machine.hud.state.over) {
      void leaveResult("retry", restart)
      return
    }
    restart()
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
        <Retry leaving={leaving} t={t} onPress={retryFromBar} />
      </div>
      <div className="status">
        <Meter machine={machine} t={t} />
        <Score machine={machine} t={t} />
        <BestIcon machine={machine} module={module} t={t} />
        <Button
          className="rank-open"
          aria-label={t.ranking.heading}
          preventFocusOnPress
          onPress={() => onOpenInfo?.("ranking")}
        >
          <Trophy aria-hidden size={18} strokeWidth={2.5} />
        </Button>
        <SoundToggle t={t} backToGame={backToGame} />
      </div>
      <div className="hints">
        <Hint machine={machine} />
        <a
          href="#how-to"
          className="how"
          onClick={(event) => {
            if (!onOpenInfo) return
            event.preventDefault()
            onOpenInfo("how-to")
          }}
        >
          {t.bar.how}
          <BookOpen aria-hidden size={13} strokeWidth={3} />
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
        <Result
          machine={machine}
          game={game}
          lang={lang}
          leaving={leaving}
          onLeave={leaveResult}
          onRestart={restart}
          onOpenRanking={onOpenInfo ? () => onOpenInfo("ranking") : undefined}
        />
      </div>
    </section>
  )
}
