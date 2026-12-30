import { localActivity, type ProtocolDetails } from "./activity-details"
import {
  ActivityLogger,
  LOG_LEVELS,
  type LogLevel,
  logLevel,
} from "./activity-log"
import { utf8 } from "./bytes"
import type { ErrorCode } from "./error-codes"
import { isRecord } from "./guards"

/** Values are counts and flags only. Never accept a request body, raw response, URL or error text. */
export const ACTIVITY_FIELDS = [
  "action",
  "hasBody",
  "isTopFrame",
  "hasUsername",
  "frames",
  "hasUrl",
  "passive",
  "withoutCodes",
  "statusOnly",
  "pageOnly",
  "paused",
  "hasQuery",
  "hasScope",
  "vaults",
  "ready",
  "locked",
  "unavailable",
  "failed",
  "matches",
  "items",
  "apple",
  "bitwarden",
  "fieldCount",
  "cmd",
  "replyCmd",
  "entries",
  "hasError",
  "queryStatus",
  "period",
  "expiresAt",
  "booleanResult",
  "hasPage",
  "matchAttempted",
  "configured",
  "excluded",
  "queried",
  "siteEnabled",
  "https",
  "customPort",
  "defaultMatch",
  "equivalentGroups",
  "cacheHit",
  "candidates",
  "unreadable",
  "domainMatches",
  "hostMatches",
  "prefixMatches",
  "exactMatches",
  "regexMatches",
  "hosts",
  "siteQuery",
  "listed",
  "invalidEntries",
  "neverSavedEntries",
  "emptyUsernames",
  "skippedHosts",
  "secondaryHostMatches",
  "differentSiteDuplicates",
  "portCollisions",
  "noAddresses",
  "disabledLogins",
  "portMismatches",
  "cachedUnreadable",
  "siteFiltered",
  "duplicates",
  "sharedRequests",
  "codeLookupFailed",
  "logins",
  "notes",
  "archived",
  "trashed",
  "tagged",
  "newestOnly",
  "hasTimeout",
  "timeoutMs",
  "headersMs",
] as const

export type ActivityStats = ProtocolDetails &
  Partial<Record<(typeof ACTIVITY_FIELDS)[number], boolean | number>>

/** Scoped to one lookup, including when providers run concurrently. */
export interface LookupTrace {
  id: number
  result: ActivityStats
}

export interface Activity {
  level?: LogLevel
  channel:
    | "runtime"
    | "match"
    | "page"
    | "apple"
    | "http"
    | "clipboard"
    | "worker"
  source: string
  operation: string
  params?: ActivityStats
  host?: string
  parentId?: number
  cmd?: number
  replyCmd?: number
  method?: string
}

interface Completion {
  status: "ok" | "error" | "cancelled"
  httpStatus?: number
  error?:
    | ErrorCode
    | "timeout"
    | "disconnected"
    | "failed"
    | "superseded"
    | "invalidResponse"
    | "http"
  result?: ActivityStats
  /** Only the extension view receives these local labels. Reports omit this field. */
  matchedLogins?: { username: string; host?: string }[]
  host?: string
}

export type LogEntry = Activity &
  Omit<Completion, "status"> & {
    id: number
    startedAt: number
    durationMs?: number
    status: Completion["status"] | "pending" | "event" | "stopped"
  }

export interface ActivityHistory {
  recording: boolean
  entries: LogEntry[]
  dropped: number
}

export interface ActivitySnapshot extends ActivityHistory {
  bytesUsed: number
  limitMb: number
  memoryOnly?: boolean
  preferencesError?: boolean
}

/** After the initial snapshot, the port sends only new or replaced rows. */
export type ActivityUpdate = ActivitySnapshot & { oldestId?: number }

export const MAX_ENTRIES = 20_000
export const MEBIBYTE = 1024 * 1024
export const DEFAULT_LOG_MB = 5
export const LOG_CAPACITIES: readonly number[] = [1, 2, DEFAULT_LOG_MB, 10, 20]
export type ActivityCommand = "start" | "stop" | "clear" | { limitMb: number }
export function isLogCapacity(value: unknown): value is number {
  return typeof value === "number" && LOG_CAPACITIES.includes(value)
}
export const ACTIVITY_PORT = "extension-activity"

/** A bounded journal in the worker. Each completion updates its own row. */
export class Diagnostics {
  private recording = false
  private threshold: LogLevel = "DEBUG"
  private until?: number
  private sequence = 0
  private dropped = 0
  private limitMb = DEFAULT_LOG_MB
  private bytesUsed = 0
  private readonly entries = new Map<
    number,
    { entry: LogEntry; bytes: number }
  >()
  private readonly listeners = new Set<() => void>()

  logger(channel: Activity["channel"], source: string) {
    return new ActivityLogger(this, channel, source)
  }

  get enabled() {
    return (
      this.recording && (this.until === undefined || Date.now() < this.until)
    )
  }

  configure(level: LogLevel, until?: number) {
    this.threshold = level
    this.until = until
  }

  private accepts(entry: LogEntry) {
    return (
      LOG_LEVELS.indexOf(logLevel(entry)) >= LOG_LEVELS.indexOf(this.threshold)
    )
  }

  get snapshot(): ActivitySnapshot {
    return {
      recording: this.enabled,
      entries: this.entries
        .values()
        .filter((row) => row.bytes > 0)
        .map((row) => row.entry)
        .toArray()
        .reverse(),
      limitMb: this.limitMb,
      bytesUsed: this.bytesUsed,
      dropped: this.dropped,
    }
  }

  restore(snapshot: ActivityHistory) {
    this.recording = snapshot.recording
    this.dropped = snapshot.dropped
    for (const entry of snapshot.entries.slice(0, MAX_ENTRIES).reverse()) {
      this.sequence = Math.max(this.sequence, entry.id)
      this.put(
        entry.status === "pending"
          ? { ...entry, status: "error", error: "interrupted" }
          : entry,
      )
    }
    this.event({
      channel: "worker",
      source: "background",
      operation: "worker.restart",
    })
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private changed() {
    for (const listener of this.listeners) {
      try {
        listener()
      } catch {
        // Losing a diagnostics subscriber must never affect the operation being observed.
        this.listeners.delete(listener)
      }
    }
  }

  setRecording(recording: boolean) {
    if (recording === this.recording) return
    this.recording = recording
    if (!recording) {
      // A stop freezes the snapshot. The original operations continue unaffected.
      for (const { entry, bytes } of this.entries.values()) {
        if (!bytes) this.entries.delete(entry.id)
        else if (entry.status === "pending")
          this.put({ ...entry, status: "stopped" })
      }
    }
    this.changed()
  }

  clear() {
    this.entries.clear()
    this.bytesUsed = 0
    this.dropped = 0
    this.changed()
  }

  setLimit(limitMb: number) {
    if (!isLogCapacity(limitMb) || limitMb === this.limitMb) return
    this.limitMb = limitMb
    this.trim()
    this.changed()
  }

  // Measure the UTF-8 JSON of each row once per revision, before session compression.
  private put(entry: LogEntry) {
    const bytes = utf8(JSON.stringify(entry)).byteLength
    this.bytesUsed += bytes - (this.entries.get(entry.id)?.bytes ?? 0)
    this.entries.set(entry.id, { entry, bytes })
    this.trim()
  }

  private trim() {
    const limit = this.limitMb * MEBIBYTE
    if (this.entries.size <= MAX_ENTRIES && this.bytesUsed <= limit) return
    for (const [id, row] of this.entries) {
      this.entries.delete(id)
      this.bytesUsed -= row.bytes
      if (row.bytes) this.dropped++
      if (this.entries.size <= MAX_ENTRIES && this.bytesUsed <= limit) break
    }
  }

  private append(activity: Activity, status: "pending" | "event") {
    const entry: LogEntry = {
      ...activity,
      status,
      id: ++this.sequence,
      startedAt: Date.now(),
    }
    // Reserve start order until the outcome determines the level. Excluded requests
    // never reach subscribers, storage or the log's byte budget.
    if (this.accepts(entry)) {
      this.put(entry)
      this.changed()
    } else if (status === "pending") {
      this.entries.set(entry.id, { entry, bytes: 0 })
      this.trim()
    }
    return entry
  }

  event(activity: Activity) {
    if (this.enabled) this.append(activity, "event")
  }

  begin(activity: Activity) {
    if (!this.enabled) return
    const entry = this.append(activity, "pending")
    const start = performance.now()
    return {
      id: entry.id,
      finish: (outcome: Completion) => {
        const row = this.entries.get(entry.id)
        if (!this.enabled || row?.entry !== entry) return
        const completed = {
          ...entry,
          ...outcome,
          durationMs: Math.round((performance.now() - start) * 100) / 100,
        }
        if (!row.bytes && !this.accepts(completed)) {
          this.entries.delete(entry.id)
          return
        }
        this.put(completed)
        this.changed()
      },
    }
  }

  async track<T>(activity: Activity, send: () => Promise<T>): Promise<T> {
    const span = this.begin(activity)
    try {
      const result = await send()
      span?.finish({
        status: "ok",
        ...summarizeReply(activity.operation, result),
      })
      return result
    } catch (error) {
      span?.finish({ status: "error", error: "failed" })
      throw error
    }
  }

  /** Project known request fields before journaling. Passwords and codes never enter a span. */
  request(
    operation: string,
    source: string,
    payload: unknown,
    senderUrl?: string,
    frameId?: number,
  ) {
    if (!this.enabled) return
    const page =
      source === "contentScript" ? localActivity.page(senderUrl) : undefined
    const params: ActivityStats = {
      ...(operation === "popup.state" && {
        pageOnly: false,
        statusOnly: false,
      }),
      ...localActivity.parameters(operation, payload),
      ...(page && { url: page.url }),
      ...(source === "contentScript" &&
        frameId !== undefined && { isTopFrame: frameId === 0 }),
    }
    if (isRecord(payload)) {
      if (typeof payload.query === "string") params.hasQuery = !!payload.query
      if (typeof payload.scope === "string") params.hasScope = !!payload.scope
      if (
        operation === "options.appleProtocol" &&
        typeof payload.timeoutMs === "number"
      )
        params.timeoutMs = payload.timeoutMs
    }
    let host = page?.host
    if (
      source === "popup" &&
      isRecord(payload) &&
      [
        "popup.pin",
        "popup.resume",
        "popup.changePassword",
        "popup.compareSite",
      ].includes(operation)
    )
      host = localActivity.host(payload.host)
    return this.begin({
      channel: "runtime",
      operation,
      source,
      params,
      ...(host ? { host } : {}),
    })
  }
}

/** A whitelist of numeric aggregates, shared by the popup reply and provider lookup. */
export function summarizeVaults(views: readonly unknown[]): ActivityStats {
  let includesContents = false
  let ready = 0,
    locked = 0,
    unavailable = 0,
    failed = 0,
    logins = 0,
    notes = 0,
    archived = 0,
    trashed = 0,
    apple = 0,
    bitwarden = 0
  for (const view of views) {
    if (!isRecord(view)) continue
    if ("notes" in view || "archived" in view || "trashed" in view)
      includesContents = true
    if (view.status === "ready") ready++
    if (view.status === "locked") locked++
    if (view.status === "unavailable") unavailable++
    if (view.error || view.errorCode) failed++
    const loginCount = Array.isArray(view.logins) ? view.logins.length : 0
    const noteCount = Array.isArray(view.notes) ? view.notes.length : 0
    const count = loginCount + noteCount
    logins += loginCount
    notes += noteCount
    if (Array.isArray(view.archived)) archived += view.archived.length
    if (Array.isArray(view.trashed)) trashed += view.trashed.length
    if (view.kind === "apple") apple += count
    if (view.kind === "bitwarden") bitwarden += count
  }
  return {
    vaults: views.length,
    ready,
    locked,
    unavailable,
    failed,
    matches: logins + notes,
    ...(includesContents && { logins, notes, archived, trashed }),
    apple,
    bitwarden,
  }
}

/** Describe the result at the boundary. Never attach the result itself to the journal. */
export function summarizeReply(
  operation: string,
  value: unknown,
  fields?: Record<string, unknown>,
): Pick<Completion, "host" | "result"> {
  if (
    operation === "popup.state" &&
    isRecord(value) &&
    Array.isArray(value.vaults)
  ) {
    const page = isRecord(value.page) ? value.page : null
    const address = localActivity.page(page?.url)
    const host = address?.host ?? localActivity.host(page?.host)
    return {
      ...(host && { host }),
      result: {
        ...(address && { url: address.url }),
        ...summarizeVaults(value.vaults),
        hasPage: page !== null,
        matchAttempted:
          page !== null && !fields?.pageOnly && !fields?.statusOnly,
        paused: page?.paused === true,
      },
    }
  }
  if (
    operation === "menu.state" &&
    isRecord(value) &&
    Array.isArray(value.vaults)
  ) {
    const host = localActivity.host(value.host)
    return {
      ...(host && { host }),
      result: {
        ...localActivity.project(value),
        ...summarizeVaults(value.vaults),
      },
    }
  }
  if (Array.isArray(value)) {
    if (operation === "bitwarden.accounts") {
      const ready = value.filter(
        (account) => isRecord(account) && account.unlocked === true,
      ).length
      return {
        result: { vaults: value.length, ready, locked: value.length - ready },
      }
    }
    if (operation === "popup.search") return { result: summarizeVaults(value) }
    if (operation === "popup.allItems") {
      const { matches, ...counts } = summarizeVaults(value)
      return { result: { ...counts, items: matches } }
    }
    return { result: { items: value.length } }
  }
  if (typeof value === "boolean") return { result: { booleanResult: value } }
  const result = localActivity.reply(operation, value)
  if (operation === "generator.host") {
    const host = localActivity.host(value)
    return { ...(host && { host }), result }
  }
  if (
    isRecord(value) &&
    [
      "popup.httpAuth",
      "popup.codeSetup",
      "prompt.state",
      "popup.pageLink",
    ].includes(operation)
  ) {
    const host = localActivity.host(
      operation === "popup.pageLink" ? value.pageHost : value.host,
    )
    return { ...(host && { host }), result }
  }
  return { result }
}

export const diagnostics = /* @__PURE__ */ new Diagnostics()
