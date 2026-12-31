import { MERGE_FREEZE_S, SKY_Y, flare, jolt, popup, ring, scatter } from "../shared/fx.ts"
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
import type { Vec } from "../shared/view.ts"
import { FISH_COLORS } from "./fish.ts"
import { HOLE_X, ICE_BOTTOM, ICE_TOP, TOP_FISH } from "./rules.ts"
import type { FishEvent } from "./rules.ts"

export type Words = {
  crack: string
  bonk: string
  snap: string
  jackpot: string
  gold: (times: number) => string
  perfect: string
  frenzy: string
  treasure: string
  streak: (count: number) => string
}

type EventOf<Kind extends FishEvent["kind"]> = Extract<FishEvent, { kind: Kind }>

const PARTY = ["#ff5c8a", "#ff9838", "#ffdf3d", "#62d95b", "#3fb8ff", "#a266ff"]
const SHOWER = [GOLD, "#fff7c2", "#ffffff"]
const LURE = [GOLD, "#7df5ff", "#ffffff"]
const SPRAY = ["#d8f3ff", "#8fdcff", "#ffffff"]
const ICE = ["#ffffff", "#c9ecff", "#8fd3f7"]
const TORN = ["#ff4f6d", "#ff9bab", "#ffffff"]

const HOLE = { x: HOLE_X, y: ICE_BOTTOM }
const MOUTH = { x: HOLE_X, y: ICE_TOP }
const SKY = { x: HOLE_X, y: SKY_Y }

const flash = (fx: Fx, power: number): void => {
  fx.flash = Math.max(fx.flash, power)
}
const hold = (fx: Fx, seconds: number): void => {
  fx.freeze = Math.max(fx.freeze, seconds)
}

/** Water that jumps out of the hole, and falls back. */
function fountain(fx: Fx, at: Vec, count: number, speed: number): void {
  for (let index = 0; index < count; index += 1) {
    const lean = (Math.random() - 0.5) * 1.5
    const rate = speed * (0.55 + Math.random() * 0.75)
    scatter(fx, at, 1, 0, SPRAY, {
      kind: index % 3 === 0 ? "bubble" : "orb",
      color: SPRAY[index % SPRAY.length]!,
      vx: Math.sin(lean) * rate,
      vy: -Math.cos(lean) * rate,
      pull: 760,
      drag: 1.2,
    })
  }
}

function feedEat(fx: Fx, event: EventOf<"eat">, words: Words): void {
  const { stage } = event
  const color = event.gold ? GOLD : FISH_COLORS[stage - 1]!
  const tints = [color, "#ffffff"]
  playMerge(stage - 1)
  hold(fx, MERGE_FREEZE_S)
  jolt(fx, stage)
  flare(fx, event, 46 + stage * 17, color, stage >= 5 ? 6 : 4, 0.28)
  ring(fx, event, 12, 34 + stage * 16, color)
  ring(fx, event, 8, 24 + stage * 11, "#d8fbff", 0.28)
  scatter(fx, event, 7 + stage * 2, 130 + stage * 22, SPRAY, { kind: "bubble", pull: -230 })
  scatter(fx, event, 4 + stage * 2, 170 + stage * 26, tints, { kind: "star", pull: -40 })
  scatter(fx, event, 5 + stage * 2, 330 + stage * 45, tints, { kind: "streak", pull: 0 })
  if (!event.treasure) return
  playTreasure()
  flash(fx, 0.6)
  flare(fx, event, 210, GOLD, 4, 0.5)
  flare(fx, event, 130, "#ffffff", 8, 0.36)
  ring(fx, event, 16, 170, GOLD, 0.55)
  scatter(fx, event, 44, 560, PARTY, { kind: "confetti", pull: 240 })
  scatter(fx, event, 24, 460, SHOWER, { kind: "star", pull: 90 })
  popup(fx, words.treasure, { x: event.x, y: event.y - 30 }, 36, GOLD)
}

function feedCrack(fx: Fx, words: Words): void {
  playCrack()
  hold(fx, 0.07)
  jolt(fx, 14)
  flash(fx, 0.6)
  flare(fx, HOLE, 230, "#a6e6ff", 10, 0.42)
  flare(fx, HOLE, 120, "#ffffff", 6, 0.3)
  ring(fx, HOLE, 20, 190, "#8fdcff", 0.5)
  ring(fx, HOLE, 12, 120, "#ffffff", 0.36)
  scatter(fx, HOLE, 34, 520, ICE, { kind: "shard", size: 9, pull: 760 })
  scatter(fx, HOLE, 20, 340, ICE, { kind: "shard", pull: 620 })
  scatter(fx, HOLE, 18, 760, ICE, { kind: "streak", pull: 0 })
  popup(fx, words.crack, { x: HOLE_X, y: ICE_TOP + 32 }, 38, "#8fdcff")
}

function feedLand(fx: Fx, event: EventOf<"land">, words: Words): void {
  const { stage, bonus, streak } = event
  playCatch(stage)
  hold(fx, MERGE_FREEZE_S)
  jolt(fx, stage * 1.4)
  fountain(fx, MOUTH, 12 + stage * 5, 230 + stage * 46)
  flare(fx, MOUTH, 60 + stage * 16, bonus > 0 ? GOLD : "#c9f3ff", 4, 0.3)
  ring(fx, MOUTH, 14, 50 + stage * 16, bonus > 0 ? GOLD : "#ffffff")
  if (bonus > 0) scatter(fx, MOUTH, 6 + bonus * 3, 320, SHOWER, { kind: "star", pull: 420 })
  if (stage === TOP_FISH) {
    flash(fx, 1)
    flare(fx, MOUTH, 330, GOLD, 12, 0.7)
    flare(fx, MOUTH, 200, "#ffffff", 8, 0.45)
    for (const [index, color] of PARTY.entries()) {
      ring(fx, MOUTH, 20, 130 + index * 28, color, 0.45 + index * 0.06)
    }
    scatter(fx, MOUTH, 64, 780, PARTY, { kind: "confetti", pull: 360 })
    scatter(fx, MOUTH, 26, 560, SHOWER, { kind: "star", pull: 220 })
    scatter(fx, MOUTH, 26, 940, [...PARTY, "#ffffff"], { kind: "streak", pull: 0 })
    popup(fx, words.jackpot, SKY, 48, "#ffe45c")
  } else if (bonus > 0) {
    popup(fx, words.gold(bonus + 1), SKY, 30, "#ffe45c")
  }
  if (streak >= 2) popup(fx, words.streak(streak), { x: HOLE_X, y: SKY_Y + 40 }, 26, "#ff9838")
}

export function feedFishing(
  fx: Fx,
  events: readonly FishEvent[],
  hookY: number,
  words: Words,
): void {
  for (const event of events) {
    switch (event.kind) {
      case "eat":
        feedEat(fx, event, words)
        break
      case "perfect":
        playPerfect()
        flash(fx, 0.4)
        flare(fx, event, 120, "#8ffff0", 6, 0.36)
        flare(fx, event, 74, GOLD, 4, 0.3)
        ring(fx, event, 10, 96, GOLD)
        ring(fx, event, 6, 62, "#7df5ff", 0.3)
        scatter(fx, event, 16, 300, LURE, { kind: "star", pull: -160, spin: 9 })
        scatter(fx, event, 14, 210, SPRAY, { kind: "bubble", pull: -260 })
        popup(fx, words.perfect, { x: event.x, y: event.y + 34 }, 26, GOLD)
        break
      case "frenzy":
        playFever()
        flash(fx, 0.7)
        jolt(fx, 8)
        flare(fx, HOLE, 290, GOLD, 12, 0.6)
        for (const [index, reach] of [130, 200, 270].entries()) {
          ring(fx, HOLE, 24, reach, index === 1 ? "#fff3b0" : GOLD, 0.42 + index * 0.12)
        }
        scatter(fx, HOLE, 26, 520, SHOWER, { kind: "star", pull: 260 })
        scatter(fx, HOLE, 28, 620, PARTY, { kind: "confetti", pull: 320 })
        popup(fx, words.frenzy, { x: HOLE_X, y: ICE_BOTTOM + 60 }, 34, GOLD)
        break
      case "bonk":
        playBonk(true)
        jolt(fx, 5)
        flare(fx, event, 64, "#ff7a5c", 6, 0.2)
        ring(fx, event, 6, 48, "#ff7a5c", 0.3)
        scatter(fx, event, 8, 380, ["#ffb199", "#ffffff"], { kind: "streak", pull: 0 })
        scatter(fx, event, 7, 190, SPRAY, { kind: "bubble", pull: -200 })
        popup(fx, words.bonk, { x: event.x, y: event.y - 8 }, 24, "#ffb199")
        break
      case "nudge":
        playBonk(false)
        ring(fx, event, 6, 26, "#d8f3ff", 0.25)
        scatter(fx, event, 6, 170, SPRAY, { kind: "bubble", pull: -200 })
        if (event.points === 0) break
        flare(fx, event, 30, "#d8fbff", 4, 0.18)
        popup(fx, `+${event.points}`, event, 17, "#a8f4ff")
        break
      case "crack":
        feedCrack(fx, words)
        break
      case "snap":
        playSnap()
        jolt(fx, 12)
        flare(fx, HOLE, 90, "#ff4f6d", 6, 0.22)
        ring(fx, HOLE, 8, 80, "#ff4f6d", 0.3)
        scatter(fx, HOLE, 24, 620, TORN, { kind: "streak", pull: 0 })
        scatter(fx, event, 12, 220, SPRAY, { kind: "bubble", pull: -220 })
        popup(fx, words.snap, SKY, 34, "#ff9b9b")
        break
      case "land":
        feedLand(fx, event, words)
        break
      case "splash":
        playCork("drop")
        fountain(fx, { x: event.x, y: ICE_BOTTOM - 8 }, 14, 210)
        ring(fx, { x: event.x, y: ICE_BOTTOM }, 6, 40, "#d8f3ff", 0.28)
        break
      case "over":
        ring(fx, { x: HOLE_X, y: hookY }, 10, 90, "#ffffff")
        break
    }
  }
}
