import { ArrowUpIcon } from "lucide-react"
import { type Ref, useId, useRef } from "react"
import { FormError } from "@/components/keyward/form-field"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { FieldHelp } from "./field-help"
import { labels } from "./messages"
import { MethodSelect } from "./method-select"
import type { Draft } from "./request"
import type { DraftEditor } from "./use-draft"

function Parameter({
  ref,
  label,
  note,
  hint,
  editor,
  name,
  numeric,
  placeholder,
}: {
  ref?: Ref<HTMLInputElement>
  label: string
  note?: string
  hint: string
  editor: DraftEditor
  name: keyof Omit<Draft, "kind" | "json">
  numeric?: boolean
  placeholder?: string
}) {
  const id = useId()
  const error = editor.error?.input === name ? editor.error.message : null
  return (
    <Field className="min-w-0 gap-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {note && (
          <span className="rounded bg-muted px-1.5 text-xs leading-5 text-muted-foreground">
            {note}
          </span>
        )}
        <FieldHelp name={label} hint={hint} />
      </div>
      <Input
        ref={ref}
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        inputMode={numeric ? "numeric" : "text"}
        autoComplete="off"
        spellCheck={false}
        className="font-mono text-[13px]"
        value={editor.draft[name]}
        onChange={(event) => editor.update({ [name]: event.target.value })}
        placeholder={placeholder}
      />
      <FormError id={`${id}-error`}>{error}</FormError>
    </Field>
  )
}

export function RequestParameters({ editor }: { editor: DraftEditor }) {
  const text = labels()
  const { draft, kind, selected, preview, update } = editor
  const methodId = useId()
  const outerUrl = useRef<HTMLInputElement>(null)
  const bodyUrl = preview?.kind === "rawQuery" ? preview.body.URL : undefined
  // A save can name an existing site in the body alone. It needs no top-level url.
  const usesOuterUrl = selected?.url !== undefined || draft.url !== ""
  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <div className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,1fr)_minmax(6rem,23%)]">
        <Field className="min-w-0 gap-1.5">
          <FieldLabel className="min-h-5" htmlFor={methodId}>
            {text.method}
          </FieldLabel>
          <MethodSelect
            id={methodId}
            selected={selected}
            onSelect={editor.select}
          />
        </Field>
        <Parameter
          label={text.command}
          hint={text.commandHelp}
          numeric
          editor={editor}
          name="cmd"
        />
      </div>
      {kind === "rawQuery" && (
        <div className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Parameter
            label="QID"
            hint={text.qidHelp}
            editor={editor}
            name="qid"
          />
          <Parameter
            ref={outerUrl}
            label={text.outerUrl}
            note={text.plaintext}
            hint={text.urlHelp}
            placeholder={text.optional}
            editor={editor}
            name="url"
          />
        </div>
      )}
      {usesOuterUrl && typeof bodyUrl === "string" && bodyUrl !== draft.url && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs leading-5",
            draft.url
              ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
              : "bg-muted text-muted-foreground",
          )}
        >
          <span role="status">
            {draft.url ? text.independent : text.omitUrl}
          </span>
          {bodyUrl && !/[\r\n]/.test(bodyUrl) && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="text-foreground"
              onClick={() => {
                update({ url: bodyUrl })
                outerUrl.current?.focus()
              }}
            >
              <ArrowUpIcon />
              {text.useBodyUrl}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function WaitParameters({ editor }: { editor: DraftEditor }) {
  const text = labels()
  return (
    <div className="grid gap-3 pt-3 @sm:grid-cols-2">
      <Parameter
        label={text.reply}
        hint={text.replyHelp}
        placeholder={editor.draft.cmd || text.optional}
        numeric
        editor={editor}
        name="replyCmd"
      />
      <Parameter
        label={text.timeout}
        hint={text.timeoutHelp}
        numeric
        editor={editor}
        name="timeoutMs"
      />
    </div>
  )
}
