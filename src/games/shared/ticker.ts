/** Run fixed steps, and keep the rest of the time for the next frame. */
export function createTicker(stepSeconds: number) {
  let rest = 0
  return (seconds: number, step: () => void): void => {
    rest += seconds
    for (; rest >= stepSeconds; rest -= stepSeconds) step()
  }
}
