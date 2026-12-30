import type { Lang } from "../../site.ts"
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
import type { WorldEvent } from "../stack/world.ts"
import { createPlug, tapPlug } from "./rules.ts"
import { FLIGHT_S, drawCorkScene } from "./scene.ts"
import type { Flight } from "./scene.ts"

const WORDS = {
  ja: {
    burst: "臨界ドカン!",
    fever: "フィーバー!",
    risk: "ハイリスク!",
    star: "スター x3!",
    direct: "ダイレクト!",
    pull: "白い輪のスライムをタップで抜く",
    drop: "落とす場所をタップ",
  },
  en: {
    burst: "KABOOM!",
    fever: "FEVER!",
    risk: "HIGH RISK!",
    star: "STAR x3!",
    direct: "DIRECT!",
    pull: "Tap a white-ringed slime to pull it",
    drop: "Tap a spot to drop it",
  },
} satisfies Record<Lang, object>

export const drawIcon = drawStageIcon

export function open({ size: firstSize, seed, lang }: OpenOptions): Play {
  let size = firstSize
  const rng = seededRng(seed)
  const plug = createPlug(rng, floorFor(size))
  const { world } = plug
  const fx = createFx()
  const tick = createTicker(STEP_S)
  let dropX: number | null = null
  let flight: Flight | null = null
  let pulls = 0

  const view = () => fitView(size, world.vessel.floorY)
  const field = (at: Vec) => toField(view(), at)
  const feed = (events: WorldEvent[]) => {
    feedWorld(fx, events, WORDS[lang()])
    for (const event of events) {
      if (event.kind !== "pull") continue
      const { stage, x, y, r } = event
      flight = { stage, x, y, r, life: FLIGHT_S }
      pulls += 1
    }
  }

  return {
    resize: (next) => {
      size = next
    },
    // The tap that pulls a creature must not drop it as well.
    press: (at) => {
      const point = field(at)
      if (plug.pocket === null) feed(tapPlug(plug, point))
      else dropX = point.x
    },
    move: (at, drag) => {
      if (drag && dropX !== null) dropX = field(at).x
    },
    release: () => {
      if (dropX !== null) feed(tapPlug(plug, { x: dropX, y: 0 }))
      dropX = null
    },
    cancel: () => {
      dropX = null
    },
    step: (seconds) => tick(thaw(fx, seconds), () => feed(stepWorld(world, rng))),
    draw: (ctx, seconds, calm) => {
      updateFx(fx, seconds)
      if (flight) flight.life -= seconds
      if (flight && flight.life <= 0) flight = null
      const scene = { view: view(), plug, dropX, flight, invite: pulls === 0 }
      paint(ctx, size, fx, calm, () => drawCorkScene(ctx, scene, fx, seconds))
      drawStrip(ctx, size.width, { count: TOP_STAGE, best: world.best, drawIcon })
    },
    read: (current) => ({
      score: world.score,
      stage: world.best,
      maxStage: TOP_STAGE,
      seconds: null,
      danger: dangerOf(world),
      hint: plug.pocket === null ? WORDS[current].pull : WORDS[current].drop,
      over: world.over,
    }),
  }
}
