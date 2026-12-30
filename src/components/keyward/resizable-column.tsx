import { useState } from "react"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

type ColumnOptions = {
  storageKey: string
  label: string
  controls: string
  className: string
  enabled: boolean
  initial: number
  min: number
  max: number
  compact?: { width: number; active: boolean; set: (active: boolean) => void }
}

/** Only a deliberate resize changes the saved width. A smaller window just constrains it. */
export function useResizableColumn({
  storageKey,
  label,
  controls,
  className,
  enabled,
  initial,
  min,
  max,
  compact,
}: ColumnOptions) {
  const [preferred, setPreferred] = useState(() => {
    const width = Number(localStorage.getItem(storageKey))
    return Number.isFinite(width) && width > 0 ? width : null
  })
  const [drag, setDrag] = useState<{
    id: number
    offset: number
    width: number
  } | null>(null)
  if (!enabled && drag) setDrag(null)
  const lowest = compact?.width ?? min
  const clamp = (value: number) =>
    Math.max(min, Math.min(max, Math.round(value)))
  const expanded = clamp(preferred ?? initial)
  const resting = compact?.active ? lowest : expanded
  const resize = (value: number) =>
    value < (lowest + min) / 2 ? lowest : clamp(value)
  const size = drag ? resize(drag.width) : resting

  function save(value: number | null) {
    if (compact) {
      compact.set(value === lowest)
      if (value === lowest) return
    }
    setPreferred(value)
    if (value === null) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, String(value))
  }
  const divider = enabled && (
    <Separator
      orientation="vertical"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={lowest}
      aria-valuemax={max}
      aria-valuenow={size}
      data-dragging={drag ? "" : undefined}
      aria-controls={controls}
      className={cn(
        "z-10 flex cursor-col-resize touch-none justify-center bg-transparent outline-none select-none data-vertical:w-3",
        "after:w-px after:bg-border hover:after:bg-brand-ink focus-visible:after:bg-brand-ink data-dragging:after:bg-brand-ink focus-visible:after:w-0.5 data-dragging:after:w-0.5",
        className,
      )}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return
        event.currentTarget.setPointerCapture(event.pointerId)
        setDrag({
          id: event.pointerId,
          offset: event.clientX - size,
          width: size,
        })
      }}
      onPointerMove={(event) => {
        if (event.pointerId !== drag?.id) return
        setDrag({ ...drag, width: event.clientX - drag.offset })
      }}
      onPointerUp={(event) => {
        if (event.pointerId !== drag?.id) return
        const next = resize(event.clientX - drag.offset)
        if (next !== resting) save(next)
        setDrag(null)
      }}
      onLostPointerCapture={() => setDrag(null)}
      onDoubleClick={() => save(null)}
      onKeyDown={(event) => {
        if (drag) {
          if (event.key === "Escape") {
            event.preventDefault()
            event.currentTarget.releasePointerCapture(drag.id)
            setDrag(null)
          }
          return
        }
        const step = event.shiftKey ? 32 : 8
        switch (event.key) {
          case "ArrowLeft":
            save(size === min ? lowest : clamp(size - step))
            break
          case "ArrowRight":
            save(size < min ? expanded : clamp(size + step))
            break
          case "Home":
            save(lowest)
            break
          case "End":
            save(max)
            break
          case "Enter":
            save(null)
            break
          default:
            return
        }
        event.preventDefault()
      }}
    />
  )
  return { size, divider }
}
