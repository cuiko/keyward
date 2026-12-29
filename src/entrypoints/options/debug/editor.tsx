import {
  ArrowDownIcon,
  BracesIcon,
  LockKeyholeIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  SquareIcon,
} from "lucide-react"
import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Details } from "@/components/keyward/details"
import { FormError } from "@/components/keyward/form-field"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { Card, Segmented } from "../parts"
import { FieldHelp } from "./field-help"
import { MessageFieldsEditor } from "./message-fields"
import { labels } from "./messages"
import { RequestParameters, WaitParameters } from "./parameters"
import { formDefaults } from "./request"
import type { DraftEditor } from "./use-draft"
import { canCancel, type Protocol } from "./use-protocol"

function ActionHint({
  ready,
  needsPairing,
  pending,
  post,
}: {
  ready: boolean
  needsPairing: boolean
  pending: Protocol["pending"]
  post: boolean
}) {
  const text = labels()
  if (canCancel(pending)) return text.runningHint
  if (needsPairing) return text.pairFirst
  if (!ready) return text.notReady
  if (post) return text.postHint
  return (
    <KbdGroup>
      <Kbd>{navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl"}</Kbd>
      <Kbd>Enter</Kbd>
    </KbdGroup>
  )
}

export function Editor({
  state,
  entries,
  pending,
  run,
  cancel,
  cancelling,
  onShowLog,
  editor,
}: Protocol & { onShowLog: () => void; editor: DraftEditor }) {
  const text = labels()
  const hasResult = !pending && entries[0] && "cmd" in entries[0].request
  const { kind, draft, mode, update, issue } = editor
  const bodyId = useId()
  const errorId = useId()
  const form = useRef<HTMLFormElement>(null)
  const [advanced, setAdvanced] = useState(false)
  const bodyError = editor.error?.input === "json" ? editor.error.message : null
  useEffect(() => {
    if (!editor.error) return
    if (editor.error.input === "replyCmd" || editor.error.input === "timeoutMs")
      setAdvanced(true)
    const frame = requestAnimationFrame(() => {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [editor.error])
  const { selected } = editor
  const optional = selected?.optionalField
  const defaults = useMemo(
    () =>
      selected
        ? formDefaults(JSON.stringify(selected.body), selected.optionalField)
        : [],
    [selected],
  )
  const jsonBody =
    editor.preview?.kind === "rawQuery"
      ? editor.preview.body
      : editor.preview?.message
  const paired = state?.phase === "paired"
  const available =
    paired || state?.phase === "unpaired" || state?.phase === "awaitingCode"
  const ready = kind === "rawQuery" ? paired : available
  function send() {
    if (!ready || pending) return
    const request = editor.request()
    if (request) void run(request)
  }

  return (
    <Card className="@container min-w-0 self-start overflow-clip">
      <form
        ref={form}
        className="flex flex-col @min-[54rem]/page:max-h-[max(14rem,calc(100svh-8rem))] [&_:is(input,textarea,button)]:scroll-mb-20"
        aria-label={text.request}
        onSubmit={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            (event.metaKey || event.ctrlKey) &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault()
            if (!event.repeat) send()
          }
        }}
      >
        <div className="flex min-h-[58px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <BracesIcon className="size-4 text-brand-ink" />
            {text.request}
          </h2>
          <Segmented
            label={text.transport}
            value={kind}
            options={[
              ["rawQuery", text.rawQuery],
              ["rawPlain", text.rawPlain],
              ["rawPost", text.rawPost],
            ]}
            onChange={editor.changeKind}
          />
        </div>
        <div className="min-h-0 @min-[54rem]/page:overflow-y-auto">
          <RequestParameters editor={editor} />
          <div className="flex min-w-0 flex-col gap-3 border-t px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Label htmlFor={mode === "json" ? bodyId : undefined}>
                  {kind === "rawQuery" ? text.body : text.message}
                </Label>
                {kind === "rawQuery" && (
                  <>
                    <span className="inline-flex items-center gap-1 rounded bg-sky-500/10 px-1.5 text-xs leading-5 text-sky-800 dark:text-sky-300">
                      <LockKeyholeIcon className="size-3" />
                      {text.encrypted}
                    </span>
                    <FieldHelp name={text.body} hint={text.bodyHelp} />
                  </>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {mode === "json" && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={editor.format}
                  >
                    {text.format}
                  </Button>
                )}
                <Segmented
                  label={text.bodyMode}
                  value={mode}
                  options={
                    [
                      ["form", text.form],
                      ["json", text.json],
                    ] as const
                  }
                  onChange={editor.switchMode}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-label={text.reset}
                  title={text.reset}
                  onClick={editor.reset}
                >
                  <RotateCcwIcon />
                </Button>
              </div>
            </div>
            {optional &&
              Array.isArray(draft.body) &&
              draft.body.some(
                (field) =>
                  field.suggestion?.key === field.key &&
                  field.type === "string",
              ) && (
                <p className="text-xs leading-5 text-muted-foreground">
                  {kind === "rawPost" ? text.launchHint : text.omitted}
                </p>
              )}
            {optional &&
              mode === "json" &&
              (!jsonBody || !Object.hasOwn(jsonBody, optional.key)) && (
                <Button
                  size="xs"
                  variant="outline"
                  className="self-start font-mono"
                  onClick={() => editor.addOptional(optional)}
                >
                  <PlusIcon />
                  {optional.key}
                </Button>
              )}
            {typeof draft.body === "string" ? (
              <Textarea
                id={bodyId}
                spellCheck={false}
                autoComplete="off"
                value={draft.body}
                onChange={(event) => update({ body: event.target.value })}
                aria-invalid={!!bodyError || undefined}
                aria-describedby={bodyError ? errorId : undefined}
                className="field-sizing-content max-h-96 min-h-[clamp(11rem,26vh,24rem)] bg-canvas px-3 py-2.5 font-mono text-[13px] leading-5 dark:bg-canvas"
              />
            ) : (
              <MessageFieldsEditor
                defaults={defaults}
                fields={draft.body}
                error={issue}
                onChange={(body) => update({ body })}
              />
            )}
            <FormError id={errorId}>{bodyError}</FormError>
            {kind !== "rawPost" && (
              <Details
                title={text.advanced}
                open={advanced}
                onOpenChange={setAdvanced}
              >
                <WaitParameters editor={editor} />
              </Details>
            )}
          </div>
        </div>
        <div className="sticky bottom-0 z-10 flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-3 @min-[54rem]/page:static">
          {hasResult && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="@min-[54rem]/page:hidden"
              onClick={onShowLog}
            >
              <ArrowDownIcon />
              {text.viewLog}
            </Button>
          )}
          <span
            className={cn(
              "min-w-0 text-xs text-muted-foreground",
              hasResult && "hidden @min-[54rem]/page:block",
            )}
          >
            <ActionHint
              ready={ready}
              needsPairing={kind === "rawQuery" && available && !paired}
              pending={pending}
              post={kind === "rawPost"}
            />
          </span>
          {canCancel(pending) ? (
            <Button
              type="button"
              variant="outline"
              disabled={cancelling}
              onClick={() => void cancel()}
            >
              <SquareIcon />
              {cancelling ? text.cancelling : text.cancel}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!!pending || !ready || !!issue}
              aria-keyshortcuts="Meta+Enter Control+Enter"
              className="min-w-24 enabled:bg-brand-ink enabled:text-background enabled:hover:opacity-90"
              onClick={send}
            >
              <SendIcon />
              {pending === "rawPost" ? text.running : text.run}
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
