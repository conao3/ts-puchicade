import { MERGE_FREEZE_S, SKY_Y, jolt, popup, ring, scatter } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { GOLD } from "../shared/marks.ts"
import {
  playBonk,
  playCatch,
  playCork,
  playCrack,
  playFever,
  playMerge,
  playPerfect,
  playSnap,
  playTreasure,
} from "../shared/sound.ts"
import { FISH_COLORS } from "./fish.ts"
import { HOLE_X, ICE_BOTTOM, ICE_TOP } from "./rules.ts"
import type { FishEvent } from "./rules.ts"

export type Words = {
  crack: string
  snap: string
  jackpot: string
  gold: (times: number) => string
  perfect: string
  frenzy: string
  treasure: string
  streak: (count: number) => string
}

const PARTY = ["#ff5c8a", "#ff9838", "#ffdf3d", "#62d95b", "#3fb8ff", "#a266ff"]

export function feedFishing(
  fx: Fx,
  events: readonly FishEvent[],
  hookY: number,
  words: Words,
): void {
  const hole = { x: HOLE_X, y: ICE_BOTTOM }
  const mouth = { x: HOLE_X, y: ICE_TOP }
  const sky = { x: HOLE_X, y: SKY_Y }
  for (const event of events) {
    if (event.kind === "eat") {
      playMerge(event.stage - 1)
      const color = event.gold ? "#ffd83d" : FISH_COLORS[event.stage - 1]!
      fx.freeze = MERGE_FREEZE_S
      jolt(fx, event.stage)
      ring(fx, event, 18, 34 + event.stage * 16, "#ffffff")
      ring(fx, event, 8, 22 + event.stage * 14, color)
      scatter(fx, event, 10 + event.stage * 3, 170 + event.stage * 24, [color, "#ffffff"], {
        pull: -60,
      })
      if (!event.treasure) continue
      playTreasure()
      fx.flash = Math.max(fx.flash, 0.6)
      scatter(fx, event, 60, 420, PARTY)
      popup(fx, words.treasure, { x: event.x, y: event.y - 30 }, 36, GOLD)
    } else if (event.kind === "perfect") {
      playPerfect()
      fx.flash = Math.max(fx.flash, 0.4)
      ring(fx, event, 10, 90, GOLD)
      scatter(fx, event, 20, 260, [GOLD, "#ffffff"], { pull: -200 })
      popup(fx, words.perfect, { x: event.x, y: event.y + 34 }, 26, GOLD)
    } else if (event.kind === "frenzy") {
      playFever()
      fx.flash = Math.max(fx.flash, 0.7)
      jolt(fx, 8)
      ring(fx, hole, 30, 260, GOLD, 0.6)
      popup(fx, words.frenzy, { x: HOLE_X, y: ICE_BOTTOM + 52 }, 34, GOLD)
    } else if (event.kind === "bonk") {
      playBonk(true)
      jolt(fx, 5)
      ring(fx, event, 6, 48, "#ff7a5c", 0.3)
      popup(fx, "BONK!", { x: event.x, y: event.y - 8 }, 26, "#ffb199")
    } else if (event.kind === "nudge") {
      playBonk(false)
      ring(fx, event, 6, 26, "#d8f3ff", 0.25)
    } else if (event.kind === "crack") {
      playCrack()
      fx.freeze = 0.07
      fx.shake = 14
      fx.flash = 0.6
      scatter(fx, hole, 46, 380, ["#ffffff", "#c9ecff", "#8fd3f7"], {
        size: 8,
        shard: true,
        pull: 700,
      })
      ring(fx, hole, 20, 170, "#ffffff", 0.45)
      popup(fx, words.crack, sky, 38, "#ffffff")
    } else if (event.kind === "snap") {
      playSnap()
      fx.shake = 9
      scatter(fx, event, 20, 240, ["#ff5c5c", "#ffffff"])
      popup(fx, words.snap, sky, 34, "#ff9b9b")
    } else if (event.kind === "land") {
      playCatch(event.stage)
      scatter(fx, mouth, 12 + event.stage * 6, 170 + event.stage * 40, ["#d8f3ff", "#ffffff"])
      ring(fx, mouth, 14, 50 + event.stage * 16, event.bonus > 0 ? "#ffd83d" : "#ffffff")
      fx.freeze = MERGE_FREEZE_S
      jolt(fx, event.stage * 1.4)
      if (event.stage === 6) {
        fx.flash = 1
        scatter(fx, mouth, 80, 520, PARTY)
        popup(fx, words.jackpot, sky, 48, "#ffe45c")
      } else if (event.bonus > 0) {
        popup(fx, words.gold(event.bonus + 1), sky, 30, "#ffe45c")
      }
      if (event.streak >= 2) {
        popup(fx, words.streak(event.streak), { x: HOLE_X, y: SKY_Y + 40 }, 26, "#ff9838")
      }
    } else if (event.kind === "splash") {
      playCork("drop")
      scatter(fx, { x: event.x, y: ICE_BOTTOM }, 10, 160, ["#ffffff", "#bfe9ff"])
    } else {
      ring(fx, { x: HOLE_X, y: hookY }, 10, 90, "#ffffff")
    }
  }
}
