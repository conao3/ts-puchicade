/** The score of a run is noted this often, so that a later run can race it. */
export const PACE_STEP_S = 2
export const PACE_LIMIT = 60
/** The gap to the ghost changes in steps of this many seconds, so that it can be read. */
const READ_STEP_S = 0.5

/** Add the scores of the steps that have passed. */
export function notePace(pace: number[], seconds: number, score: number): void {
  while (pace.length < PACE_LIMIT && seconds >= (pace.length + 1) * PACE_STEP_S) pace.push(score)
}

/** The samples of a run that ends now. Its last score fills the step that did not finish. */
export const closePace = (pace: readonly number[], score: number): number[] =>
  [...pace, score].slice(0, PACE_LIMIT)

/**
 * The score of a saved run after some seconds. A run that ended earlier keeps its
 * last score, and a run longer than the samples is unknown after them.
 */
export function ghostScoreAt(pace: readonly number[], seconds: number): number | null {
  if (pace.length === 0 || (pace.length >= PACE_LIMIT && seconds > PACE_LIMIT * PACE_STEP_S)) {
    return null
  }
  const at = seconds / PACE_STEP_S
  const index = Math.floor(at)
  const before = index === 0 ? 0 : (pace[index - 1] ?? pace.at(-1)!)
  const after = pace[index] ?? pace.at(-1)!
  return before + (after - before) * (at - index)
}

/** How far this run is ahead of the saved one, or null without a ghost to race. */
export function ghostDeltaAt(
  pace: readonly number[],
  seconds: number,
  score: number,
): number | null {
  const ghost = ghostScoreAt(pace, Math.floor(seconds / READ_STEP_S) * READ_STEP_S)
  return ghost === null ? null : Math.round(score - ghost)
}
