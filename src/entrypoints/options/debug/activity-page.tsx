import {
  ActivityIcon,
  ArrowDownToLineIcon,
  ArrowLeftIcon,
  ArrowUpToLineIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  PauseIcon,
  PlayIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  SquareIcon,
  Trash2Icon,
} from "lucide-react"
import { useEffect, useState } from "react"
import { notify, notifyError } from "@/components/keyward/notify"
import { Button } from "@/components/ui/button"
import { currentLanguage } from "@/lib/i18n"
import { activityTitle } from "../navigation"
import { Card, PageHeader } from "../parts"
import { downloadActivity } from "./activity-download"
import { ActivityFilters } from "./activity-filter"
import { activityLabels } from "./activity-labels"
import { ActivityRange } from "./activity-pager"
import { ActivityPreview } from "./activity-preview"
import { activityReport, activityText, prepareReport } from "./activity-report"
import { ActivityRow } from "./activity-row"
import { ActivitySettings } from "./activity-settings"
import { useActivity } from "./use-activity"
import { type ActivityView, useActivityView } from "./use-activity-view"

function ScrollControls({
  view,
  recording,
}: {
  view: ActivityView
  recording: boolean
}) {
  const text = activityLabels()
  const { paused, arrived, updated, showLatest } = view
  const changes = [
    arrived > 0 && text.newRows(arrived),
    updated > 0 && text.changes(updated),
  ]
    .filter(Boolean)
    .join(" · ")
  const LatestIcon = view.newestFirst ? ArrowUpToLineIcon : ArrowDownToLineIcon
  return (
    <div className="flex items-center gap-1">
      {recording && (
        <Button
          size="sm"
          variant={paused ? "default" : "outline"}
          onClick={paused ? view.resume : view.pause}
          disabled={!view.entries.length}
          aria-label={paused ? text.resume : text.pause}
          title={paused ? text.resume : text.pauseHint}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
          <span className="@max-[66rem]/log:sr-only">
            {paused ? text.resume : text.pause}
          </span>
        </Button>
      )}
      {showLatest && (
        <Button
          size="sm"
          variant="ghost"
          onClick={view.resume}
          title={text.follow}
          aria-label={text.follow}
          className="text-brand-ink tabular-nums"
        >
          <LatestIcon />
          {changes || text.follow}
        </Button>
      )}
      {paused && changes && (
        <span
          role="status"
          className="px-1 text-xs font-medium text-brand-ink tabular-nums"
        >
          {changes}
        </span>
      )}
    </div>
  )
}

export default function ActivityPage() {
  const text = activityLabels()
  const { snapshot, send, disconnected, reconnect } = useActivity()
  const view = useActivityView(snapshot)
  const { matches, entries } = view
  const [verbose, setVerbose] = useState(false)
  const [preview, setPreview] = useState<{
    report: ReturnType<typeof prepareReport>
    limitMb: number
  }>()
  const recording = snapshot?.recording ?? false
  const version = browser.runtime.getManifest().version
  const context = {
    total: entries.length,
    dropped: view.dropped,
    paused: view.frozen,
    memoryOnly: !!snapshot?.memoryOnly,
  }
  useEffect(() => {
    if (
      !snapshot?.entries.length ||
      (preview && snapshot.limitMb < preview.limitMb)
    )
      setPreview(undefined)
  }, [snapshot?.entries.length, snapshot?.limitMb, preview])
  async function copy(content: string) {
    try {
      await navigator.clipboard.writeText(content)
      notify(text.copied, "success")
    } catch (error) {
      notifyError(error)
    }
  }
  return (
    <div className="@container/log flex min-w-0 flex-col gap-5">
      <PageHeader title={activityTitle()} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">{text.title}</h2>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {matches.length}
              {matches.length !== entries.length && ` / ${entries.length}`}
            </span>
            {disconnected ? (
              <>
                <span role="status" className="text-sm text-muted-foreground">
                  {text.disconnected}
                </span>
                <Button size="sm" variant="outline" onClick={reconnect}>
                  {text.reconnect}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant={recording ? "destructive" : "outline"}
                aria-pressed={recording}
                title={recording ? text.stop : text.start}
                disabled={!snapshot}
                onClick={() => send(recording ? "stop" : "start")}
              >
                {recording ? (
                  <SquareIcon className="size-2.5 fill-current" />
                ) : (
                  <CircleIcon className="size-2.5 fill-current text-destructive" />
                )}
                <span className="@max-[27rem]/log:sr-only">
                  {recording ? text.stop : text.start}
                </span>
              </Button>
            )}
            {!disconnected && (recording || view.showLatest) && (
              <ScrollControls view={view} recording={recording} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={!entries.length || disconnected}
              onClick={() => {
                send("clear")
                view.reset()
              }}
              aria-label={text.clear}
              title={text.clear}
            >
              <Trash2Icon />
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!matches.length || disconnected}
              title={text.preview}
              onClick={() => {
                if (snapshot)
                  setPreview({
                    report: prepareReport(matches, version, context),
                    limitMb: snapshot.limitMb,
                  })
              }}
            >
              <EyeIcon />
              <span className="@max-[60rem]/log:sr-only">{text.preview}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!matches.length || disconnected}
              onClick={() =>
                void copy(activityText(matches, version, currentLanguage()))
              }
              title={text.copyText}
            >
              <ScrollTextIcon />
              <span className="@max-[48rem]/log:sr-only">{text.copyText}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!matches.length || disconnected}
              onClick={() =>
                downloadActivity(
                  prepareReport(matches, version, context),
                  "text",
                )
              }
            >
              <DownloadIcon />
              {text.download}
            </Button>
            <Button
              size="sm"
              disabled={!matches.length || disconnected}
              onClick={() =>
                void copy(activityReport(matches, version, context))
              }
              title={text.copy}
            >
              <CopyIcon />
              <span className="@max-[30rem]/log:sr-only">{text.copy}</span>
            </Button>
          </div>
        </div>
        <ActivityFilters
          view={view}
          verbose={verbose}
          toggleVerbose={() => setVerbose(!verbose)}
        />
        {(view.canReset ||
          view.range.pages > 1 ||
          snapshot?.memoryOnly ||
          snapshot?.preferencesError) && (
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-xs">
            {view.inChain && (
              <Button size="xs" variant="ghost" onClick={view.back}>
                <ArrowLeftIcon />
                {text.back}
              </Button>
            )}
            {view.canReset && !!matches.length && (
              <Button size="xs" variant="ghost" onClick={view.reset}>
                {text.reset}
              </Button>
            )}
            {snapshot?.preferencesError && (
              <span role="status" className="text-destructive">
                {text.preferencesError}
              </span>
            )}
            {snapshot?.memoryOnly && (
              <span role="status" className="text-destructive">
                {text.memoryOnly}
              </span>
            )}
            <div className="ml-auto">
              <ActivityRange
                {...view.range}
                total={matches.length}
                onChange={view.page}
              />
            </div>
          </div>
        )}
        {matches.length ? (
          <section
            ref={view.viewport}
            aria-label={text.title}
            className="max-h-[max(20rem,calc(100svh-21rem))] overflow-auto bg-card py-1.5 [overflow-anchor:none] [scrollbar-gutter:stable]"
          >
            <div>
              {view.visible.map((entry) => (
                <ActivityRow
                  key={entry.id}
                  entry={entry}
                  verbose={verbose}
                  finding={view.finding(entry)}
                  chain={entry.id === view.selected ? view.chain : undefined}
                  inChain={view.inChain}
                  previous={
                    entry.id === view.selected ? view.previous : undefined
                  }
                  copyRow={() =>
                    void copy(activityText([entry], version, currentLanguage()))
                  }
                  showRelated={view.related}
                  expanded={entry.id === view.selected}
                  newestFirst={view.newestFirst}
                  toggle={() => view.toggle(entry.id)}
                />
              ))}
            </div>
          </section>
        ) : (
          <div className="flex min-h-72 flex-col items-center justify-center gap-3 px-5 py-9 text-center">
            <div className="rounded-2xl bg-muted p-3 text-muted-foreground">
              <ActivityIcon className="size-6" />
            </div>
            {entries.length ? (
              <>
                <h3 className="font-medium">{text.noMatches}</h3>
                <Button size="sm" variant="outline" onClick={view.reset}>
                  {text.reset}
                </Button>
              </>
            ) : (
              <>
                <h3 className="text-base font-medium">
                  {recording ? text.waiting : text.empty}
                </h3>
                <p className="max-w-sm text-sm leading-6 text-muted-foreground">
                  {recording ? text.waitingHint : text.instruction}
                </p>
              </>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-muted/20 px-4 py-2.5 text-xs leading-5 text-muted-foreground">
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-2">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0" />
            {text.privacy}
          </div>
          {snapshot && (
            <ActivitySettings
              key={snapshot.limitMb}
              snapshot={snapshot}
              onApply={(limitMb) => send({ limitMb })}
            />
          )}
        </div>
      </Card>
      <ActivityPreview
        report={preview?.report}
        onClose={() => setPreview(undefined)}
        copy={copy}
      />
    </div>
  )
}
