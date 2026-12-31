import { describe, expect, it } from "vite-plus/test"
import { createFrameWatch } from "../src/cabinet/frameWatch.ts"

const play = (watch: ReturnType<typeof createFrameWatch>, seconds: number, frames: number[]) => {
  for (let time = 0, index = 0; time < seconds; index += 1) {
    const frame = frames[index % frames.length]!
    watch.add(frame)
    time += frame
  }
}

const FAST = [1 / 60]
/** Between 25 and 50 ms, like a device that misses one or two refreshes. */
const SLOW = [0.025, 0.05, 0.03, 0.028]

describe("the watch over slow frames", () => {
  it("needs some seconds of slow play in a row", () => {
    const watch = createFrameWatch()
    play(watch, 5, SLOW)
    expect(watch.isSlow()).toBe(false)
    play(watch, 4, SLOW)
    expect(watch.isSlow()).toBe(true)
    // The answer holds until the next run.
    play(watch, 10, FAST)
    expect(watch.isSlow()).toBe(true)
    watch.restart()
    expect(watch.isSlow()).toBe(false)
  })

  it("accepts a fast device, and one that is only slow in a burst", () => {
    const watch = createFrameWatch()
    play(watch, 60, FAST)
    for (let round = 0; round < 10; round += 1) {
      play(watch, 3, SLOW)
      play(watch, 3, FAST)
    }
    expect(watch.isSlow()).toBe(false)
  })

  it("ignores the start of every run", () => {
    const watch = createFrameWatch()
    for (let run = 0; run < 10; run += 1) {
      play(watch, 7, SLOW)
      watch.restart()
    }
    expect(watch.isSlow()).toBe(false)
  })

  it("ignores gaps, and a battery saver that holds 30 Hz", () => {
    const watch = createFrameWatch()
    play(watch, 60, [1, 3])
    play(watch, 60, [1 / 30])
    play(watch, 60, [0.0333, 0.0334, 0.0332])
    expect(watch.isSlow()).toBe(false)
  })
})
