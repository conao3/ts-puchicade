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
/** The game waits while less than this part of the canvas is on the screen. */
const VISIBLE_RATIO = 0.5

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

function listenToKeys(machine: Machine, isVisible: () => boolean): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !isVisible()) return
    unlockSound()
    // A name in the result may contain any key of the game.
    if (isControl(event.target)) return
    const key = event.key.toLowerCase()
    if (key === "r") {
      if (!event.repeat) machine.restart()
      return
    }
    if (machine.key(key, true, event.repeat)) event.preventDefault()
  }
  const onKeyUp = (event: KeyboardEvent) => machine.key(event.key.toLowerCase(), false)
  window.addEventListener("keydown", onKeyDown)
  window.addEventListener("keyup", onKeyUp)
  return () => {
    window.removeEventListener("keydown", onKeyDown)
    window.removeEventListener("keyup", onKeyUp)
  }
}

function runOn(canvas: HTMLCanvasElement, machine: Machine): () => void {
  const ctx = canvas.getContext("2d")!
  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  let ratio = 1
  let handle = 0
  let last = performance.now()
  let visible = true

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
    handle = requestAnimationFrame(loop)
    const elapsed = (now - last) / 1000
    last = now
    if (visible && !document.hidden) draw(elapsed)
  }
  const pause = () => {
    machine.cancel()
    machine.commit()
  }
  const onVisibility = () => {
    last = performance.now()
    pause()
  }

  const sizes = new ResizeObserver(resize)
  sizes.observe(canvas)
  const views = new IntersectionObserver(
    (entries) => {
      const next = (entries.at(-1)?.intersectionRatio ?? 1) >= VISIBLE_RATIO
      if (visible && !next) pause()
      visible = next
    },
    { threshold: [VISIBLE_RATIO] },
  )
  views.observe(canvas)
  resize()
  const stopKeys = listenToKeys(machine, () => visible)
  window.addEventListener("blur", machine.cancel)
  window.addEventListener("pagehide", machine.commit)
  document.addEventListener("visibilitychange", onVisibility)
  handle = requestAnimationFrame(loop)
  return () => {
    cancelAnimationFrame(handle)
    sizes.disconnect()
    views.disconnect()
    stopKeys()
    window.removeEventListener("blur", machine.cancel)
    window.removeEventListener("pagehide", machine.commit)
    document.removeEventListener("visibilitychange", onVisibility)
  }
}

export function useCabinet(
  game: GameEntry,
  lang: Lang,
): { machine: Machine; module: PlayModule | null; canvas: RefObject<HTMLCanvasElement | null> } {
  const canvas = useRef<HTMLCanvasElement>(null)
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
    let live = true
    let stop = () => {}
    void loadPlay(game.slug).then((loaded) => {
      if (!live || !canvas.current) return
      setModule(loaded)
      stop = runOn(canvas.current, machine)
      machine.attach(loaded)
    })
    return () => {
      live = false
      stop()
      machine.detach()
    }
  }, [game.slug, machine])

  return { machine, module, canvas }
}
