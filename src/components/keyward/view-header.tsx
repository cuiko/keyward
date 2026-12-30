import { ChevronLeftIcon } from "lucide-react"
import { type ReactNode, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type ViewHeaderProps = {
  title?: string
  className?: string
  children?: ReactNode
} & (
  | { onBack: () => void; focusTitle?: boolean }
  | { icon: ReactNode; tabs?: ReactNode; titleHint?: string }
)

/** Keep the title and actions anchored when the site icon becomes a back button. */
export function ViewHeader(props: ViewHeaderProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const focusTitle = "onBack" in props && props.focusTitle
  const tabs = "icon" in props && props.tabs
  useEffect(() => {
    if (focusTitle) titleRef.current?.focus()
  }, [focusTitle])

  return (
    <header
      className={cn(
        "grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center bg-background",
        tabs && "min-[720px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
        props.className,
      )}
    >
      <div className="flex h-view-header min-w-0 items-center gap-1 pr-4 pl-3">
        {"onBack" in props ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground"
            aria-label={t("popup.back")}
            onClick={props.onBack}
          >
            <ChevronLeftIcon />
          </Button>
        ) : (
          <span className="flex size-7 shrink-0 items-center justify-center">
            {props.icon}
          </span>
        )}
        {props.title && (
          <h1
            ref={titleRef}
            tabIndex={focusTitle ? -1 : undefined}
            title={"icon" in props ? props.titleHint : undefined}
            className="truncate text-[15px] font-semibold tracking-tight outline-none"
          >
            {props.title}
          </h1>
        )}
      </div>
      {tabs && (
        <div className="col-span-full row-start-2 min-w-0 px-4 pb-2 min-[720px]:w-[clamp(348px,38vw,420px)] min-[720px]:p-0 min-[720px]:col-span-1 min-[720px]:col-start-2 min-[720px]:row-start-1">
          {tabs}
        </div>
      )}
      <div className="flex items-center justify-end gap-0.5 pr-5">
        {props.children}
      </div>
    </header>
  )
}
