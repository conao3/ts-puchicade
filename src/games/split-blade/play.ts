import type { Lang } from "../../site.ts"
import { distance } from "../../cabinet/play.ts"
import type { OpenOptions, Play } from "../../cabinet/play.ts"
import { createFx, paint, thaw, updateFx } from "../shared/fx.ts"
import { seededRng } from "../shared/random.ts"
import { drawStrip } from "../shared/strip.ts"
import { createTicker } from "../shared/ticker.ts"
import { fitView, floorFor, toField } from "../shared/view.ts"
import type { Vec } from "../shared/view.ts"
import { drawStageIcon } from "../stack/creature.ts"
import { feedWorld } from "../stack/effects.ts"
import { STEP_S, TOP_STAGE, dangerOf, stepWorld } from "../stack/world.ts"
import type { World } from "../stack/world.ts"
import { createBlade, lockOn, nudgeTiny, slash } from "./rules.ts"
import { drawBladeScene } from "./scene.ts"
import type { Aim } from "./scene.ts"

/** A shorter drag does not cut. */
const MIN_DRAG_PX = 12
/** A drag this long and quick cuts before the finger is lifted. */
const FLICK_PX = 64
const FLICK_MS = 200

const WORDS = {
  ja: {
    burst: "臨界ドカン!",
    empty: "合体で刃が即回復!",
    aim: "引いて離すと真っ二つ",
    idle: "スライムをなぞってスパッと斬る",
  },
  en: {
    burst: "KABOOM!",
    empty: "Merge to reload a blade now!",
    aim: "Drag, then release to slice",
    idle: "Swipe across a slime to slice it",
  },
} satisfies Record<Lang, object>

/** When the target merged away, aim again from where the press began. */
function refreshAim(world: World, aim: Aim): void {
  if (aim.id === null || world.bodies.some(({ id }) => id === aim.id)) return
  const touch = lockOn(world, aim.from)
  aim.id = touch?.kind === "lock" ? touch.id : null
}

export const drawIcon = drawStageIcon

export function open({ size: firstSize, seed, lang }: OpenOptions): Play {
  let size = firstSize
  const rng = seededRng(seed)
  const world = createBlade(rng, floorFor(size))
  const fx = createFx()
  const tick = createTicker(STEP_S)
  let aim: Aim | null = null
  let cuts = 0

  const view = () => fitView(size, world.vessel.floorY)
  const field = (at: Vec) => toField(view(), at)
  const feed = (events: Parameters<typeof feedWorld>[1]) =>
    feedWorld(fx, events, WORDS[lang()].burst)

  const finish = (enough: boolean) => {
    const done = aim
    aim = null
    if (!done || done.id === null || !enough) return
    cuts += 1
    feed(slash(world, done.id, { x: done.to.x - done.from.x, y: done.to.y - done.from.y }))
  }

  return {
    resize: (next) => {
      size = next
    },
    press: (at) => {
      const point = field(at)
      const touch = lockOn(world, point)
      if (touch?.kind === "tiny") feed(nudgeTiny(world, touch.id))
      else if (touch) aim = { id: touch.id, from: point, to: point }
    },
    move: (at, drag) => {
      if (!aim || !drag) return
      aim.to = field(at)
      const quick = performance.now() - drag.startedAt < FLICK_MS
      if (quick && distance(at, drag.from) >= FLICK_PX) finish(true)
    },
    release: (at, drag) => {
      const enough = distance(at, drag.from) >= MIN_DRAG_PX
      if (aim && enough) aim.to = field(at)
      finish(enough)
    },
    cancel: () => {
      aim = null
    },
    step: (seconds) => {
      tick(thaw(fx, seconds), () => feed(stepWorld(world, rng)))
      if (aim) refreshAim(world, aim)
    },
    draw: (ctx, seconds, calm) => {
      updateFx(fx, seconds)
      const scene = { view: view(), world, aim, invite: cuts === 0, minDragPx: MIN_DRAG_PX }
      paint(ctx, size, fx, calm, () => drawBladeScene(ctx, scene, fx, seconds))
      drawStrip(ctx, size.width, { count: TOP_STAGE, best: world.best, drawIcon })
    },
    read: (current) => {
      const words = WORDS[current]
      return {
        score: world.score,
        stage: world.best,
        seconds: null,
        danger: dangerOf(world),
        hint: world.blades <= 0 ? words.empty : aim ? words.aim : words.idle,
        over: world.over,
      }
    },
  }
}
