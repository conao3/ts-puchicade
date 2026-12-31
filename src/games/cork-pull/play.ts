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
import { STEP_S, TOP_STAGE, dangerOf } from "../stack/world.ts"
import type { WorldEvent } from "../stack/world.ts"
import { createPlug, stepPlug, tapPlug } from "./rules.ts"
import { FLIGHT_S, drawCorkScene } from "./scene.ts"
import type { Flight } from "./scene.ts"

const WORDS = {
  ja: {
    burst: "大爆発!",
    chain: (count: number) => `${count} 連鎖!`,
    fever: "フィーバー!",
    risk: "ギリギリ x1.5!",
    star: "スター x3!",
    direct: "ダイレクト x1.5!",
    charge: "スターチャージ!",
    pull: "小さいスライムをタップで抜く",
    drop: "落とす場所をタップ",
  },
  en: {
    burst: "MAX BURST!",
    chain: (count: number) => `${count} CHAIN!`,
    fever: "FEVER!",
    risk: "CLOSE CALL!",
    star: "STAR x3!",
    direct: "DIRECT x1.5!",
    charge: "STAR CHARGE!",
    pull: "Tap a small slime to pull it",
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
  /** Where the drop would go: under the press, or under a mouse that only hovers. */
  let aimX: number | null = null
  /** Only a press that began with a full pocket drops on its release. */
  let armed = false
  let flight: Flight | null = null
  let pulls = 0

  const view = () => fitView(size, world.vessel.floorY)
  const field = (at: Vec) => toField(view(), at)
  const feed = (events: WorldEvent[]) => {
    feedWorld(fx, events, WORDS[lang()])
    for (const event of events) {
      if (event.kind === "drop") flight = null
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
      armed = plug.pocket !== null
      if (armed) aimX = point.x
      else feed(tapPlug(plug, point))
    },
    move: (at, drag) => {
      if (armed || !drag || drag.mouse) aimX = field(at).x
    },
    release: (_at, drag) => {
      if (armed && aimX !== null) feed(tapPlug(plug, { x: aimX, y: 0 }))
      armed = false
      if (!drag.mouse) aimX = null
    },
    cancel: () => {
      armed = false
      aimX = null
    },
    step: (seconds) => tick(thaw(fx, seconds), () => feed(stepPlug(plug, rng))),
    draw: (ctx, seconds, calm) => {
      updateFx(fx, seconds)
      if (flight) flight.life -= seconds
      if (flight && flight.life <= 0) flight = null
      const invite = pulls === 0
      const scene = { view: view(), plug, dropX: aimX, armed, flight, invite }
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
