import { useEffect, useRef, useState } from "react"
import type { PointerEvent, RefObject } from "react"
import { reportPlays } from "../api/client.ts"
import type { GameEntry } from "../games/registry.ts"
import { loadPlay } from "../games/modules.ts"
import { unlockSound } from "../games/shared/sound.ts"
import { canvasRatio, capCanvasRatio } from "../games/shared/sprites.ts"
import { DESKTOP_QUERY } from "../site.ts"
import type { Lang } from "../site.ts"
import { LOW_PIXEL_RATIO, createFrameWatch } from "./frameWatch.ts"
import { createMachine } from "./machine.ts"
import type { Machine } from "./machine.ts"
import type { PlayModule } from "./play.ts"
import { createRunTelemetry } from "./telemetry.ts"
import type { RunTelemetry } from "./telemetry.ts"

function pointOf(event: PointerEvent<HTMLElement>) {
  const { left, top } = event.currentTarget.getBoundingClientRect()
  return { x: event.clientX - left, y: event.clientY - top }
}

export function pointerProps(machine: Machine) {
  return {
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return
      event.currentTarget.focus({ preventScroll: true })
      event.currentTarget.setPointerCapture(event.pointerId)
      unlockSound()
      machine.pointerDown(event.pointerId, pointOf(event), event.pointerType === "mouse")
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.isPrimary) machine.pointerMove(event.pointerId, pointOf(event))
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      unlockSound()
      machine.pointerUp(event.pointerId, pointOf(event))
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => machine.pointerLost(event.pointerId),
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) =>
      machine.pointerLost(event.pointerId),
  }
}

const isControl = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest("a, button, input, textarea, select") !== null)

function listenToKeys(machine: Machine, isPaused: () => boolean): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isPaused() || event.ctrlKey || event.metaKey || event.altKey || isControl(event.target)) {
      return
    }
    if (machine.key(event.key.toLowerCase(), true)) {
      unlockSound()
      event.preventDefault()
    }
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (isPaused() || isControl(event.target)) return
    machine.key(event.key.toLowerCase(), false)
  }
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)
  return () => {
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
  }
}

function runOn(
  canvas: HTMLCanvasElement,
  machine: Machine,
  initialPaused: boolean,
): { stop: () => void; setPaused: (paused: boolean) => void } {
  const ctx = canvas.getContext("2d")!
  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  let ratio = 1
  let handle = 0
  let last = performance.now()
  let paused = initialPaused
  const watch = createFrameWatch()
  let run = machine.runs()

  const draw = (seconds: number) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    machine.frame(ctx, seconds, calm.matches)
  }
  const resize = () => {
    ratio = canvasRatio()
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    machine.resize({ width: canvas.clientWidth, height: canvas.clientHeight })
    // Resizing clears the canvas, and a waiting game would stay blank.
    draw(0)
  }
  /** Only between two runs, so that the picture never changes while somebody plays. */
  const startRun = () => {
    run = machine.runs()
    const lower = watch.isSlow() && canvasRatio() > LOW_PIXEL_RATIO
    watch.restart()
    if (!lower) return
    capCanvasRatio(LOW_PIXEL_RATIO)
    resize()
  }
  const loop = (now: number) => {
    if (paused) {
      handle = 0
      return
    }
    handle = requestAnimationFrame(loop)
    const elapsed = (now - last) / 1000
    last = now
    if (machine.runs() !== run) startRun()
    else if (machine.isActive()) watch.add(elapsed)
    draw(elapsed)
  }
  const setPaused = (next: boolean) => {
    if (next === paused) return
    paused = next
    if (paused) {
      cancelAnimationFrame(handle)
      handle = 0
      machine.cancel()
      return
    }
    last = performance.now()
    draw(0)
    handle = requestAnimationFrame(loop)
  }

  const sizes = new ResizeObserver(resize)
  sizes.observe(canvas)
  resize()
  const stopKeys = listenToKeys(machine, () => paused)
  window.addEventListener("blur", machine.cancel)
  document.addEventListener("visibilitychange", machine.cancel)
  if (!paused) handle = requestAnimationFrame(loop)
  return {
    stop: () => {
      cancelAnimationFrame(handle)
      sizes.disconnect()
      stopKeys()
      window.removeEventListener("blur", machine.cancel)
      document.removeEventListener("visibilitychange", machine.cancel)
    },
    setPaused,
  }
}

/** The last moments in which a page that goes away can still send something. */
function reportOnHide(machine: Machine, telemetry: RunTelemetry): () => void {
  const onPageHide = () => telemetry.onHide(machine.activeMs())
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") onPageHide()
  }
  document.addEventListener("visibilitychange", onVisibilityChange)
  window.addEventListener("pagehide", onPageHide)
  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange)
    window.removeEventListener("pagehide", onPageHide)
  }
}

export function useCabinet(
  game: GameEntry,
  lang: Lang,
  paused = false,
): {
  machine: Machine
  telemetry: RunTelemetry
  module: PlayModule | null
  canvas: RefObject<HTMLCanvasElement | null>
} {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pausedRef = useRef(paused)
  const setPausedRef = useRef<(paused: boolean) => void>(() => {})
  const [module, setModule] = useState<PlayModule | null>(null)
  const langRef = useRef(lang)
  const [telemetry] = useState(() =>
    createRunTelemetry({
      slug: game.slug,
      lang: () => langRef.current,
      device: () => (window.matchMedia(DESKTOP_QUERY).matches ? "desktop" : "mobile"),
      send: (batch) => void reportPlays(batch),
    }),
  )
  const [machine] = useState(() =>
    createMachine(
      game.slug,
      {
        score: 0,
        stage: 1,
        maxStage: 1,
        seconds: game.seconds,
        danger: game.seconds === null ? 0 : null,
        hint: "",
        over: false,
      },
      lang,
      telemetry,
    ),
  )

  useEffect(() => {
    langRef.current = lang
    machine.setLang(lang)
  }, [machine, lang])

  useEffect(() => {
    pausedRef.current = paused
    setPausedRef.current(paused)
  }, [paused])

  useEffect(() => {
    let live = true
    let stop = () => {}
    void loadPlay(game.slug).then((loaded) => {
      if (!live || !canvas.current) return
      setModule(loaded)
      const controls = runOn(canvas.current, machine, pausedRef.current)
      setPausedRef.current = controls.setPaused
      stop = controls.stop
      machine.attach(loaded)
    })
    const stopReports = reportOnHide(machine, telemetry)
    return () => {
      live = false
      stop()
      stopReports()
      setPausedRef.current = () => {}
      machine.detach()
      telemetry.flush()
    }
  }, [game.slug, machine, telemetry])

  return { machine, telemetry, module, canvas }
}
