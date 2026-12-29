import { useMemo, useRef, useState } from "react"
import {
  type Draft,
  DraftError,
  draftFor,
  type FieldRow,
  type FormField,
  FormFieldError,
  formFieldsOf,
  methodFor,
  parseBody,
  type Transport,
  templates,
  toRequest,
} from "./request"

type Mode = "form" | "json"
type EditorDraft = Draft<string | FieldRow[]>

function editorBody(
  mode: Mode,
  body: Draft["body"],
  optional?: FormField["suggestion"],
): EditorDraft["body"] {
  if (mode === "json") return JSON.stringify(body, null, 2)
  return formFieldsOf(body, optional).map((field) => ({
    ...field,
    id: crypto.randomUUID(),
  }))
}

function template(kind: Transport, cmd: string, mode: Mode): EditorDraft {
  const { body, ...fields } = draftFor(kind, cmd)
  return {
    ...fields,
    body: editorBody(mode, body, methodFor(kind, cmd)?.optionalField),
  }
}

const initialCommand = String(templates.rawQuery[0]?.cmd)

export function useDraft() {
  const [chosen, setChosen] = useState(initialCommand)
  const [advanced, setAdvanced] = useState(false)
  const lastCustom = useRef<Transport | null>(null)
  const saved = useRef(new Map<string, EditorDraft>())
  const [draft, setDraft] = useState(() =>
    template("rawQuery", initialCommand, "form"),
  )
  const [error, setError] = useState<DraftError | null>(null)
  const { kind } = draft
  const mode: Mode = typeof draft.body === "string" ? "json" : "form"
  // Keep incomplete input in the draft. Transport edits do not reparse the body.
  const parsed = useMemo(() => {
    try {
      return parseBody(draft.body)
    } catch (failure) {
      if (failure instanceof DraftError || failure instanceof FormFieldError)
        return failure
      throw failure
    }
  }, [draft.body])
  const method = methodFor(kind, chosen)
  const selected =
    draft.cmd === chosen && (kind !== "rawQuery" || method?.name === draft.qid)
      ? method
      : undefined

  const defaults = draftFor(kind, chosen)
  const advancedChanged =
    !selected ||
    draft.urlMode !== defaults.urlMode ||
    draft.replyCmd !== defaults.replyCmd ||
    draft.timeoutMs !== defaults.timeoutMs

  function update(change: Partial<EditorDraft>) {
    // Keep the template's last edit before a manual command or QID change forks it.
    if (selected && ("cmd" in change || "qid" in change))
      saved.current.set(`${kind}:${draft.cmd}`, draft)
    setDraft((current) => ({ ...current, ...change }))
    if (error && error.input in change) setError(null)
  }

  function select(cmd: string, transport?: Transport) {
    // A custom draft never crosses transports, even when a method has just changed.
    const next = transport ?? (cmd ? kind : (lastCustom.current ?? kind))
    const current = selected ? draft.cmd : ""
    saved.current.set(`${kind}:${current}`, draft)
    if (!selected) lastCustom.current = kind
    setChosen(cmd)
    setAdvanced(!cmd)
    const previous = saved.current.get(`${next}:${cmd}`)
    setDraft(previous ?? template(next, cmd, next === kind ? mode : "form"))
    setError(null)
  }

  function editBody(change: (body: Draft["body"]) => EditorDraft["body"]) {
    if (parsed instanceof FormFieldError) return
    if (parsed instanceof DraftError) return setError(parsed)
    try {
      update({ body: change(parsed) })
    } catch (failure) {
      if (!(failure instanceof DraftError)) throw failure
      setError(failure)
    }
  }

  const prepared = useMemo(() => {
    if (parsed instanceof FormFieldError) return null
    if (parsed instanceof DraftError) return parsed
    try {
      return toRequest({ ...draft, body: parsed })
    } catch (failure) {
      if (!(failure instanceof DraftError)) throw failure
      return failure
    }
  }, [draft, parsed])

  return {
    kind,
    draft,
    selected,
    mode,
    error,
    body: parsed instanceof Error ? null : parsed,
    issue: parsed instanceof FormFieldError ? parsed : null,
    update,
    select,
    advanced,
    advancedChanged,
    changeAdvanced(open: boolean) {
      setAdvanced(open)
      if (!open && error && error.input !== "body") setError(null)
    },
    preview: prepared instanceof DraftError ? null : prepared,
    changeTransport: (next: Transport) => select("", next),
    reset: () => update(template(kind, chosen, mode)),
    addOptional({ key, value }: NonNullable<FormField["suggestion"]>) {
      editBody((body) =>
        Object.hasOwn(body, key)
          ? draft.body
          : JSON.stringify({ ...body, [key]: value }, null, 2),
      )
    },
    switchMode(next: Mode) {
      if (next !== mode)
        editBody((body) => editorBody(next, body, selected?.optionalField))
    },
    format: () => editBody((body) => JSON.stringify(body, null, 2)),
    request() {
      if (prepared instanceof DraftError) {
        if (prepared.input !== "body") setAdvanced(true)
        setError(prepared)
        return undefined
      }
      return prepared ?? undefined
    },
  }
}

export type DraftEditor = ReturnType<typeof useDraft>
