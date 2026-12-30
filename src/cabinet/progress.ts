import type { Hud } from "./machine.ts"

/** What the bar of the result shows. Its length is always the true ratio. */
export type Progress =
  | { kind: "gap"; percent: number; points: number }
  | { kind: "gain"; percent: 100; points: number; mark: number }
  | { kind: "stage"; percent: number; stage: number; maxStage: number }

export function progressOf({
  score,
  prevRecord,
  stage,
  maxStage,
}: Pick<Hud, "score" | "prevRecord" | "stage" | "maxStage">): Progress {
  if (prevRecord === 0) {
    const percent = Math.min(100, Math.round((stage / maxStage) * 100))
    return { kind: "stage", percent, stage, maxStage }
  }
  if (score < prevRecord) {
    // Only a run that reaches the best may fill the bar.
    const percent = Math.min(99, Math.round((score / prevRecord) * 100))
    return { kind: "gap", percent, points: prevRecord - score }
  }
  const mark = Math.round((prevRecord / score) * 100)
  return { kind: "gain", percent: 100, points: score - prevRecord, mark }
}
