import { dequal } from "dequal/lite"
import type { ProtocolRequest } from "@/background/api/debug"
import { isRecord } from "@/lib/guards"
import type { Entry } from "./use-protocol"

/** Compare the most recent matching operation, even with session events in between. */
export function previousExchange(entries: Entry[], index: number) {
  const request = entries[index]?.request
  if (!request || !("cmd" in request)) return
  return entries
    .slice(index + 1)
    .find(
      ({ request: older }) =>
        older.kind === request.kind &&
        older.cmd === request.cmd &&
        (request.kind !== "rawQuery" ||
          (older.kind === "rawQuery" && older.qid === request.qid)),
    )
}

function parameters(request: ProtocolRequest) {
  if (request.kind === "rawPost") return request.message
  const settings = {
    timeoutMs: request.timeoutMs,
    replyCmd: request.replyCmd ?? request.cmd,
  }
  if (request.kind === "rawPlain")
    return { ...settings, message: request.message }
  return { ...settings, url: request.url, body: request.body }
}

function result(entry: Entry) {
  if (entry.status === "success" && isRecord(entry.response))
    return entry.response
  if (entry.status === "error") return entry.error
  return {}
}

export type Change = { field: string; kind: "added" | "removed" | "changed" }

/** Only report field names. Never copy the values into a second part of the UI. */
function changes(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  prefix = "",
): Change[] {
  const changed: Change[] = []
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const field = prefix + key
    if (!Object.hasOwn(before, key)) changed.push({ field, kind: "added" })
    else if (!Object.hasOwn(after, key))
      changed.push({ field, kind: "removed" })
    else {
      const left = before[key]
      const right = after[key]
      if (
        !prefix &&
        (key === "body" || key === "message") &&
        isRecord(left) &&
        isRecord(right)
      )
        changed.push(...changes(left, right, `${key}.`))
      else if (!dequal(left, right)) changed.push({ field, kind: "changed" })
    }
  }
  return changed
}

export function comparison(previous: Entry, current: Entry) {
  if (!("cmd" in previous.request && "cmd" in current.request)) return null
  const request = changes(
    parameters(previous.request),
    parameters(current.request),
  )
  const response =
    previous.status === "success" && current.status === "success"
      ? changes(result(previous), result(current))
      : undefined
  if (response && current.status !== previous.status)
    response.unshift({ field: "transport.status", kind: "changed" })
  return { request, response }
}
