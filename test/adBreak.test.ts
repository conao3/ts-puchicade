import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

type Break = {
  type: string
  name: string
  beforeAd: () => void
  afterAd: () => void
  adBreakDone: (info?: { breakStatus?: string }) => void
}

let breaks: Break[] = []
let configs: object[] = []
/** What the ad library does with a break. */
let answer: (options: Break) => void = () => {}

const view: Record<string, unknown> = {}
const load = async () => {
  vi.resetModules()
  return import("../src/ads/adBreak.ts")
}

beforeEach(() => {
  vi.useFakeTimers()
  breaks = []
  configs = []
  answer = () => {}
  for (const key of Object.keys(view)) delete view[key]
  view.adBreak = (options: Break) => {
    breaks.push(options)
    answer(options)
  }
  view.adConfig = (options: object) => configs.push(options)
  vi.stubGlobal("window", view)
  vi.stubGlobal("location", { search: "" })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const noAd = ({ adBreakDone }: Break) => adBreakDone({ breakStatus: "noAdPreloaded" })
const fullAd = ({ beforeAd, afterAd, adBreakDone }: Break) => {
  beforeAd()
  afterAd()
  adBreakDone({ breakStatus: "viewed" })
}

describe("transition ad", () => {
  it("goes on at once when there is no ad", async () => {
    const { showTransitionAd } = await load()
    answer = noAd
    const onBeforeAd = vi.fn()
    const onAfterAd = vi.fn()
    await expect(showTransitionAd({ name: "next-game", onBeforeAd, onAfterAd })).resolves.toBe(
      "skipped",
    )
    expect(breaks[0]).toMatchObject({ type: "next", name: "next-game" })
    expect(onBeforeAd).not.toHaveBeenCalled()
    expect(onAfterAd).not.toHaveBeenCalled()
  })

  it("mutes the game only while the ad plays", async () => {
    const { showTransitionAd } = await load()
    const calls: string[] = []
    const done = showTransitionAd({
      name: "next-game",
      onBeforeAd: () => calls.push("mute"),
      onAfterAd: () => calls.push("unmute"),
    }).then((result) => calls.push(result))
    breaks[0]?.beforeAd()
    expect(calls).toEqual(["mute"])
    // A real ad takes longer than the wait for an answer.
    await vi.advanceTimersByTimeAsync(30_000)
    expect(calls).toEqual(["mute"])
    breaks[0]?.afterAd()
    breaks[0]?.adBreakDone({ breakStatus: "viewed" })
    await done
    expect(calls).toEqual(["mute", "unmute", "viewed"])
  })

  it("goes on when nothing answers", async () => {
    const { showTransitionAd } = await load()
    const settled = vi.fn()
    void showTransitionAd({ name: "next-game" }).then(settled)
    await vi.advanceTimersByTimeAsync(1499)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledExactlyOnceWith("timeout")
  })

  it("skips both transitions at once after a break timed out", async () => {
    const { showTransitionAd } = await load()
    const timedOut = showTransitionAd({ name: "next-game" })
    await vi.advanceTimersByTimeAsync(1500)
    await expect(timedOut).resolves.toBe("timeout")
    expect(breaks).toHaveLength(1)
    for (const name of ["next-game", "retry"] as const) {
      const result = showTransitionAd({ name, timeoutMs: 10 })
      expect(vi.getTimerCount(), name).toBe(0)
      await expect(result).resolves.toBe("skipped")
      expect(breaks, name).toHaveLength(1)
    }
  })

  it("gives the sound back when an ad never ends", async () => {
    const { showTransitionAd } = await load()
    answer = ({ beforeAd }) => beforeAd()
    const onAfterAd = vi.fn()
    const done = showTransitionAd({ name: "next-game", onAfterAd })
    await vi.advanceTimersByTimeAsync(45_000)
    await expect(done).resolves.toBe("timeout")
    breaks[0]?.afterAd()
    expect(onAfterAd).toHaveBeenCalledOnce()
  })

  it("still mutes the game for an ad that starts after the wait", async () => {
    const { showTransitionAd } = await load()
    const onBeforeAd = vi.fn()
    const onAfterAd = vi.fn()
    const done = showTransitionAd({ name: "next-game", onBeforeAd, onAfterAd })
    await vi.advanceTimersByTimeAsync(1500)
    await expect(done).resolves.toBe("timeout")
    breaks[0]?.beforeAd()
    expect(onBeforeAd).toHaveBeenCalledOnce()
    breaks[0]?.afterAd()
    expect(onAfterAd).toHaveBeenCalledOnce()
  })

  it("goes on when the library throws", async () => {
    const { showTransitionAd } = await load()
    answer = () => {
      throw new Error("TagError")
    }
    await expect(showTransitionAd({ name: "next-game" })).resolves.toBe("skipped")
  })

  it("shows no ad on a restart within a minute of the last one", async () => {
    const { showTransitionAd } = await load()
    answer = fullAd
    await expect(showTransitionAd({ name: "retry" })).resolves.toBe("viewed")
    await expect(showTransitionAd({ name: "retry" })).resolves.toBe("skipped")
    expect(breaks).toHaveLength(1)
    await expect(showTransitionAd({ name: "next-game" })).resolves.toBe("viewed")
    await expect(showTransitionAd({ name: "next-game" })).resolves.toBe("viewed")
    expect(breaks).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(59_999)
    await expect(showTransitionAd({ name: "retry" })).resolves.toBe("skipped")
    expect(breaks).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1)
    await expect(showTransitionAd({ name: "retry" })).resolves.toBe("viewed")
    expect(breaks.map(({ name }) => name)).toEqual(["retry", "next-game", "next-game", "retry"])
  })

  it("skips at once when the ad library is missing or not loaded", async () => {
    delete view.adBreak
    delete view.adsbygoogle
    const { showTransitionAd } = await load()
    for (const name of ["next-game", "retry"] as const) {
      const result = showTransitionAd({ name })
      expect(vi.getTimerCount(), name).toBe(0)
      await expect(result).resolves.toBe("skipped")
      expect(breaks, name).toHaveLength(0)
    }
    expect(view.adsbygoogle).toBeUndefined()

    const push = vi.fn()
    view.adsbygoogle = { loaded: false, push }
    for (const name of ["next-game", "retry"] as const) {
      const result = showTransitionAd({ name })
      expect(vi.getTimerCount(), name).toBe(0)
      await expect(result).resolves.toBe("skipped")
    }
    expect(push).not.toHaveBeenCalled()
    expect(breaks).toHaveLength(0)
  })

  it("shows a next-game ad through adsbygoogle when the library has loaded", async () => {
    delete view.adBreak
    answer = fullAd
    const { showTransitionAd } = await load()
    view.adsbygoogle = {
      loaded: true,
      push: (options: Break) => {
        breaks.push(options)
        answer(options)
      },
    }
    await expect(showTransitionAd({ name: "next-game" })).resolves.toBe("viewed")
    expect(breaks).toHaveLength(1)
    expect(breaks[0]).toMatchObject({ type: "next", name: "next-game" })
  })
})

describe("ad settings", () => {
  it("configures the library once and follows the sound", async () => {
    const { configureAds, syncAdSound } = await load()
    configureAds(true)
    configureAds(true)
    syncAdSound(false)
    expect(configs).toEqual([{ preloadAdBreaks: "on", sound: "off" }, { sound: "on" }])
  })

  it("queues the configuration for a library that has not loaded yet", async () => {
    delete view.adBreak
    delete view.adConfig
    delete view.adsbygoogle
    const { configureAds, showTransitionAd } = await load()
    configureAds(false)
    expect(view.adsbygoogle).toEqual([{ preloadAdBreaks: "on", sound: "on" }])
    const done = showTransitionAd({ name: "next-game" })
    expect(vi.getTimerCount()).toBe(0)
    await expect(done).resolves.toBe("skipped")
    expect(view.adsbygoogle).toEqual([{ preloadAdBreaks: "on", sound: "on" }])
  })

  it.each([
    ["?adtest=1", 1],
    ["?adtest=0", 0],
    ["", 0],
  ])("asks for test ads with %j", async (search, times) => {
    const setAttribute = vi.fn()
    vi.stubGlobal("location", { search })
    vi.stubGlobal("document", { querySelector: () => ({ setAttribute }) })
    const { configureAds } = await load()
    configureAds(false)
    expect(setAttribute).toHaveBeenCalledTimes(times)
    if (times) expect(setAttribute).toHaveBeenCalledWith("data-adbreak-test", "on")
  })
})
