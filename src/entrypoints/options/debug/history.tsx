import hljs from "highlight.js/lib/core"
import jsonLanguage from "highlight.js/lib/languages/json"
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  EyeIcon,
  HistoryIcon,
  Trash2Icon,
} from "lucide-react"
import {
  memo,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { ProtocolRequest } from "@/background/api/debug"
import { notifyError } from "@/components/keyward/notify"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  COPIED_FEEDBACK_MS,
  useTransientValue,
} from "@/hooks/use-transient-value"
import { isRecord } from "@/lib/guards"
import { QueryStatus } from "@/lib/providers/apple/protocol"
import { cn } from "@/lib/utils"
import { Card } from "../parts"
import { Compare } from "./compare"
import { previousExchange } from "./comparison"
import { labels } from "./messages"
import { templates } from "./request"
import type { Entry, Protocol } from "./use-protocol"
import "./json.css"

hljs.registerLanguage("json", jsonLanguage)

function Json({
  title,
  value,
  outbound = false,
  note,
}: {
  title: string
  value: unknown
  outbound?: boolean
  note?: string
}) {
  const Direction = outbound ? ArrowUpRightIcon : ArrowDownLeftIcon
  const markup = useMemo(
    () =>
      hljs.highlight(JSON.stringify(value, null, 2), { language: "json" })
        .value,
    [value],
  )
  return (
    <div className={cn("min-w-0 px-4 py-3", !outbound && "bg-card")}>
      <h3 className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        <Direction
          className={cn(
            "size-3.5",
            outbound ? "text-brand-ink" : "text-sky-700 dark:text-sky-300",
          )}
        />
        {title}
        {note && (
          <span className="ml-auto font-normal text-muted-foreground tabular-nums">
            {note}
          </span>
        )}
      </h3>
      <pre className="font-mono text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
        <code
          data-direction={outbound ? "request" : "response"}
          className="debug-json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: highlight.js escapes the serialized JSON.
          dangerouslySetInnerHTML={{ __html: markup }}
        />
      </pre>
    </div>
  )
}

const statusColors = {
  running: "text-brand-ink",
  sent: "text-success",
  success: "text-success",
  cancelled: "text-muted-foreground",
  error: "text-destructive",
}

function summary(entry: Entry) {
  const { request } = entry
  const time = new Date(entry.startedAt).toTimeString().slice(0, 8)
  const transport = labels()[request.kind]
  if (!("cmd" in request)) return { title: transport, detail: time }
  const method =
    request.kind === "rawQuery"
      ? request.qid
      : templates[request.kind].find((item) => item.cmd === request.cmd)?.name
  const site = request.kind === "rawQuery" ? request.url : undefined
  return {
    title: method ? `${request.cmd} · ${method}` : `cmd ${request.cmd}`,
    detail: [time, transport, site].filter(Boolean).join(" · "),
  }
}

// Keep the raw status and its meaning separate from transport success.
function responseTitle(entry: Entry) {
  const text = labels()
  if (entry.status !== "success" || !isRecord(entry.response))
    return text.response
  const code = entry.response.STATUS
  if (typeof code !== "number") return text.response
  const title = `${text.response} · STATUS ${code}`
  if (entry.request.kind !== "rawQuery") return title
  if (code === QueryStatus.NoResults) return `${title} · ${text.noResults}`
  if (code === QueryStatus.InvalidSession)
    return `${title} · ${text.invalidSession}`
  return title
}

// The helper never sees the debug transport name or wait settings.
function displayRequest(request: Entry["request"]) {
  if (!("cmd" in request)) return request
  if (request.kind === "rawQuery") {
    const { cmd, qid, url, body } = request
    return { cmd, qid, url, body }
  }
  return { cmd: request.cmd, ...request.message }
}

function waitSettings(request: Entry["request"]) {
  if (!("timeoutMs" in request)) return undefined
  return {
    timeoutMs: request.timeoutMs,
    replyCmd: request.replyCmd ?? request.cmd,
  }
}

function requestNote(request: Entry["request"]) {
  const wait = waitSettings(request)
  if (!wait) return
  const text = labels()
  return [
    request.kind === "rawQuery" && text.beforeEncryption,
    `${text.replyLabel} ${wait.replyCmd}`,
    `${text.timeoutLabel} ${wait.timeoutMs} ms`,
  ]
    .filter(Boolean)
    .join(" · ")
}

const LogEntry = memo(function LogEntryView({
  entry,
  latest,
  previous,
}: {
  entry: Entry
  latest: boolean
  previous?: Entry
}) {
  const text = labels()
  const { request, status, durationMs } = entry
  const displayedRequest = displayRequest(request)
  const [expandedByUser, setExpanded] = useState<boolean>()
  const expanded = expandedByUser ?? latest
  const [copied, showCopied] = useTransientValue<true>(COPIED_FEEDBACK_MS)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          { ...entry, request: displayedRequest, wait: waitSettings(request) },
          null,
          2,
        ),
      )
      showCopied(true)
    } catch (error) {
      notifyError(error)
    }
  }
  const { title, detail } = summary(entry)
  const copyLabel = copied ? text.copied : text.copy
  return (
    <Collapsible
      open={expanded}
      onOpenChange={setExpanded}
      className={cn("border-b last:border-0", expanded && "bg-muted/25")}
    >
      <div className="flex min-w-0 items-center gap-1 pr-2">
        <CollapsibleTrigger className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <ChevronRightIcon
            className={cn(
              "size-4 shrink-0 text-muted-foreground",
              expanded && "rotate-90",
            )}
          />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">
            #{entry.sequence}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate font-medium" title={title}>
              {title}
            </span>
            <span
              className="truncate text-xs text-muted-foreground tabular-nums"
              title={detail}
            >
              {detail}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
            <span
              role="status"
              className={cn("font-medium", statusColors[status])}
            >
              {text[status]}
            </span>
            {durationMs !== undefined && (
              <span className="text-muted-foreground tabular-nums">
                {durationMs} ms
              </span>
            )}
          </span>
        </CollapsibleTrigger>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={status === "running"}
          aria-label={copyLabel}
          title={copied ? copyLabel : text.sensitive}
          onClick={() => void copy()}
        >
          {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
        </Button>
      </div>
      <CollapsibleContent>
        <div className="divide-y border-t bg-canvas/60">
          {previous && status !== "running" && (
            <Compare key={previous.id} previous={previous} entry={entry} />
          )}
          {request.kind === "rawPost" && (
            <Json
              title={text.request}
              value={displayedRequest}
              note={requestNote(request)}
              outbound
            />
          )}
          {entry.status === "running" && (
            <p className="px-4 py-3 text-xs text-muted-foreground">
              {"cmd" in request && request.kind !== "rawPost"
                ? text.runningHint
                : text.running}
            </p>
          )}
          {entry.status === "success" && (
            <Json title={responseTitle(entry)} value={entry.response} />
          )}
          {entry.status === "error" && (
            <Json title={text.error} value={entry.error} />
          )}
          {entry.status === "cancelled" && (
            <p className="px-4 py-3 text-xs text-muted-foreground">
              {text.cancelledHint}
            </p>
          )}
          {entry.status === "sent" && (
            <p className="px-4 py-3 text-xs text-muted-foreground">
              {text.postHint}
            </p>
          )}
          {request.kind !== "rawPost" && (
            <Json
              title={text.request}
              value={displayedRequest}
              note={requestNote(request)}
              outbound
            />
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
})

export function History({
  entries,
  clear,
  pending,
  titleRef,
  preview,
  previewing,
  onTogglePreview,
}: Protocol & {
  titleRef: RefObject<HTMLHeadingElement | null>
  preview: ProtocolRequest | null
  previewing: boolean
  onTogglePreview: () => void
}) {
  const text = labels()
  const recentId = entries[0]?.id
  const HeadingIcon = previewing ? EyeIcon : HistoryIcon
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (recentId || previewing) list.current?.scrollTo(0, 0)
  }, [recentId, previewing])
  return (
    <Card className="flex min-w-0 flex-col @min-[54rem]/page:max-h-[max(14rem,calc(100svh-8rem))]">
      <div className="flex min-h-[58px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="flex scroll-mt-8 items-center gap-2 text-base font-semibold outline-none"
        >
          <HeadingIcon className="size-4 text-brand-ink" />
          {previewing ? text.previewTitle : text.history}
          {!previewing && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {entries.length}
            </span>
          )}
        </h2>
        <div className="flex items-center gap-1">
          {recentId && (
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={previewing}
              onClick={onTogglePreview}
              className="aria-pressed:bg-accent aria-pressed:text-brand-ink"
            >
              {previewing ? <HistoryIcon /> : <EyeIcon />}
              {previewing ? text.history : text.preview}
            </Button>
          )}
          {!previewing && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!!pending}
              onClick={clear}
            >
              <Trash2Icon />
              {text.clear}
            </Button>
          )}
        </div>
      </div>
      <div
        ref={list}
        className="max-h-[max(26rem,calc(100svh-16rem))] min-h-0 flex-1 overflow-y-auto @min-[54rem]/page:max-h-none"
      >
        {previewing && (
          <section
            className="flex flex-col gap-3 p-4"
            aria-label={text.previewTitle}
          >
            {preview ? (
              <div className="rounded-lg border bg-canvas/60">
                <Json
                  title={text[preview.kind]}
                  note={requestNote(preview)}
                  value={displayRequest(preview)}
                  outbound
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {text.invalidPreview}
              </p>
            )}
            <p className="text-xs leading-5 text-muted-foreground">
              {!entries.length && <span>{text.empty} · </span>}
              {text.previewNote}
            </p>
          </section>
        )}
        <div hidden={previewing}>
          {entries.map((entry, index) => (
            <LogEntry
              key={entry.id}
              entry={entry}
              latest={index === 0}
              previous={previousExchange(entries, index)}
            />
          ))}
        </div>
      </div>
    </Card>
  )
}
