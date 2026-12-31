import { useEffect, useRef, useState } from "react"
import type { PointerEvent, RefObject } from "react"
import { recordPlay } from "../api/client.ts"
import type { GameEntry } from "../games/registry.ts"
import { loadPlay } from "../games/modules.ts"
import { unlockSound } from "../games/shared/sound.ts"
import type { Lang } from "../site.ts"
import { createMachine } from "./machine.ts"
import type { Machine } from "./machine.ts"
import type { PlayModule } from "./play.ts"

const MAX_PIXEL_RATIO = 2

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

  const draw = (seconds: number) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    machine.frame(ctx, seconds, calm.matches)
  }
  const resize = () => {
    ratio = Math.min(MAX_PIXEL_RATIO, devicePixelRatio)
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    machine.resize({ width: canvas.clientWidth, height: canvas.clientHeight })
    // Resizing clears the canvas, and a waiting game would stay blank.
    draw(0)
  }
  const loop = (now: number) => {
    if (paused) {
      handle = 0
      return
    }
    handle = requestAnimationFrame(loop)
    const elapsed = (now - last) / 1000
    last = now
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

export function useCabinet(
  game: GameEntry,
  lang: Lang,
  paused = false,
): { machine: Machine; module: PlayModule | null; canvas: RefObject<HTMLCanvasElement | null> } {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pausedRef = useRef(paused)
  const setPausedRef = useRef<(paused: boolean) => void>(() => {})
  const [module, setModule] = useState<PlayModule | null>(null)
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
      () => void recordPlay(game.slug),
    ),
  )

  useEffect(() => machine.setLang(lang), [machine, lang])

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
    return () => {
      live = false
      stop()
      setPausedRef.current = () => {}
      machine.detach()
    }
  }, [game.slug, machine])

  return { machine, module, canvas }
}
