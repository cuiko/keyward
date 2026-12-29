import hljs from "highlight.js/lib/core"
import jsonLanguage from "highlight.js/lib/languages/json"
import { ArrowDownLeftIcon, ArrowUpRightIcon } from "lucide-react"
import { useMemo } from "react"
import { cn } from "@/lib/utils"
import { FieldHelp } from "./field-help"
import { labels } from "./messages"
import type { Entry } from "./use-protocol"
import "./json.css"

hljs.registerLanguage("json", jsonLanguage)

export function JsonCode({
  value,
  direction,
}: {
  value: unknown
  direction?: "request" | "response"
}) {
  const markup = useMemo(
    () =>
      hljs.highlight(JSON.stringify(value, null, 2), { language: "json" })
        .value,
    [value],
  )
  return (
    <code
      data-direction={direction}
      className="debug-json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: highlight.js escapes the serialized JSON.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  )
}

export function Json({
  title,
  value,
  outbound = false,
  note,
  showHelp,
}: {
  title: string
  value: unknown
  outbound?: boolean
  note?: string
  showHelp?: boolean
}) {
  const Direction = outbound ? ArrowUpRightIcon : ArrowDownLeftIcon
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
        {showHelp && (
          <FieldHelp name={labels().delivery} hint={labels().deliveryHelp} />
        )}
        {note && (
          <span className="ml-auto font-normal text-muted-foreground tabular-nums">
            {note}
          </span>
        )}
      </h3>
      <pre className="font-mono text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
        <JsonCode value={value} direction={outbound ? "request" : "response"} />
      </pre>
    </div>
  )
}

// The helper never sees the debug transport name or wait settings.
export function displayRequest(request: Entry["request"]) {
  if (!("cmd" in request)) return request
  if (request.kind === "rawQuery") {
    const { cmd, qid, url, body } = request
    return { cmd, qid, url, body }
  }
  return { cmd: request.cmd, ...request.message }
}

export function waitSettings(request: Entry["request"]) {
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

/** Preview and history show the same logical request, before session framing. */
export function RequestJson({
  request,
  title,
}: {
  request: Entry["request"]
  title: string
}) {
  const value = useMemo(() => displayRequest(request), [request])
  return (
    <Json
      title={title}
      note={requestNote(request)}
      value={value}
      showHelp={request.kind === "rawQuery"}
      outbound
    />
  )
}
