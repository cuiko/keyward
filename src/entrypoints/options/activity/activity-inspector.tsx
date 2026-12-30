import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BracesIcon,
  ChevronUpIcon,
  CopyIcon,
  GitBranchIcon,
  GitCompareArrowsIcon,
  ListTreeIcon,
} from "lucide-react"
import { matchNames } from "@/components/keyward/match-names"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { LogEntry } from "@/lib/diagnostics"
import { cn } from "@/lib/utils"
import { FieldHelp } from "../field-help"
import { JsonCode } from "../json-code"
import { ActivityCompare } from "./activity-compare"
import { activityFieldHelp, activityLabels } from "./activity-labels"
import { activityTime, logLevel } from "./activity-lines"

function definedFields(values: Record<string, unknown>) {
  return Object.entries(values).filter(([, value]) => value !== undefined)
}

/** Use the same fields for the row's disclosure and the inspector's layout. */
export function activityFields(entry: LogEntry, chain?: readonly LogEntry[]) {
  const { result, matchedLogins } = entry
  const count = result?.matches
  const extra = {
    ...(typeof result?.defaultMatch === "number" && {
      defaultMatchName: matchNames().find(
        ([type]) => type === result.defaultMatch,
      )?.[1],
    }),
    ...(matchedLogins &&
      typeof count === "number" &&
      count > matchedLogins.length && {
        omitted: count - matchedLogins.length,
      }),
  }
  const isEvent = entry.status === "event"
  const search = entry.operation === "vault.search"
  const parent = search
    ? chain?.find((item) => item.id === entry.parentId)
    : undefined
  const response = { ...entry.result }
  const request = {
    ...(!entry.params?.url &&
      !entry.params?.origin &&
      !response.url && { host: entry.host }),
    method: entry.method,
    cmd: entry.cmd,
    ...entry.params,
    ...(isEvent && response),
    ...(search && {
      query: parent?.params?.query,
      scope: parent?.params?.scope,
      siteQuery: response.siteQuery,
      url: response.url,
    }),
  }
  if (search) {
    delete response.url
    delete response.siteQuery
  }
  const inputs = definedFields(request)
  const outputs = isEvent
    ? []
    : definedFields({
        httpStatus: entry.httpStatus,
        replyCmd: entry.replyCmd,
        error: entry.error,
        ...response,
        matchedLogins: entry.matchedLogins,
        ...extra,
      })
  return {
    request: inputs,
    response: outputs,
    extra,
    hasFields: inputs.length > 0 || outputs.length > 0,
  }
}

function Fields({
  title,
  note,
  items,
  outbound = false,
}: {
  title: string
  note: string
  items: [string, unknown][]
  outbound?: boolean
}) {
  const Direction = outbound ? ArrowUpRightIcon : ArrowDownLeftIcon
  const compact = items.length >= 8
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs">
        <Direction
          className={cn(
            "size-3.5",
            outbound ? "text-brand-ink" : "text-sky-700 dark:text-sky-300",
          )}
        />
        <h4 className="font-semibold">{title}</h4>
        <span className="ml-auto font-mono font-normal text-muted-foreground">
          {note}
        </span>
      </div>
      <dl
        className={cn(
          "grid grid-cols-1 gap-x-5 font-mono text-xs leading-5 [overflow-wrap:anywhere]",
          compact && "@min-[54rem]/log:grid-cols-2",
        )}
      >
        {items.map(([key, value]) => {
          const hint = value ? activityFieldHelp(key) : undefined
          return (
            <div
              key={key}
              className={cn(
                "grid min-w-0 grid-cols-[min(45%,8rem)_minmax(0,1fr)] items-baseline gap-x-2",
                compact && "@min-[54rem]/log:grid-cols-[minmax(0,1fr)_auto]",
                (typeof value === "object" || typeof value === "string") &&
                  "col-span-full @min-[54rem]/log:grid-cols-[min(45%,8rem)_minmax(0,1fr)]",
              )}
            >
              <dt
                className={cn(
                  "flex min-w-0 items-center text-muted-foreground",
                  hint && "font-semibold text-brand-ink",
                )}
              >
                <span>{key}</span>
                {hint && <FieldHelp name={key} hint={hint} />}
              </dt>
              <dd className="whitespace-pre-wrap">
                {key === "matchedLogins" &&
                Array.isArray(value) &&
                value.length ? (
                  value.map(({ username, host }, index) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: Immutable reply, duplicate usernames and sites are significant.
                      key={index}
                      className="flex flex-wrap gap-x-2"
                    >
                      <JsonCode value={username} />
                      <span className="text-muted-foreground">{host}</span>
                    </div>
                  ))
                ) : (
                  <JsonCode value={value} />
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

export interface InspectorProps {
  entry: LogEntry
  chain?: readonly LogEntry[]
  inChain: boolean
  previous?: LogEntry
  finding?: LogEntry
  copyRow: () => void
  showRelated: (id: number, select?: number) => void
  toggle: () => void
}

export function ActivityInspector({
  fields,
  entry,
  chain,
  inChain,
  previous,
  finding,
  copyRow,
  showRelated,
  toggle,
}: InspectorProps & { fields: ReturnType<typeof activityFields> }) {
  const text = activityLabels()
  const isEvent = entry.status === "event"
  const trigger = "px-2 text-xs [&_svg]:size-3.5"
  const { request, response, extra, hasFields } = fields
  const warning = logLevel(entry) === "WARN" && entry.status === "ok"
  const json = (
    <pre className="px-4 py-3 font-mono text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
      <JsonCode
        value={{
          ...entry,
          startedAt: new Date(entry.startedAt).toISOString(),
          ...extra,
        }}
      />
    </pre>
  )
  if (!hasFields && !previous && (inChain || !chain?.length))
    return (
      <section aria-label={text.details} className="bg-muted/25">
        {json}
      </section>
    )

  return (
    <section aria-label={text.details} className="min-w-0 border-b bg-muted/25">
      <Tabs
        defaultValue={hasFields ? "fields" : "json"}
        className="gap-0"
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            !event.defaultPrevented &&
            !event.currentTarget.querySelector('[aria-expanded="true"]')
          ) {
            event.preventDefault()
            toggle()
          }
        }}
      >
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-1 border-y bg-card px-3 py-1.5">
          <TabsList aria-label={text.details} className="h-7">
            {hasFields && (
              <TabsTrigger className={trigger} value="fields">
                <ListTreeIcon />
                {text.fields}
              </TabsTrigger>
            )}
            <TabsTrigger className={trigger} value="json">
              <BracesIcon />
              JSON
            </TabsTrigger>
            {previous && (
              <TabsTrigger
                className={trigger}
                value="compare"
                aria-label={`${text.compare} #${previous.id}`}
              >
                <GitCompareArrowsIcon />
                <span className="@max-[32rem]/log:hidden">{text.compare}</span>#
                {previous.id}
              </TabsTrigger>
            )}
          </TabsList>
          <div className="ml-auto flex items-center gap-1 text-muted-foreground">
            {!inChain && chain?.[0] && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => showRelated(entry.id, finding?.id)}
                aria-label={`${text.related} #${chain[0].id}`}
                title={text.related}
              >
                <GitBranchIcon />
                <span className="@max-[42rem]/log:hidden">{text.related}</span>#
                {chain[0].id}
              </Button>
            )}
            <Button
              size="xs"
              variant="ghost"
              onClick={copyRow}
              title={text.copyRow}
              aria-label={text.copyRow}
            >
              <CopyIcon />
              <span className="@max-[42rem]/log:hidden">{text.copyRow}</span>
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={toggle}
              aria-label={text.collapse}
              title={text.collapse}
            >
              <ChevronUpIcon />
            </Button>
          </div>
        </div>
        {hasFields && (
          <TabsContent value="fields">
            <div
              className={cn(
                "grid min-w-0 divide-y",
                request.length > 0 &&
                  response.length > 0 &&
                  "@min-[42rem]/log:grid-cols-2 @min-[42rem]/log:divide-x @min-[42rem]/log:divide-y-0",
              )}
            >
              {request.length > 0 && (
                <Fields
                  title={isEvent ? text.event : text.request}
                  note={activityTime(entry.startedAt)}
                  outbound
                  items={request}
                />
              )}
              {response.length > 0 && (
                <Fields
                  title={text.response}
                  note={warning ? text.withWarnings : text[entry.status]}
                  items={response}
                />
              )}
            </div>
          </TabsContent>
        )}
        <TabsContent value="json">{json}</TabsContent>
        {previous && (
          <TabsContent value="compare">
            <ActivityCompare previous={previous} entry={entry} />
          </TabsContent>
        )}
      </Tabs>
    </section>
  )
}
