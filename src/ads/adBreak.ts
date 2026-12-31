/** The Ad Placement API of Google H5 Games Ads, which shows ads only between two runs. */
type AdConfig = { preloadAdBreaks?: "on" | "auto"; sound?: "on" | "off" }
type AdBreak = {
  type: "next"
  name: string
  beforeAd: () => void
  afterAd: () => void
  /** Always the last call, also when no ad was shown. */
  adBreakDone: (info?: { breakStatus?: string }) => void
}

type AdView = Window & {
  /** The library replaces the array with an object that has loaded set. */
  adsbygoogle?: { push: (options: object) => unknown; loaded?: boolean }
  adBreak?: (options: AdBreak) => void
  adConfig?: (options: AdConfig) => void
}
const view = (): AdView => window

/** Without an answer in this time, there is no ad to wait for. */
const ANSWER_MS = 1500
/** An ad that is on the screen may take this long. */
const AD_MS = 45_000
/** A quick restart must not meet an ad again and again. */
const RETRY_COOLDOWN_MS = 60_000

let lastAdAt = -Infinity
/** Whether the library left the last break without an answer, as it does for a site without approval. */
let silent = false

const enqueue = (options: object): void => {
  const target = view()
  const queue: object[] = []
  target.adsbygoogle ??= queue
  target.adsbygoogle.push(options)
}

/** Use the functions that are there already, such as those of a test. */
function api() {
  const target = view()
  target.adBreak ??= enqueue
  target.adConfig ??= enqueue
  return { adBreak: target.adBreak, adConfig: target.adConfig }
}

const soundOf = (muted: boolean) => (muted ? "off" : "on")

let configured = false
/** Call this once in the browser. "?adtest=1" asks for the test ad of Google. */
export function configureAds(muted: boolean): void {
  if (configured) return
  configured = true
  if (new URLSearchParams(location.search).get("adtest") === "1") {
    document
      .querySelector('script[src*="/pagead/js/adsbygoogle.js"]')
      ?.setAttribute("data-adbreak-test", "on")
  }
  api().adConfig({ preloadAdBreaks: "on", sound: soundOf(muted) })
}

/** Ads follow the sound button. */
export const syncAdSound = (muted: boolean): void => api().adConfig({ sound: soundOf(muted) })

/** Only a library that is there and loaded gets a break. */
const libraryReady = (): boolean => api().adBreak !== enqueue || view().adsbygoogle?.loaded === true

/** A silent library or a missing one skips at once. Only a restart waits for the cooldown. */
function mayShowAd(name: "next-game" | "retry"): boolean {
  if (silent || !libraryReady()) return false
  return name === "next-game" || Date.now() - lastAdAt >= RETRY_COOLDOWN_MS
}

export type TransitionResult = "viewed" | "skipped" | "timeout"

/** Show an ad if there is one. The promise always resolves, also when ads are blocked. */
export function showTransitionAd({
  name,
  onBeforeAd,
  onAfterAd,
  timeoutMs = ANSWER_MS,
}: {
  name: "next-game" | "retry"
  onBeforeAd?: () => void
  onAfterAd?: () => void
  timeoutMs?: number
}): Promise<TransitionResult> {
  if (!mayShowAd(name)) return Promise.resolve("skipped")
  return new Promise((resolve) => {
    let showing = false
    let timer: ReturnType<typeof setTimeout>
    // An ad may even start after the wait, so its sound is handled on its own.
    const finish = (result: TransitionResult) => {
      clearTimeout(timer)
      if (showing) {
        showing = false
        lastAdAt = Date.now()
        onAfterAd?.()
      }
      resolve(result)
    }
    timer = setTimeout(() => {
      silent = true
      finish("timeout")
    }, timeoutMs)
    try {
      api().adBreak({
        type: "next",
        name,
        beforeAd: () => {
          silent = false
          clearTimeout(timer)
          showing = true
          onBeforeAd?.()
          timer = setTimeout(() => finish("timeout"), AD_MS)
        },
        afterAd: () => finish("viewed"),
        adBreakDone: (info) => {
          silent = false
          finish(showing || info?.breakStatus === "viewed" ? "viewed" : "skipped")
        },
      })
    } catch {
      finish("skipped")
    }
  })
}
