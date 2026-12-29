import { LockKeyholeIcon, RefreshCwIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { BrandIcon } from "@/components/keyward/brand-icon"
import { failureMessage } from "@/components/keyward/errors"
import { FormError } from "@/components/keyward/form-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { labels } from "./messages"
import { Notifications } from "./notifications"
import type { Protocol } from "./use-protocol"

function PairingCode({ pending, run }: Pick<Protocol, "pending" | "run">) {
  const text = labels()
  const [code, setCode] = useState("")
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
  }, [])
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (pending || code.length !== 6) return
        void run({ kind: "submitCode", code })
        setCode("")
      }}
    >
      <Input
        ref={input}
        type="password"
        autoComplete="off"
        inputMode="numeric"
        aria-label={text.pin}
        placeholder={text.pin}
        value={code}
        disabled={!!pending}
        className="w-32 font-mono"
        onChange={(event) =>
          setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
        }
      />
      <Button type="submit" disabled={!!pending || code.length !== 6}>
        {text.submitCode}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!!pending}
        onClick={() => void run({ kind: "cancelPairing" })}
      >
        {text.cancelPairing}
      </Button>
    </form>
  )
}

export function Connection({ state, pending, run, entries }: Protocol) {
  const latest = entries[0]
  const pairingError =
    latest?.request.kind === "submitCode" && latest.status === "error"
      ? failureMessage(latest.error.code ?? null)
      : null
  const text = labels()
  const phase = state?.phase ?? "checking"
  const busy = !!pending || phase === "connecting" || phase === "checking"
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-start gap-x-4 gap-y-2 @min-[54rem]/page:justify-end">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <BrandIcon kind="apple" className="size-5" />
        Apple Passwords
      </div>
      <div
        role="status"
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs font-medium",
          phase === "paired" && "bg-success/10 text-success",
          phase === "unavailable" && "bg-destructive/10 text-destructive",
          phase === "unpaired" &&
            "bg-amber-500/10 text-amber-800 dark:text-amber-300",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full bg-muted-foreground",
            phase === "paired" && "bg-success",
            (phase === "unpaired" || phase === "awaitingCode") &&
              "bg-amber-500",
            phase === "unavailable" && "bg-destructive",
          )}
        />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {text[phase]}
          {pairingError && phase === "unpaired" && (
            <FormError>{pairingError}</FormError>
          )}
          {phase === "unavailable" && state?.error && (
            <span className="block text-xs text-muted-foreground">
              {state.error}
            </span>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {phase === "awaitingCode" && (
          <PairingCode run={run} pending={pending} />
        )}
        {phase === "unpaired" && (
          <Button
            disabled={busy}
            onClick={() => void run({ kind: "startPairing" })}
          >
            {text.startPairing}
          </Button>
        )}
        {phase === "paired" && (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => void run({ kind: "lock" })}
          >
            <LockKeyholeIcon />
            {text.lock}
          </Button>
        )}
        <Notifications />
        <Button
          aria-label={text.refresh}
          title={text.refresh}
          size="icon"
          variant="ghost"
          disabled={busy}
          onClick={() => void run({ kind: "refresh" })}
        >
          <RefreshCwIcon
            className={cn(
              "text-muted-foreground",
              pending === "refresh" && "animate-spin",
            )}
          />
        </Button>
      </div>
    </div>
  )
}
