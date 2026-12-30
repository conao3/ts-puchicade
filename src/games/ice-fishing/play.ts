import type { Lang } from "../../site.ts"
import type { Input, OpenOptions, Play } from "../../cabinet/play.ts"
import { createFx, paint, thaw, updateFx } from "../shared/fx.ts"
import { seededRng } from "../shared/random.ts"
import { drawStrip } from "../shared/strip.ts"
import { createTicker } from "../shared/ticker.ts"
import { fitView, floorFor, toField } from "../shared/view.ts"
import { feedFishing } from "./effects.ts"
import { drawFishIcon } from "./fish.ts"
import { TOP_FISH, createFishing, stepFishing } from "./rules.ts"
import type { FishInput, Fishing } from "./rules.ts"
import { drawSeaScene } from "./scene.ts"

const STEP_S = 1 / 120
/** Remember a tap for this long when the hook is not ready, or the tap is shorter than a frame. */
const TAP_MEMORY_S = 0.35
/** Touch moves the hook more than the finger, so that a thumb can reach both sides. */
const TOUCH_GAIN = 1.4

const WORDS = {
  ja: {
    crack: "ガシャーン!",
    snap: "糸切れ!",
    jackpot: "大漁!",
    gold: (times: number) => `黄金 x${times}`,
    perfect: "ナイスキャスト!",
    frenzy: "黄金フィーバー!",
    treasure: "+5秒!",
    streak: (count: number) => `${count} 連続!`,
    ready: "長押しで潜り、離すと巻く",
    dive: "離した所から巻き上げ",
    snapped: "糸切れ! すぐ付け直す",
    landed: "釣れた!",
    chase: "同じ魚を追え! 次も通る",
    dodge: "同じ魚を避けて穴へ!",
    thick: "太すぎ! 氷を割れ",
    steer: "左右に動かし同じ魚へ",
  },
  en: {
    crack: "CRASH!",
    snap: "SNAP!",
    jackpot: "BIG CATCH!",
    gold: (times: number) => `GOLD x${times}`,
    perfect: "PERFECT CAST!",
    frenzy: "GOLDEN FRENZY!",
    treasure: "+5s!",
    streak: (count: number) => `${count} STREAK!`,
    ready: "Hold to dive, release to reel in",
    dive: "Release to start reeling",
    snapped: "Line snapped! New line coming",
    landed: "Got it!",
    chase: "Catch one more match! It will fit",
    dodge: "Dodge matching fish, head for the hole!",
    thick: "Too fat for the hole! Break the ice",
    steer: "Slide sideways into a matching fish",
  },
} satisfies Record<Lang, object>

function hintOf({ hook, hole }: Fishing, words: (typeof WORDS)[Lang]): string {
  if (hook.phase === "ready") return words.ready
  if (hook.phase === "dive") return words.dive
  if (hook.phase === "snap") return words.snapped
  if (hook.phase === "land") return words.landed
  if (hook.frayed && hook.stage + 1 === hole) return words.chase
  if (hook.frayed && hook.stage === hole) return words.dodge
  if (hook.stage > hole) return words.thick
  return words.steer
}

export const keys: ReadonlySet<string> = new Set([
  " ",
  "arrowdown",
  "arrowleft",
  "arrowright",
  "a",
  "d",
  "s",
])

function inputOf({ held, keys: down }: Input): FishInput {
  const any = (...names: string[]) => names.some((name) => down.has(name))
  const right = any("arrowright", "d")
  const left = any("arrowleft", "a")
  return {
    hold: held || any(" ", "arrowdown", "s"),
    steer: right === left ? 0 : right ? 1 : -1,
  }
}

export const drawIcon = drawFishIcon

export function open({ size: firstSize, seed, lang }: OpenOptions): Play {
  let size = firstSize
  const rng = seededRng(seed)
  const game = createFishing(rng, floorFor(size))
  const fx = createFx()
  const tick = createTicker(STEP_S)
  let tapLeft = 0

  const view = () => fitView(size, game.seaFloor)

  return {
    resize: (next) => {
      size = next
    },
    press: () => {
      const { phase } = game.hook
      if (phase === "ready" || phase === "land" || phase === "snap") tapLeft = TAP_MEMORY_S
    },
    move: (at, drag) => {
      if (drag && !drag.mouse) {
        game.hook.targetX += ((at.x - drag.last.x) / view().scale) * TOUCH_GAIN
      } else {
        game.hook.targetX = toField(view(), at).x
      }
    },
    release: () => {},
    cancel: () => {
      tapLeft = 0
    },
    step: (seconds, input) => {
      const { hold, steer } = inputOf(input)
      tick(thaw(fx, seconds), () => {
        const tapped = tapLeft > 0 && game.hook.phase === "ready"
        tapLeft = tapped ? 0 : Math.max(0, tapLeft - STEP_S)
        const events = stepFishing(game, { hold: hold || tapped, steer }, STEP_S, rng)
        feedFishing(fx, events, game.hook.y, WORDS[lang()])
      })
    },
    draw: (ctx, seconds, calm) => {
      updateFx(fx, seconds)
      paint(ctx, size, fx, calm, () => drawSeaScene(ctx, view(), game, fx))
      const active = game.hook.stage
      drawStrip(ctx, size.width, { count: TOP_FISH, best: game.best, active, drawIcon })
    },
    read: (current) => ({
      score: game.score,
      stage: game.best,
      maxStage: TOP_FISH,
      seconds: Math.ceil(game.timeLeft),
      danger: null,
      hint: hintOf(game, WORDS[current]),
      over: game.over,
    }),
  }
}
