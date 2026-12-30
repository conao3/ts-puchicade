import { useEffect, useRef } from "react"
import { COPY } from "./copy.ts"
import type { Lang } from "./site.ts"

type AdWindow = Window & { adsbygoogle?: unknown[] }

type AdSlotProps = {
  client?: string
  slot?: string
  lang: Lang
  className?: string
}

export function AdSlot({ client, slot, lang, className }: AdSlotProps) {
  const insRef = useRef<HTMLModElement>(null)
  const pushed = useRef(false)

  useEffect(() => {
    if (!client || !slot || pushed.current) return
    const ins = insRef.current
    if (!ins) return
    pushed.current = true
    try {
      const view = window as AdWindow
      ;(view.adsbygoogle = view.adsbygoogle ?? []).push({})
    } catch {
      pushed.current = false
    }
  }, [client, slot])

  if (!client || !slot) return null

  const label = COPY[lang].adLabel
  return (
    <aside
      aria-label={label}
      data-ad-slot={slot}
      className={`mt-12 rounded-2xl border-2 border-line bg-sunken p-4${className ? ` ${className}` : ""}`}
    >
      <p className="mb-2 text-xs font-bold text-mute">{label}</p>
      <div className="flex min-h-[250px] w-full items-center justify-center overflow-hidden md:min-h-[280px]">
        <ins
          ref={insRef}
          className="adsbygoogle"
          style={{ display: "block", width: "100%", minHeight: "250px" }}
          data-ad-client={client}
          data-ad-slot={slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  )
}
