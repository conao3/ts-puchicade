import { MERGE_FREEZE_S, jolt, popup, ring, scatter, streak } from "../shared/fx.ts"
import type { Fx } from "../shared/fx.ts"
import { playBurst, playCork, playMerge, playSlash } from "../shared/sound.ts"
import { STAGE_COLORS, colorOf } from "./creature.ts"
import type { WorldEvent } from "./world.ts"

export function feedWorld(fx: Fx, events: readonly WorldEvent[], burstWord: string): void {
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
        popup(fx, burstWord, event, 38, "#fff27a")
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
        playCork("nudge")
        jolt(fx, 3)
        ring(fx, { x, y: y + r * 0.7 }, r * 0.5, r * 1.2, "#b9aee0", 0.25)
        break
      case "tiny":
        playCork("nudge")
        ring(fx, event, r, r * 1.6, "#ffffff", 0.22)
        break
      case "dry":
        playCork("nudge")
        jolt(fx, 2.5)
        ring(fx, event, r * 0.7, r * 1.25, "#ff7a7a", 0.22)
        break
      default:
        if (event.kind === "drop") playCork("drop")
        scatter(fx, event, 4, 70, [colorOf(event.stage)])
    }
  }
}
