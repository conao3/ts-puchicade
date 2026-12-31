import { MERGE_FREEZE_S, SKY_Y, jolt, popup, ring, scatter, streak } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD } from "../shared/marks.ts"
import {
  playBonk,
  playBurst,
  playCork,
  playFever,
  playMerge,
  playPerfect,
  playSlash,
  playTreasure,
} from "../shared/sound.ts"
import { WIDTH } from "../shared/view.ts"
import { STAGE_COLORS, colorOf } from "./creature.ts"
import type { WorldEvent } from "./world.ts"

export type StackWords = {
  burst: string
  fever: string
  risk: string
  star: string
  direct: string
}

const HOT = ["#ff3d5e", "#ff9838", "#fff27a"]
const SHOWER = [GOLD, "#fff7c2", "#ffffff"]

type Merge = Extract<WorldEvent, { kind: "merge" }>

/** Show the best bonus of a merge by name, and every bonus by its sparks. */
function feedBonus(fx: Fx, event: Merge, words: StackWords): void {
  const { x, y, r } = event
  if (event.risk) scatter(fx, event, 18, 300, HOT)
  if (event.star) {
    playTreasure()
    fx.flash = Math.max(fx.flash, 0.38)
    ring(fx, event, r, r * 2.4, GOLD)
    scatter(fx, { x, y: y - r }, 44, 340, SHOWER, { pull: 620 })
  } else if (event.direct) {
    playPerfect()
    fx.flash = Math.max(fx.flash, 0.35)
    ring(fx, event, r, r * 2.4, GOLD)
  }
  const [word, color] = event.star
    ? [words.star, GOLD]
    : event.direct
      ? [words.direct, "#9dffce"]
      : [words.risk, "#ff9838"]
  // The number of the chain is right above.
  const below = Math.max(SKY_Y, y - r * 0.6) + 32
  if (event.star || event.direct || event.risk) popup(fx, word, { x, y: below }, 24, color)
}

export function feedWorld(fx: Fx, events: readonly WorldEvent[], words: StackWords): void {
  for (const event of events) {
    if (event.kind === "over") {
      fx.shake = 10
      continue
    }
    const { x, y, r } = event
    switch (event.kind) {
      case "merge": {
        const color = colorOf(event.stage)
        ring(fx, event, r * 0.7, r * (event.silent ? 1.15 : 1.75), event.silent ? "#8b83b8" : color)
        if (event.silent) break
        playMerge(event.chain)
        fx.freeze = Math.max(fx.freeze, MERGE_FREEZE_S)
        jolt(fx, Math.min(8, event.stage * 0.7 + event.chain * 0.6))
        scatter(fx, event, 8 + event.stage * 2, 150 + event.stage * 26, [color, "#ffffff"])
        feedBonus(fx, event, words)
        if (event.chain < 2) break
        const size = 24 + Math.min(14, event.chain * 2)
        popup(fx, `${event.chain} CHAIN!`, { x, y: y - r * 0.6 }, size, "#fff27a")
        break
      }
      case "burst":
        playBurst()
        fx.freeze = 0.06
        fx.shake = 16
        fx.flash = 1
        for (const [index, color] of STAGE_COLORS.entries()) {
          ring(fx, event, r * 0.5, 150 + index * 26, color, 0.45 + index * 0.06)
        }
        scatter(fx, event, 90, 560, STAGE_COLORS, { pull: 260 })
        popup(fx, words.burst, event, 38, "#fff27a")
        break
      case "fever":
        playFever()
        fx.flash = Math.max(fx.flash, 0.7)
        jolt(fx, 9)
        ring(fx, event, r, 260, GOLD, 0.6)
        scatter(fx, event, 60, 460, SHOWER)
        // Keep clear of the words of the merge that started it.
        popup(fx, words.fever, { x: WIDTH / 2, y: y < 240 ? 320 : SKY_Y + 50 }, 40, GOLD)
        break
      case "perfect":
        // The game that has good timing names it.
        playPerfect()
        fx.flash = Math.max(fx.flash, 0.45)
        ring(fx, event, r * 0.6, r * 2.6, GOLD)
        scatter(fx, event, 22, 320, SHOWER)
        break
      case "slash":
        playSlash()
        streak(fx, event, event.dir, r + 46)
        jolt(fx, 3)
        scatter(fx, event, 12, 260, [colorOf(event.stage), "#ffffff"])
        break
      case "pull":
        playCork("pull")
        ring(fx, event, r * 2.6, r * 0.6, "#ffffff", 0.22)
        scatter(fx, event, 8, 130, ["#ffffff"])
        break
      case "heavy":
        playBonk(true)
        jolt(fx, 3)
        ring(fx, { x, y: y + r * 0.7 }, r * 0.5, r * 1.2, "#b9aee0", 0.25)
        break
      case "tiny":
        playBonk(false)
        ring(fx, event, r, r * 1.6, "#ffffff", 0.22)
        break
      case "dry":
        playBonk(false)
        jolt(fx, 2.5)
        ring(fx, event, r * 0.7, r * 1.25, "#ff7a7a", 0.22)
        break
      default:
        if (event.kind === "drop") playCork("drop")
        scatter(fx, event, 4, 70, [colorOf(event.stage)])
    }
  }
}
