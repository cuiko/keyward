import {
  ArrowDownNarrowWideIcon,
  ArrowUpNarrowWideIcon,
  CircleAlertIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react"
import { useEffect, useRef } from "react"
import { ChoiceSelect } from "@/components/keyward/choice-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { activityLabels } from "./activity-labels"
import { FieldHelp } from "./field-help"
import type { ActivityView } from "./use-activity-view"

const channels = [
  "runtime",
  "match",
  "http",
  "apple",
  "page",
  "clipboard",
  "worker",
] as const

export function ActivityFilters({
  view,
  verbose,
  toggleVerbose,
}: {
  view: ActivityView
  verbose: boolean
  toggleVerbose: () => void
}) {
  const text = activityLabels()
  const { filter, changeFilter } = view
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        event.target instanceof HTMLInputElement ||
        document.querySelector('[role="dialog"],[role="listbox"]')
      )
        return
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
    }
    window.addEventListener("keydown", shortcut)
    return () => window.removeEventListener("keydown", shortcut)
  }, [])
  function clear() {
    changeFilter({ query: "" })
    input.current?.focus()
  }
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2.5">
      <div className="relative min-w-0 grow basis-full @min-[45rem]/log:basis-52">
        <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
        <Input
          ref={input}
          value={filter.query}
          onChange={(event) => changeFilter({ query: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              if (filter.query) clear()
              else input.current?.blur()
            }
          }}
          placeholder={text.placeholder}
          aria-label={text.search}
          autoComplete="off"
          spellCheck={false}
          className="bg-card pr-9 pl-8"
        />
        <div className="absolute inset-y-0 right-1 flex items-center">
          {filter.query ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={text.clearSearch}
              onClick={clear}
            >
              <XIcon />
            </Button>
          ) : (
            <FieldHelp name={text.search} hint={text.searchHelp} />
          )}
        </div>
      </div>
      <ChoiceSelect
        value={filter.channel}
        label={text.channel}
        onChange={(channel) => changeFilter({ channel })}
        className="min-w-32 bg-card"
        names={[
          ["all", text.all],
          ...channels.map((key) => [key, text[key]] as const),
        ]}
      />
      {(["WARN", "ERROR"] as const).map((level) => (
        <Button
          key={level}
          variant="outline"
          size="sm"
          aria-pressed={filter.severity === level}
          onClick={() =>
            changeFilter({
              severity: filter.severity === level ? undefined : level,
            })
          }
          className={
            level === "ERROR"
              ? "aria-pressed:border-destructive/25 aria-pressed:bg-destructive/10 aria-pressed:text-destructive"
              : "aria-pressed:border-amber-500/30 aria-pressed:bg-amber-500/10"
          }
        >
          {level === "ERROR" ? (
            <CircleAlertIcon className="text-destructive" />
          ) : (
            <TriangleAlertIcon className="text-amber-600 dark:text-amber-400" />
          )}
          {level === "ERROR" ? text.failures : text.warnings}{" "}
          {level === "ERROR" ? view.errors : view.warnings}
        </Button>
      ))}
      <Button
        size="sm"
        variant="outline"
        aria-pressed={verbose}
        className="aria-pressed:bg-accent aria-pressed:text-brand-ink"
        onClick={toggleVerbose}
      >
        {text.verbose}
      </Button>
      <Button size="sm" variant="outline" onClick={view.reverse}>
        {view.newestFirst ? (
          <ArrowUpNarrowWideIcon />
        ) : (
          <ArrowDownNarrowWideIcon />
        )}
        {view.newestFirst ? text.newestFirst : text.newestLast}
      </Button>
    </div>
  )
}
