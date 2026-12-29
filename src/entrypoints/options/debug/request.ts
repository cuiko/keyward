import type { ProtocolRequest } from "@/background/api/debug"
import { isRecord } from "@/lib/guards"
import { Cmd, QUERY_IDS } from "@/lib/providers/apple/protocol"
import {
  loginNamesQuery,
  oneTimeCodeQuery,
  oneTimeCodesQuery,
  passwordQuery,
  SAVE_OPTIONS,
  SITE_STATUS_TID,
  saveLoginQuery,
  siteStatusMessage,
} from "@/lib/providers/apple/protocol-messages"
import { labels } from "./messages"

export type Transport = ProtocolRequest["kind"]
export type Draft<Body = Record<string, unknown>> = {
  kind: Transport
  cmd: string
  qid: string
  urlMode: "follow" | "manual" | "omit"
  url: string
  body: Body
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

export type FieldRow = FormField & { id: string }

const host = "example.test"
const frameURLs = [`https://${host}/login`]
const { cmd: statusCommand, ...statusFields } = siteStatusMessage(host)

export const templates = {
  rawQuery: [
    loginNamesQuery(host),
    passwordQuery(host, ""),
    {
      ...saveLoginQuery({ NURL: host, NUSR: "", NPWD: "" }),
      ...SAVE_OPTIONS,
    },
    oneTimeCodesQuery(frameURLs),
    {
      ...oneTimeCodeQuery(frameURLs, ""),
      optionalField: { key: "username", value: "" },
    },
  ].map((item) => ({ ...item, name: QUERY_IDS[item.cmd] })),
  rawPlain: [
    { cmd: statusCommand, name: SITE_STATUS_TID, body: statusFields },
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

export function draftFor(
  kind: Transport,
  cmd = String(templates[kind][0]?.cmd),
): Draft {
  const method = methodFor(kind, cmd)
  return {
    kind,
    cmd,
    qid: kind === "rawQuery" ? (method?.name ?? "") : "",
    urlMode: method?.url === undefined ? "omit" : "follow",
    url: "",
    replyCmd: String(method?.replyCmd ?? ""),
    timeoutMs: String(method?.timeoutMs ?? 15000),
    body: method?.body ?? {},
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

export function formFieldsOf(
  body: Record<string, unknown>,
  optional?: FormField["suggestion"],
): FormField[] {
  const fields = Object.entries(body).map<FormField>(([key, value]) => {
    // An unnamed row represents a new field. Keep such keys in the JSON editor.
    if (!key.trim()) throw new DraftError("body", labels().emptyKey)
    if (value === null) return { key, type: "null", value: "" }
    if (typeof value === "string") return { key, type: "string", value }
    if (typeof value === "number")
      return { key, type: "number", value: String(value) }
    if (typeof value === "boolean")
      return { key, type: "boolean", value: String(value) }
    return { key, type: "json", value: JSON.stringify(value, null, 2) }
  })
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

export class FormFieldError extends Error {
  constructor(
    readonly index: number,
    readonly input: "key" | "value",
    message: string,
  ) {
    super(message)
  }
}

export function parseBody(
  input: string | readonly FormField[],
): Record<string, unknown> {
  const text = labels()
  if (typeof input === "string") {
    let value: unknown
    try {
      value = JSON.parse(input)
    } catch {
      throw new DraftError("body", text.invalidJson)
    }
    if (!isRecord(value)) throw new DraftError("body", text.objectRequired)
    return value
  }

  const body: Record<string, unknown> = Object.create(null)
  const seen = new Set<string>()
  for (const [index, field] of input.entries()) {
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

/** Derive the plaintext envelope from the current body without rewriting either draft. */
export function outerUrl(
  draft: Pick<Draft, "urlMode" | "url">,
  body: Draft["body"] | null,
) {
  if (draft.urlMode === "manual") return draft.url
  const value = body?.URL
  if (
    draft.urlMode === "follow" &&
    typeof value === "string" &&
    !/[\r\n]/.test(value)
  )
    return value
  return ""
}

/** Validate the transport fields only. Payload contents belong to the helper. */
export function toRequest(draft: Draft): ProtocolRequest {
  const text = labels()
  const { kind, qid, replyCmd, body } = draft
  if (!integer(draft.cmd)) throw new DraftError("cmd", text.invalidCommand)
  const cmd = Number(draft.cmd)
  if (kind === "rawQuery" && !qid.trim())
    throw new DraftError("qid", text.invalidQid)
  if (
    kind !== "rawQuery" &&
    ("cmd" in body ||
      (kind === "rawPlain" && ("frameId" in body || "tabId" in body)))
  )
    throw new DraftError("body", text.reserved)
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
  const url = outerUrl(draft, body)
  return { kind, ...options, qid, ...(url ? { url } : {}), body }
}
