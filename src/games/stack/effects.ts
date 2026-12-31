import { MERGE_FREEZE_S, SKY_Y, flare, jolt, popup, ring, scatter, streak } from "../shared/fx.ts"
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
import type { Vec } from "../shared/view.ts"
import { STAGE_COLORS, colorOf } from "./creature.ts"
import type { WorldEvent } from "./world.ts"

export type StackWords = {
  burst: string
  chain: (count: number) => string
  fever: string
  risk: string
  star: string
  direct: string
  /** Only for a game with a pocket. */
  charge?: string
}

const HOT = ["#ff3d5e", "#ff9838", "#fff27a"]
const SHOWER = [GOLD, "#fff7c2", "#ffffff"]
const MINT = ["#9dffce", GOLD, "#ffffff"]

const PARTY = [...STAGE_COLORS.slice(0, 6), GOLD]
const DUST = ["#d9d0f5", "#b9aee0"]

type Merge = Extract<WorldEvent, { kind: "merge" }>

/** Show the best bonus of a merge by name, and every bonus by its sparks. */
function feedBonus(fx: Fx, event: Merge, words: StackWords): void {
  const { x, y, r } = event
  if (event.risk) {
    flare(fx, event, r * 2.2, HOT[1]!, 6)
    scatter(fx, event, 12, 420, HOT, { kind: "streak" })
    scatter(fx, event, 8, 240, HOT, { kind: "star" })
  }
  if (event.star) {
    playTreasure()
    fx.flash = Math.max(fx.flash, 0.38)
    flare(fx, event, r * 3.4, GOLD, 8, 0.36)
    ring(fx, event, r, r * 2.8, GOLD)
    scatter(fx, { x, y: y - r }, 30, 420, SHOWER, { kind: "star", pull: 620 })
    scatter(fx, event, 16, 520, SHOWER, { kind: "streak" })
  } else if (event.direct) {
    playPerfect()
    fx.flash = Math.max(fx.flash, 0.35)
    flare(fx, event, r * 2.8, MINT[0]!, 4, 0.32)
    ring(fx, event, r, r * 2.4, GOLD)
    scatter(fx, event, 16, 340, MINT, { kind: "star" })
  }
  const [word, color] = event.star
    ? [words.star, GOLD]
    : event.direct
      ? [words.direct, MINT[0]!]
      : [words.risk, "#ff9838"]
  // The number of the chain is right above.
  const below = Math.max(SKY_Y, y - r * 0.6) + 32
  if (event.star || event.direct || event.risk) popup(fx, word, { x, y: below }, 24, color)
}

/** Wisps that fly from a circle to its center. */
function suck(fx: Fx, center: Vec, reach: number, colors: readonly string[]): void {
  const count = 14
  const span = 0.24
  for (let index = 0; index < count; index += 1) {
    const angle = ((index + Math.random() * 0.6) / count) * Math.PI * 2
    const far = reach * (0.7 + Math.random() * 0.4)
    const out = { x: Math.cos(angle), y: Math.sin(angle) }
    scatter(fx, { x: center.x + out.x * far, y: center.y + out.y * far }, 1, 0, colors, {
      kind: index % 3 === 0 ? "star" : "streak",
      color: colors[index % colors.length]!,
      vx: (-out.x * far) / span,
      vy: (-out.y * far) / span,
      life: span,
      span,
      pull: 0,
      drag: 0,
    })
  }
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
        if (event.silent) {
          ring(fx, event, r * 0.7, r * 1.15, "#8b83b8")
          break
        }
        playMerge(event.chain)
        // A longer chain shines wider, with more rays.
        const heat = Math.min(1, (event.chain - 1) / 5)
        fx.freeze = Math.max(fx.freeze, MERGE_FREEZE_S)
        jolt(fx, Math.min(9, event.stage * 0.7 + event.chain * 0.7))
        flare(fx, event, r * (1.9 + heat * 1.4), color, event.chain >= 3 ? 6 : 4, 0.26 + heat * 0.1)
        ring(fx, event, r * 0.7, r * (1.75 + heat * 0.7), color)
        ring(fx, event, r * 0.4, r * (1.25 + heat * 0.5), "#ffffff", 0.28)
        const tints = [color, "#ffffff"]
        const speed = 170 + event.stage * 28 + heat * 120
        scatter(fx, event, 7 + event.stage * 2, speed, tints)
        scatter(fx, event, 3 + Math.min(12, event.chain * 2), speed, tints, { kind: "star" })
        scatter(fx, event, 5 + event.stage + Math.min(10, event.chain * 2), speed * 1.7, tints, {
          kind: "streak",
          pull: 0,
        })
        feedBonus(fx, event, words)
        if (event.chain < 2) break
        const size = 24 + Math.min(14, event.chain * 2)
        popup(fx, words.chain(event.chain), { x, y: y - r * 0.6 }, size, "#fff27a")
        break
      }
      case "burst":
        playBurst()
        fx.freeze = 0.06
        fx.shake = 16
        fx.flash = 1
        flare(fx, event, 330, GOLD, 12, 0.6)
        flare(fx, event, 210, "#ffffff", 8, 0.42)
        for (const [index, color] of STAGE_COLORS.entries()) {
          ring(fx, event, r * 0.5, 150 + index * 26, color, 0.45 + index * 0.06)
        }
        scatter(fx, event, 56, 720, STAGE_COLORS, { kind: "confetti", pull: 340 })
        scatter(fx, event, 28, 900, [...STAGE_COLORS, "#ffffff"], { kind: "streak", pull: 0 })
        scatter(fx, event, 22, 520, SHOWER, { kind: "star", pull: 200 })
        popup(fx, words.burst, event, 38, "#fff27a")
        break
      case "fever":
        playFever()
        fx.flash = Math.max(fx.flash, 0.7)
        jolt(fx, 9)
        flare(fx, event, 260, GOLD, 10, 0.5)
        ring(fx, event, r, 260, GOLD, 0.6)
        scatter(fx, event, 26, 520, SHOWER, { kind: "star", pull: 320 })
        scatter(fx, event, 28, 600, PARTY, { kind: "confetti", pull: 340 })
        // Keep clear of the words of the merge that started it.
        popup(fx, words.fever, { x: WIDTH / 2, y: y < 240 ? 320 : SKY_Y + 50 }, 40, GOLD)
        break
      case "perfect":
        // The game that has good timing names it.
        playPerfect()
        fx.flash = Math.max(fx.flash, 0.45)
        flare(fx, event, r * 3, GOLD, 4, 0.34)
        ring(fx, event, r * 0.6, r * 2.6, GOLD)
        scatter(fx, event, 20, 380, SHOWER, { kind: "star" })
        scatter(fx, event, 10, 560, SHOWER, { kind: "streak", pull: 0 })
        break
      case "slash": {
        const color = colorOf(event.stage)
        playSlash()
        streak(fx, event, event.dir, r + 52, color)
        flare(fx, event, r * 1.6, color)
        jolt(fx, 3)
        scatter(fx, event, 14, 520, [color, "#ffffff"], { kind: "streak" })
        scatter(fx, event, 8, 280, [color])
        break
      }
      case "pull": {
        const color = colorOf(event.stage)
        playCork("pull")
        ring(fx, event, r * 4, r * 0.4, color, 0.3)
        ring(fx, event, r * 2.6, r * 0.3, "#ffffff", 0.22)
        flare(fx, event, r * 2, color, 4, 0.2)
        suck(fx, event, r * 4.2, [color, "#ffffff"])
        break
      }
      case "charge":
        playTreasure()
        fx.flash = Math.max(fx.flash, 0.4)
        flare(fx, event, r * 4, GOLD, 8, 0.42)
        ring(fx, event, r * 0.8, r * 3.2, GOLD, 0.45)
        scatter(fx, event, 26, 380, SHOWER, { kind: "star", pull: 260 })
        scatter(fx, event, 14, 520, SHOWER, { kind: "streak", pull: 0 })
        popup(fx, words.charge ?? words.star, { x, y: y + r + 34 }, 26, GOLD)
        break
      case "heavy":
        playBonk(true)
        jolt(fx, 3)
        ring(fx, { x, y: y + r * 0.7 }, r * 0.5, r * 1.2, "#b9aee0", 0.25)
        scatter(fx, { x, y: y + r * 0.7 }, 6, 120, DUST, { size: 2, pull: 120 })
        break
      case "tiny":
        playBonk(false)
        ring(fx, event, r, r * 1.6, "#ffffff", 0.22)
        scatter(fx, event, 5, 120, ["#ffffff"], { size: 1.8, pull: 120 })
        break
      case "dry":
        playBonk(false)
        jolt(fx, 2.5)
        ring(fx, event, r * 0.7, r * 1.25, "#ff7a7a", 0.22)
        scatter(fx, event, 5, 130, ["#ff9b9b"], { size: 1.8, pull: 120 })
        break
      default:
        if (event.kind === "drop") playCork("drop")
        scatter(fx, event, 4, 70, [colorOf(event.stage)])
    }
  }
}
