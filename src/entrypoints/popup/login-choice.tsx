import { LoaderCircleIcon } from "lucide-react"
import type { ReactNode } from "react"
import { LoginLabel } from "@/components/keyward/login-label"
import { cn } from "@/lib/utils"

/** A choice in a sign-in or save prompt. Keep focus on the active row while disabling its peers. */
export function LoginChoice({
  id,
  running,
  icon,
  primary,
  detail,
  title,
  action,
  compact,
  onChoose,
}: {
  id: string
  running: string | null
  icon: ReactNode
  primary: string
  detail: string
  title?: string
  action?: ReactNode
  compact?: boolean
  onChoose: () => void
}) {
  const busy = running === id
  return (
    <button
      type="button"
      disabled={running !== null && !busy}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={running === null ? onChoose : undefined}
      className={cn(
        "group/row flex w-full items-center gap-2.5 rounded-lg py-1.5 pr-2.5 pl-2 text-left outline-none hover:bg-accent focus-visible:bg-accent-pressed focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand-ink/25 disabled:cursor-wait aria-disabled:cursor-wait",
        compact ? "min-h-11" : "min-h-12",
      )}
    >
      {icon}
      <LoginLabel
        primary={primary}
        primaryTitle={title}
        detail={detail}
        compact={false}
      />
      {busy ? (
        <LoaderCircleIcon
          aria-hidden
          className="size-4 shrink-0 animate-spin text-muted-foreground"
        />
      ) : (
        action
      )}
    </button>
  )
}
