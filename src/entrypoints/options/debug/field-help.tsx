import { Popover } from "@base-ui/react/popover"
import { InfoIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { labels } from "./messages"

export function FieldHelp({ name, hint }: { name: string; hint: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={180}
        closeDelay={100}
        aria-label={`${name} · ${labels().help}`}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-5 text-muted-foreground hover:text-brand-ink"
          />
        }
      >
        <InfoIcon className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" sideOffset={6} className="z-50">
          <Popover.Popup
            initialFocus={false}
            className="max-h-(--available-height) w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border bg-popover px-3 py-2.5 text-popover-foreground shadow-md [overflow-wrap:anywhere]"
          >
            <Popover.Title className="mb-1 truncate text-[13px] font-semibold">
              {name}
            </Popover.Title>
            <Popover.Description className="text-xs leading-5 text-muted-foreground">
              {hint}
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
