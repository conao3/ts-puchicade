import { describe, expect, it } from "vite-plus/test"
import { createClickGuard } from "../src/lateClick.ts"

const real = { isTrusted: true, detail: 1 }
const fallback = { isTrusted: false, detail: 0 }
const keyboard = { isTrusted: true, detail: 0 }

describe("late clicks", () => {
  it("drops the real click of a tap that the fallback already served", () => {
    const guard = createClickGuard()
    guard.pointerDown()
    expect([fallback, real].map(guard.isLate)).toEqual([false, true])
  })

  it("keeps normal taps, the next tap and clicks from the keyboard", () => {
    const guard = createClickGuard()
    guard.pointerDown()
    expect(guard.isLate(real)).toBe(false)
    expect([fallback, keyboard].map(guard.isLate)).toEqual([false, false])
    guard.pointerDown()
    expect(guard.isLate(real)).toBe(false)
  })
})
