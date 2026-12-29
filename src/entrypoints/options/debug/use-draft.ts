import { useRef, useState } from "react"
import type { FieldRow } from "./message-fields"
import {
  bodyFromFormFields,
  type Draft,
  DraftError,
  draftFor,
  type FormField,
  FormFieldError,
  formDefaults,
  methodFor,
  parseBody,
  type Transport,
  templates,
  toRequest,
} from "./request"

type Mode = "form" | "json"
type EditorDraft = Omit<Draft, "json"> & { body: string | FieldRow[] }

function rows(json: string, kind: Transport, cmd: string): FieldRow[] {
  return formDefaults(json, methodFor(kind, cmd)?.optionalField).map(
    (field) => ({
      ...field,
      id: crypto.randomUUID(),
    }),
  )
}

function template(kind: Transport, cmd: string, mode: Mode): EditorDraft {
  const { json, ...fields } = draftFor(kind, cmd)
  return {
    ...fields,
    body: mode === "form" ? rows(json, kind, cmd) : json,
  }
}

function readBody(body: EditorDraft["body"]) {
  if (typeof body === "string") return { json: body, issue: null }
  try {
    return {
      json: JSON.stringify(bodyFromFormFields(body), null, 2),
      issue: null,
    }
  } catch (error) {
    if (!(error instanceof FormFieldError)) throw error
    return { json: null, issue: error }
  }
}

function first(kind: Transport) {
  return String(templates[kind][0]?.cmd)
}

export function useDraft() {
  const chosen = useRef({
    rawQuery: first("rawQuery"),
    rawPlain: first("rawPlain"),
    rawPost: first("rawPost"),
  })
  // Cache only when leaving a method. A manually changed command belongs in the custom slot.
  const saved = useRef(new Map<string, EditorDraft>())
  const [draft, setDraft] = useState(() =>
    template("rawQuery", first("rawQuery"), "form"),
  )
  const [error, setError] = useState<DraftError | null>(null)
  const { kind } = draft
  const mode: Mode = typeof draft.body === "string" ? "json" : "form"
  const { json, issue } = readBody(draft.body)
  const method = methodFor(kind, draft.cmd)
  const selected =
    kind !== "rawQuery" || method?.name === draft.qid ? method : undefined

  function update(change: Partial<EditorDraft>) {
    setDraft((current) => ({ ...current, ...change }))
    if (
      error &&
      (error.input === "json" ? "body" in change : error.input in change)
    )
      setError(null)
  }

  function select(cmd: string, next: Transport = kind) {
    chosen.current[kind] = selected ? draft.cmd : ""
    saved.current.set(`${kind}:${chosen.current[kind]}`, draft)
    chosen.current[next] = cmd
    const previous = saved.current.get(`${next}:${cmd}`)
    setDraft(previous ?? template(next, cmd, next === kind ? mode : "form"))
    setError(null)
  }

  function validate<T>(action: (value: string) => T) {
    if (json === null) return
    try {
      return action(json)
    } catch (failure) {
      if (!(failure instanceof DraftError)) throw failure
      setError(failure)
      return undefined
    }
  }

  function preview() {
    if (json === null) return null
    try {
      return toRequest({ ...draft, json })
    } catch (failure) {
      if (!(failure instanceof DraftError)) throw failure
      return failure
    }
  }

  const prepared = preview()
  return {
    kind,
    draft,
    selected,
    mode,
    error,
    issue,
    update,
    select,
    preview: prepared instanceof DraftError ? null : prepared,
    changeKind: (next: Transport) => select(chosen.current[next], next),
    reset: () => update(template(kind, chosen.current[kind], mode)),
    addOptional({ key, value }: NonNullable<FormField["suggestion"]>) {
      validate((source) => {
        const body = parseBody(source)
        if (!Object.hasOwn(body, key))
          update({ body: JSON.stringify({ ...body, [key]: value }, null, 2) })
      })
    },
    switchMode(next: Mode) {
      if (next !== mode)
        validate((value) =>
          update({
            body: next === "form" ? rows(value, kind, draft.cmd) : value,
          }),
        )
    },
    format: () =>
      validate((value) =>
        update({ body: JSON.stringify(parseBody(value), null, 2) }),
      ),
    request() {
      if (prepared instanceof DraftError) {
        setError(prepared)
        return undefined
      }
      return prepared ?? undefined
    },
  }
}

export type DraftEditor = ReturnType<typeof useDraft>
