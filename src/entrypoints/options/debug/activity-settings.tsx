import { SettingsIcon, TriangleAlertIcon } from "lucide-react"
import { useId, useState } from "react"
import { ChoiceSelect } from "@/components/keyward/choice-select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  type ActivitySnapshot,
  DEFAULT_LOG_MB,
  LOG_CAPACITIES,
  MAX_ENTRIES,
  MEBIBYTE,
} from "@/lib/diagnostics"
import { currentLanguage } from "@/lib/i18n"
import { activityLabels } from "./activity-labels"

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < MEBIBYTE) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / MEBIBYTE).toFixed(2)} MiB`
}

export function ActivitySettings({
  snapshot,
  onApply,
}: {
  snapshot: ActivitySnapshot
  onApply: (limitMb: number) => void
}) {
  const text = activityLabels()
  const language = currentLanguage()
  const id = useId()
  const { limitMb, bytesUsed, entries, dropped } = snapshot
  const [open, setOpen] = useState(false)
  const [limit, setLimit] = useState(limitMb)
  const used = `${formatSize(bytesUsed)} / ${limitMb} MiB`
  const estimate =
    bytesUsed &&
    Math.min(
      MAX_ENTRIES,
      Math.floor((entries.length * limit * MEBIBYTE) / bytesUsed),
    )
  const trimming = bytesUsed > limit * MEBIBYTE
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setLimit(limitMb)
        setOpen(next)
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto tabular-nums"
            aria-label={text.settings}
            title={text.settings}
          />
        }
      >
        {used}
        <SettingsIcon />
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader className="pr-6">
          <DialogTitle>{text.settings}</DialogTitle>
          <DialogDescription className="leading-5">
            {text.retention}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-1 font-medium">
            <span>{text.usage}</span>
            <span>{used}</span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-foreground/10"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-brand-ink"
              style={{ width: `${(100 * bytesUsed) / (limitMb * MEBIBYTE)}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
            <span>
              {text.retained(entries.length.toLocaleString(language))}
            </span>
            <span>
              {dropped.toLocaleString(language)} {text.replaced}
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={id}>{text.limit}</Label>
            <ChoiceSelect
              id={id}
              label={text.limit}
              className="w-40"
              names={LOG_CAPACITIES.map((size) => [
                size,
                `${size} MiB${size === DEFAULT_LOG_MB ? ` (${text.defaultLimit})` : ""}`,
              ])}
              value={limit}
              onChange={setLimit}
            />
          </div>
          <div className="text-sm leading-5 text-muted-foreground">
            {estimate > 0 && (
              <p>{text.estimate(estimate.toLocaleString(language))}</p>
            )}
            <p>{text.count}</p>
          </div>
          {trimming && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-md bg-amber-500/10 p-2 text-sm text-amber-800 dark:text-amber-300"
            >
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              {text.trim}
            </p>
          )}
        </div>
        <DialogFooter className="flex-row justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {text.cancel}
          </Button>
          <Button
            disabled={limit === limitMb}
            onClick={() => {
              onApply(limit)
              setOpen(false)
            }}
          >
            {text.apply}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
