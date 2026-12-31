import { Store } from "@tanstack/store"
import { browserStorage, openSoundChoice } from "../../cabinet/records.ts"
import bonk from "./sfx/sfx-bonk.mp3"
import burst from "./sfx/sfx-burst.mp3"
import catchUrl from "./sfx/sfx-catch.mp3"
import cork from "./sfx/sfx-cork.mp3"
import crack from "./sfx/sfx-crack.mp3"
import fever from "./sfx/sfx-fever.mp3"
import merge from "./sfx/sfx-merge.mp3"
import perfect from "./sfx/sfx-perfect.mp3"
import slash from "./sfx/sfx-slash.mp3"
import snap from "./sfx/sfx-snap.mp3"
import treasure from "./sfx/sfx-treasure.mp3"

const CLIPS = {
  slash,
  merge,
  burst,
  crack,
  catch: catchUrl,
  cork,
  fever,
  perfect,
  treasure,
  snap,
  bonk,
}
type Clip = keyof typeof CLIPS

/** A sound that is ready later than this no longer fits what is on the screen. */
const LATE_MS = 250
/** One frame can hold many events. The same clip again within this time is only louder. */
const REPEAT_S = 0.03
/** Steps of the major pentatonic scale in semitones, one per merge of a chain. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26] as const

/** False in the prerendered page. loadMuted reads the stored choice after mounting. */
export const mutedStore = new Store(false)
/** True while an ad plays. It is not the choice of the player, so it is never stored. */
let held = false
let choice: ReturnType<typeof openSoundChoice> | null = null
let mixer: { context: AudioContext; out: AudioNode } | null = null
const buffers = new Map<string, Promise<AudioBuffer>>()
const lastStart = new Map<string, number>()

export function loadMuted(): void {
  if (choice) return
  choice = openSoundChoice(browserStorage())
  mutedStore.setState(() => choice?.muted() ?? false)
}

/** Call this while a press or a key is handled, because a page may not start audio by itself. */
export function setMuted(muted: boolean): void {
  loadMuted()
  choice?.setMuted(muted)
  mutedStore.setState(() => muted)
  if (!muted) unlockSound()
}

async function loadClip(context: AudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} returned ${response.status}`)
  return context.decodeAudioData(await response.arrayBuffer())
}

/** Only a touch that has ended counts as a user action, so the first touchstart is too early. */
const mayStart = (): boolean =>
  !("userActivation" in navigator) || navigator.userActivation.hasBeenActive

/** Start the audio, or start it again after the system stopped it. A game works without sound. */
export function unlockSound(): void {
  if (mutedStore.state || held || typeof AudioContext === "undefined" || !mayStart()) return
  try {
    if (!mixer) {
      const context = new AudioContext({ latencyHint: "interactive" })
      // Many merges at once stay below the level where they would crackle.
      const out = new DynamicsCompressorNode(context)
      out.connect(context.destination)
      mixer = { context, out }
      for (const [clip, url] of Object.entries(CLIPS)) {
        const buffer = loadClip(context, url)
        buffer.catch(() => {})
        buffers.set(clip, buffer)
      }
    }
    if (mixer.context.state !== "running") mixer.context.resume().catch(() => {})
  } catch {
    mixer = null
  }
}

/** Stop every sound while an ad plays, and go back to the choice of the player after it. */
export function holdSound(hold: boolean): void {
  held = hold
  if (hold) mixer?.context.suspend().catch(() => {})
  else unlockSound()
}

const rateOf = (semitones: number): number => 2 ** (semitones / 12)

/** Play a clip once. */
async function play(clip: Clip, playbackRate: number, volume: number): Promise<void> {
  const loading = buffers.get(clip)
  if (!mixer || !loading || mutedStore.state || held) return
  const { context, out } = mixer
  const asked = performance.now()
  try {
    const [buffer] = await Promise.all([loading, context.resume()])
    if (performance.now() - asked > LATE_MS || mutedStore.state || held) return
    const now = context.currentTime
    if (now - (lastStart.get(clip) ?? -1) < REPEAT_S) return
    lastStart.set(clip, now)
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate })
    source.connect(new GainNode(context, { gain: volume })).connect(out)
    source.start(now)
  } catch {
    // The clip did not load, or the browser stopped the audio.
  }
}

export const playSlash = (): void => void play("slash", 0.96 + Math.random() * 0.08, 0.55)

/** Every merge of a chain sounds one step higher than the one before. */
export function playMerge(chain: number): void {
  const step = SCALE[Math.min(Math.max(0, chain - 1), SCALE.length - 1)]!
  void play("merge", rateOf(step), 0.62)
}

export const playBurst = (): void => void play("burst", 1, 0.72)

/** A sparkling bell chime for good timing. */
export const playPerfect = (): void => void play("perfect", 1, 0.62)

/** A rising arcade fanfare for a fever or frenzy. */
export const playFever = (): void => void play("fever", 1, 0.65)

/** A glittering jackpot chime for star merges and treasure fish. */
export const playTreasure = (): void => void play("treasure", 1, 0.68)

const CORK = { pull: [1, 0.65], drop: [0.8, 0.5], nudge: [1.22, 0.36] } as const
export function playCork(mode: keyof typeof CORK): void {
  const [rate, volume] = CORK[mode]
  void play("cork", rate, volume)
}

/** A playful hollow knock for bonks, bumps, and blocked moves. */
export const playBonk = (heavy = false): void => void play("bonk", heavy ? 0.85 : 1.08, 0.55)

export const playCrack = (): void => void play("crack", 1, 0.7)

/** A taut line twang when the fishing line snaps. */
export const playSnap = (): void => void play("snap", 1, 0.68)

/** Bigger fish sound higher, and the biggest ones also boom. */
export function playCatch(stage: number): void {
  void play("catch", 0.94 + stage * 0.03, 0.65)
  if (stage >= 5) void play("burst", 1, 0.42)
}
