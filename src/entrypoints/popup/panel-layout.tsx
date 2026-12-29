import { XIcon } from "lucide-react"
import { type ReactNode, useContext, useState } from "react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { PanelSelection } from "./navigation-context"

const LIST_WIDTH = "keyward.panelListWidth"
const MIN_LIST = 320
const MIN_DETAIL = 360

function savedWidth() {
  const width = Number(localStorage.getItem(LIST_WIDTH))
  return Number.isFinite(width) && width >= MIN_LIST ? width : null
}

/** The pane controls stay mounted as the selected item changes. Dragging only updates the grid. */
export function PanelLayout({
  width,
  children,
  detail,
  onClose,
}: {
  width: number
  children: ReactNode
  detail: ReactNode
  onClose: () => void
}) {
  const split = useContext(PanelSelection) !== null
  const [preferred, setPreferred] = useState(savedWidth)
  const [drag, setDrag] = useState<{
    id: number
    offset: number
    width: number
  } | null>(null)
  if (!split && drag) setDrag(null)
  const max = width - MIN_DETAIL
  const clamp = (value: number) =>
    Math.max(MIN_LIST, Math.min(max, Math.round(value)))
  const initial = Math.max(360, Math.min(440, width * 0.38))
  const resting = clamp(preferred ?? initial)
  const size = drag ? clamp(drag.width) : resting
  const save = (value: number | null) => {
    setPreferred(value)
    if (value === null) localStorage.removeItem(LIST_WIDTH)
    else localStorage.setItem(LIST_WIDTH, String(value))
  }
  return (
    <div
      className={
        split
          ? "grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto]"
          : "flex min-h-0 flex-1 flex-col"
      }
      data-panel-layout={split ? "split" : "single"}
      style={
        split ? { gridTemplateColumns: `${size}px minmax(0,1fr)` } : undefined
      }
    >
      {children}
      {split && (
        <Separator
          orientation="vertical"
          tabIndex={0}
          aria-label={t("popup.main.listWidth")}
          aria-valuemin={MIN_LIST}
          aria-valuemax={max}
          aria-valuenow={size}
          data-dragging={drag ? "" : undefined}
          aria-controls="item-list"
          className={cn(
            "z-10 col-start-2 row-start-2 -ml-1.5 flex cursor-col-resize touch-none justify-center bg-transparent outline-none select-none data-vertical:w-3",
            "after:w-px after:bg-border hover:after:bg-brand-ink focus-visible:after:bg-brand-ink data-dragging:after:bg-brand-ink focus-visible:after:w-0.5 data-dragging:after:w-0.5",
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
            const next = clamp(event.clientX - drag.offset)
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
                save(clamp(size - step))
                break
              case "ArrowRight":
                save(clamp(size + step))
                break
              case "Home":
                save(MIN_LIST)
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
      )}
      {detail && (
        <div
          data-panel-detail=""
          className="col-start-2 row-start-2 flex min-h-0 min-w-0 flex-1 flex-col"
        >
          {split && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="mt-1 mr-2 mb-1.5 self-end text-muted-foreground hover:text-foreground"
              aria-label={t("popup.detail.close")}
              title={t("popup.detail.close")}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          )}
          {detail}
        </div>
      )}
    </div>
  )
}
