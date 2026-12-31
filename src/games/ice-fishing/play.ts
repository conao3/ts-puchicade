import type { Lang } from "../../site.ts"
import type { Input, OpenOptions, Play } from "../../cabinet/play.ts"
import { createFx, paint, thaw, updateFx } from "../shared/fx.ts"
import { seededRng } from "../shared/random.ts"
import { drawStrip } from "../shared/strip.ts"
import { createTicker } from "../shared/ticker.ts"
import { fitView, floorFor, toField } from "../shared/view.ts"
import { feedFishing } from "./effects.ts"
import { drawFishIcon } from "./fish.ts"
import { TOP_FISH, createFishing, fitOf, stepFishing } from "./rules.ts"
import type { FishInput, Fishing } from "./rules.ts"
import { drawSeaScene } from "./scene.ts"

const STEP_S = 1 / 120
/** Remember a tap for this long when the hook is not ready, or the tap is shorter than a frame. */
const TAP_MEMORY_S = 0.35
/** Touch moves the hook more than the finger, so that a thumb can reach both sides. */
const TOUCH_GAIN = 1.4

const WORDS = {
  ja: {
    crack: "氷ブレイク!",
    bonk: "弾かれた!",
    snap: "糸切れ!",
    jackpot: "大漁!",
    gold: (times: number) => `黄金 x${times}`,
    perfect: "ナイスキャスト!",
    frenzy: "黄金フィーバー!",
    treasure: "+5秒!",
    streak: (count: number) => `${count} 連続!`,
    ready: "長押しで潜り、離すと巻く",
    dive: "光る帯で離すとナイスキャスト",
    snapped: "糸切れ! 穴が広がり黄金魚が出た",
    landed: "釣れた!",
    fits: "同じ魚に当てて育てる",
    smash: "そのまま氷を割って釣り上げよう!",
    greedy: "大きすぎ! 糸が切れるので注意",
  },
  en: {
    crack: "ICE BREAK!",
    bonk: "BUMP!",
    snap: "SNAP!",
    jackpot: "BIG CATCH!",
    gold: (times: number) => `GOLD x${times}`,
    perfect: "PERFECT CAST!",
    frenzy: "GOLDEN FRENZY!",
    treasure: "+5s!",
    streak: (count: number) => `${count} STREAK!`,
    ready: "Hold to dive, release to reel in",
    dive: "Release in the glow for a bonus",
    snapped: "Line snapped! Golden fish loose",
    landed: "Got it!",
    fits: "Steer into matching fish to grow",
    smash: "Ready to smash the ice hole!",
    greedy: "Too big! Line will snap on the ice",
  },
} satisfies Record<Lang, object>

function hintOf({ hook, hole }: Fishing, words: (typeof WORDS)[Lang]): string {
  if (hook.phase === "ready") return words.ready
  if (hook.phase === "dive") return words.dive
  if (hook.phase === "snap") return words.snapped
  if (hook.phase === "land") return words.landed
  const fit = fitOf(hook.stage, hole)
  if (fit === "smash") return words.smash
  return fit === "snap" ? words.greedy : words.fits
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
