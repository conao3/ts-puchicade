/** The ratio that a device gets when it cannot keep up with the full one. */
export const LOW_PIXEL_RATIO = 1.5
/** The first seconds of a run load pictures and compile code. */
const WARMUP_S = 2
const WINDOW_S = 2
/** This many slow windows in a row, all in one run, are a slow device. */
const SLOW_WINDOWS = 3
/** A frame that takes longer than this is late, even at 60 Hz with some jitter. */
const LATE_S = 0.022
/** A longer gap is a hidden tab or another program, and says nothing about the drawing. */
const GAP_S = 0.25
/** A battery saver holds every frame to 30 Hz. Fewer pixels would not change that. */
const CAPPED_S = [0.031, 0.036] as const
const CAPPED_SHARE = 0.9

/**
 * Watch the time between the frames of active play, and tell when the device is too slow.
 *
 * It only looks at frames, so the caller decides when to act on the answer.
 */
export function createFrameWatch() {
  let warmup = WARMUP_S
  let seconds = 0
  let frames = 0
  let late = 0
  let capped = 0
  let slowWindows = 0
  let slow = false

  const clearWindow = () => {
    seconds = 0
    frames = 0
    late = 0
    capped = 0
  }

  return {
    isSlow: (): boolean => slow,
    /** A run begins, or the watch starts over with another ratio. */
    restart: (): void => {
      warmup = WARMUP_S
      slowWindows = 0
      slow = false
      clearWindow()
    },
    /** Add the time since the last frame. Leave out pauses and everything before the first input. */
    add: (elapsed: number): void => {
      if (slow) return
      if (elapsed <= 0 || elapsed > GAP_S) {
        clearWindow()
        return
      }
      if (warmup > 0) {
        warmup -= elapsed
        return
      }
      seconds += elapsed
      frames += 1
      if (elapsed > LATE_S) late += 1
      if (elapsed >= CAPPED_S[0] && elapsed <= CAPPED_S[1]) capped += 1
      if (seconds < WINDOW_S) return
      const isSlowWindow = late > frames / 2 && capped < frames * CAPPED_SHARE
      slowWindows = isSlowWindow ? slowWindows + 1 : 0
      slow = slowWindows >= SLOW_WINDOWS
      clearWindow()
    },
  }
}
