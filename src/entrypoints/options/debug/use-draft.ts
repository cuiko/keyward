import { useMemo, useRef, useState } from "react"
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

function rows(json: string, optional?: FormField["suggestion"]): FieldRow[] {
  return formDefaults(json, optional).map((field) => ({
    ...field,
    id: crypto.randomUUID(),
  }))
}

function template(kind: Transport, cmd: string, mode: Mode): EditorDraft {
  const { json, ...fields } = draftFor(kind, cmd)
  return {
    ...fields,
    body:
      mode === "form" ? rows(json, methodFor(kind, cmd)?.optionalField) : json,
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
  const [chosen, setChosen] = useState({
    rawQuery: first("rawQuery"),
    rawPlain: first("rawPlain"),
    rawPost: first("rawPost"),
  })
  // Each transport has one custom draft in addition to its explicitly selected templates.
  const saved = useRef(new Map<string, EditorDraft>())
  const [draft, setDraft] = useState(() =>
    template("rawQuery", first("rawQuery"), "form"),
  )
  const [error, setError] = useState<DraftError | null>(null)
  const { kind } = draft
  const mode: Mode = typeof draft.body === "string" ? "json" : "form"
  const { json, issue } = useMemo(() => readBody(draft.body), [draft.body])
  const method = methodFor(kind, chosen[kind])
  const selected =
    draft.cmd === chosen[kind] &&
    (kind !== "rawQuery" || method?.name === draft.qid)
      ? method
      : undefined

  function update(change: Partial<EditorDraft>) {
    // Keep the template's last edit before a manual command or QID change forks it.
    if (selected && ("cmd" in change || "qid" in change))
      saved.current.set(`${kind}:${draft.cmd}`, draft)
    setDraft((current) => ({ ...current, ...change }))
    if (
      error &&
      (error.input === "json" ? "body" in change : error.input in change)
    )
      setError(null)
  }

  function select(cmd: string, next: Transport = kind) {
    const current = selected ? draft.cmd : ""
    saved.current.set(`${kind}:${current}`, draft)
    setChosen({ ...chosen, [kind]: current, [next]: cmd })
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

  const prepared = useMemo(() => {
    if (json === null) return null
    try {
      return toRequest({ ...draft, json })
    } catch (failure) {
      if (!(failure instanceof DraftError)) throw failure
      return failure
    }
  }, [draft, json])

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
    changeKind: (next: Transport) => select(chosen[next], next),
    reset: () => update(template(kind, chosen[kind], mode)),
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
            body:
              next === "form" ? rows(value, selected?.optionalField) : value,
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
