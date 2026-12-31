/** Ignores drawing, and collects the text that is written. */
export function fakeCanvas() {
  const texts: string[] = []
  const write = (text: string) => texts.push(text)
  const gradient = { addColorStop: () => {} }
  const values = new Map<string | symbol, unknown>([
    ["fillText", write],
    ["strokeText", write],
    ["createLinearGradient", () => gradient],
    ["createRadialGradient", () => gradient],
    ["getTransform", () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })],
  ])
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in for the browser
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, name) => values.get(name) ?? (() => {}),
    set: (_target, name, value) => {
      values.set(name, value)
      return true
    },
  })
  return { ctx, texts }
}
