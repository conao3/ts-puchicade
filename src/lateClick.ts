/**
 * React Aria clicks by itself when a tap gets no click from the browser within
 * 80 ms. On a slow phone the real click still comes later, and one tap would
 * press twice. This tells which clicks to drop.
 */
export function createClickGuard() {
  let served = false
  return {
    pointerDown: (): void => {
      served = false
    },
    isLate: ({ isTrusted, detail }: Pick<MouseEvent, "isTrusted" | "detail">): boolean => {
      if (!isTrusted) {
        served = true
        return false
      }
      // A click from the keyboard has no detail and no pointerdown before it.
      return served && detail > 0
    },
  }
}

/** Call this before React adds its own listeners. */
export function dropLateClicks(): void {
  const guard = createClickGuard()
  window.addEventListener("pointerdown", guard.pointerDown, true)
  window.addEventListener(
    "click",
    (event) => {
      if (!guard.isLate(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true,
  )
}
