import type { ProtocolRequest } from "@/background/api/debug"
import { isRecord } from "@/lib/guards"
import { Action, Cmd, QUERY_IDS } from "@/lib/providers/apple/protocol"
import { labels } from "./messages"

export type Transport = ProtocolRequest["kind"]
export type Draft = {
  kind: Transport
  cmd: string
  qid: string
  url: string
  json: string
  replyCmd: string
  timeoutMs: string
}

export type FormFieldType = "string" | "number" | "boolean" | "null" | "json"

export type FormField = {
  key: string
  type: FormFieldType
  value: string
  suggestion?: { key: string; value: string }
}

const host = "example.test"
const codeListing = {
  TYPE: "oneTimeCodes",
  frameURLs: [`https://${host}/login`],
}
export const templates = {
  rawQuery: [
    {
      cmd: Cmd.GetLoginNamesForUrl,
      url: host,
      body: { ACT: Action.GhostSearch, URL: host },
    },
    {
      cmd: Cmd.GetPasswordForLoginName,
      url: host,
      body: { ACT: Action.Search, URL: host, USR: "" },
    },
    {
      cmd: Cmd.SetPasswordForLoginNameAndUrl,
      replyCmd: Cmd.GetLoginNamesForUrl,
      timeoutMs: 600_000,
      body: {
        ACT: Action.MaybeAdd,
        URL: "",
        USR: "",
        PWD: "",
        NURL: host,
        NUSR: "",
        NPWD: "",
      },
    },
    {
      cmd: Cmd.GetOneTimeCodes,
      body: { ACT: Action.GhostSearch, ...codeListing },
    },
    {
      cmd: Cmd.DidFillOneTimeCode,
      body: { ACT: Action.Search, ...codeListing },
      optionalField: { key: "username", value: "" },
    },
  ].map((item) => ({ ...item, name: QUERY_IDS[item.cmd] })),
  rawPlain: [
    {
      cmd: Cmd.SiteStatus,
      name: "CmdSetIconNTitle",
      body: { payload: JSON.stringify({ TID: "CmdSetIconNTitle", URL: host }) },
    },
    { cmd: Cmd.Hello, name: "Hello", body: {} },
  ],
  rawPost: [
    {
      cmd: Cmd.LaunchPasswordsApp,
      name: "LaunchPasswordsApp",
      body: {},
      optionalField: { key: "searchQueryURL", value: `https://${host}` },
    },
  ],
}

export interface Method {
  kind: Transport
  cmd: number
  name: string
  body: Record<string, unknown>
  optionalField?: FormField["suggestion"]
  url?: string
  replyCmd?: number
  timeoutMs?: number
}

export const methods: Method[] = (
  ["rawQuery", "rawPlain", "rawPost"] as const
).flatMap((kind) => templates[kind].map((item) => ({ ...item, kind })))

export function methodFor(kind: Transport, cmd: string) {
  return methods.find((item) => item.kind === kind && String(item.cmd) === cmd)
}

export function formDefaults(json: string, optional?: FormField["suggestion"]) {
  const fields = formFieldsOf(json)
  if (!optional) return fields
  const found = fields.find(({ key }) => key === optional.key)
  if (found) {
    // Preserve an explicitly supplied empty string through a JSON → form → JSON round trip.
    if (found.type === "string" && found.value) found.suggestion = optional
  } else {
    fields.push({
      key: optional.key,
      type: "string",
      value: "",
      suggestion: optional,
    })
  }
  return fields
}

export function draftFor(
  kind: Transport,
  cmd = String(templates[kind][0]?.cmd),
): Draft {
  const method = methodFor(kind, cmd)
  return {
    kind,
    cmd,
    qid: kind === "rawQuery" ? (method?.name ?? "") : "",
    url: method?.url ?? "",
    replyCmd: String(method?.replyCmd ?? ""),
    timeoutMs: String(method?.timeoutMs ?? 15000),
    json: JSON.stringify(method?.body ?? {}, null, 2),
  }
}

function integer(value: string) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
}

export class DraftError extends Error {
  constructor(
    readonly input: keyof Draft,
    message: string,
  ) {
    super(message)
  }
}

export function parseBody(text: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new DraftError("json", labels().invalidJson)
  }
  if (!isRecord(value)) throw new DraftError("json", labels().objectRequired)
  return value
}

export function formFieldsOf(text: string): FormField[] {
  const body = parseBody(text)
  return Object.entries(body).map(([key, value]) => {
    // An unnamed row represents a new field. Keep such keys in the JSON editor.
    if (!key.trim()) throw new DraftError("json", labels().emptyKey)
    if (value === null) return { key, type: "null", value: "" }
    if (typeof value === "string") return { key, type: "string", value }
    if (typeof value === "number")
      return { key, type: "number", value: String(value) }
    if (typeof value === "boolean")
      return { key, type: "boolean", value: String(value) }
    return { key, type: "json", value: JSON.stringify(value, null, 2) }
  })
}

export class FormFieldError extends Error {
  constructor(
    readonly index: number,
    readonly input: "key" | "value",
    message: string,
  ) {
    super(message)
  }
}

export function bodyFromFormFields(
  fields: readonly FormField[],
): Record<string, unknown> {
  const text = labels()
  const body: Record<string, unknown> = Object.create(null)
  const seen = new Set<string>()
  for (const [index, field] of fields.entries()) {
    const { key, value } = field
    if (!key.trim()) {
      if (!key && !value && field.type === "string") continue
      throw new FormFieldError(index, "key", text.emptyKey)
    }
    if (seen.has(key)) throw new FormFieldError(index, "key", text.duplicateKey)
    seen.add(key)
    if (
      field.suggestion?.key === key &&
      field.type === "string" &&
      value === ""
    )
      continue
    switch (field.type) {
      case "string":
        body[key] = value
        break
      case "number": {
        const number = Number(value)
        if (!value.trim() || !Number.isFinite(number))
          throw new FormFieldError(index, "value", text.invalidNumber)
        body[key] = number
        break
      }
      case "boolean":
        if (value !== "true" && value !== "false")
          throw new FormFieldError(index, "value", text.invalidValue)
        body[key] = value === "true"
        break
      case "null":
        body[key] = null
        break
      case "json":
        try {
          body[key] = JSON.parse(value)
        } catch {
          throw new FormFieldError(index, "value", text.invalidJson)
        }
        break
    }
  }
  return body
}

/** Validate the transport fields only. Payload contents belong to the helper. */
export function toRequest(draft: Draft): ProtocolRequest {
  const text = labels()
  const { kind, qid, url, replyCmd } = draft
  if (!integer(draft.cmd)) throw new DraftError("cmd", text.invalidCommand)
  const cmd = Number(draft.cmd)
  if (kind === "rawQuery" && !qid.trim())
    throw new DraftError("qid", text.invalidQid)
  const body = parseBody(draft.json)
  if (
    kind !== "rawQuery" &&
    ("cmd" in body ||
      (kind === "rawPlain" && ("frameId" in body || "tabId" in body)))
  )
    throw new DraftError("json", text.reserved)
  if (kind === "rawPost") return { kind, cmd, message: body }
  if (replyCmd && !integer(replyCmd))
    throw new DraftError("replyCmd", text.invalidReply)
  const timeoutMs = Number(draft.timeoutMs)
  if (!integer(draft.timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
    throw new DraftError("timeoutMs", text.invalidTimeout)
  const options = {
    cmd,
    timeoutMs,
    ...(replyCmd ? { replyCmd: Number(replyCmd) } : {}),
  }
  if (kind === "rawPlain") return { kind, ...options, message: body }
  return { kind, ...options, qid, ...(url ? { url } : {}), body }
}
