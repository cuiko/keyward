import { AppWindowIcon } from "lucide-react"
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useEffectEvent,
} from "react"
import { openConnectPasswords } from "@/components/keyward/connect-passwords"
import { ViewHeader } from "@/components/keyward/view-header"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import { closeIfPopup, usePopOut } from "./pop-out"

/**
 * Holds the Back action of the open view, so Escape leaves a view as its Back button does, along
 * with what that button discards.
 */
export const BackActionContext = createContext<RefObject<
  (() => void) | null
> | null>(null)

export function BackHeader({
  title,
  bordered = true,
  focusTitle = false,
  onBack,
  children,
}: {
  /** Left out on a page whose content names it already. */
  title?: string
  bordered?: boolean
  /** Moves the focus to the title as the view opens, for a view that focuses no control itself. */
  focusTitle?: boolean
  onBack: () => void
  children?: ReactNode
}) {
  const backAction = useContext(BackActionContext)
  const goBack = useEffectEvent(onBack)
  useEffect(() => {
    if (!backAction) return
    const action = () => goBack()
    backAction.current = action
    return () => {
      if (backAction.current === action) backAction.current = null
    }
  }, [backAction])
  return (
    <ViewHeader
      title={title}
      onBack={onBack}
      focusTitle={focusTitle}
      className={bordered ? "inset-shadow-[0_-1px_var(--border)]" : undefined}
    >
      {children}
      <PopOutButton />
    </ViewHeader>
  )
}

function PopOutButton() {
  const popOut = usePopOut()
  if (!popOut) return null
  const label = t("popup.popOut")
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground hover:text-foreground"
      aria-label={label}
      title={label}
      onClick={popOut}
    >
      <AppWindowIcon />
    </Button>
  )
}

/** Opens the page that connects Passwords; the popup would close anyway once Terminal takes the focus. */
export function openConnectPage(): void {
  void openConnectPasswords()
  closeIfPopup()
}

export const OpenOptionsContext = createContext((hash?: string) => {
  if (hash) {
    void browser.tabs.create({
      url: browser.runtime.getURL(`/options.html#${hash}`),
    })
  } else void browser.runtime.openOptionsPage()
  closeIfPopup()
})

export function useOpenOptions() {
  return useContext(OpenOptionsContext)
}
