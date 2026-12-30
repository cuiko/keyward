import { XIcon } from "lucide-react"
import { type ReactNode, useContext } from "react"
import { useResizableColumn } from "@/components/keyward/resizable-column"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import { PanelSelection } from "./navigation-context"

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
  const { size, divider } = useResizableColumn({
    storageKey: "keyward.panelListWidth",
    label: t("popup.main.listWidth"),
    controls: "item-list",
    className: "col-start-2 row-start-2 -ml-1.5",
    enabled: split,
    initial: Math.max(360, Math.min(440, width * 0.38)),
    min: 320,
    max: width - 360,
  })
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
      {divider}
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
