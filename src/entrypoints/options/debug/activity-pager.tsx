import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { activityLabels } from "./activity-labels"

export const PAGE_SIZE = 100

export function ActivityPager({
  page,
  total,
  onChange,
}: {
  page: number
  total: number
  onChange: (page: number) => void
}) {
  const start = page * PAGE_SIZE
  return (
    <ActivityRange
      start={start}
      end={Math.min(total, start + PAGE_SIZE)}
      total={total}
      onChange={(delta) => onChange(page + delta)}
    />
  )
}

export function ActivityRange({
  start,
  end,
  total,
  onChange,
}: {
  start: number
  end: number
  total: number
  onChange: (delta: 1 | -1) => void
}) {
  if (total <= PAGE_SIZE) return null
  const text = activityLabels()
  return (
    <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
      <Button
        size="icon-xs"
        variant="outline"
        aria-label={text.previous}
        disabled={!start}
        onClick={() => onChange(-1)}
      >
        <ChevronLeftIcon />
      </Button>
      <span>
        {start + 1}–{end} / {total}
      </span>
      <Button
        size="icon-xs"
        variant="outline"
        aria-label={text.next}
        disabled={end === total}
        onClick={() => onChange(1)}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
