import { useContext, useEffect, useEffectEvent, useRef } from "react"
import { t } from "@/lib/i18n"
import { CLOSE_PANEL_SETTINGS } from "@/lib/side-panel"
import { BackActionContext } from "./header"

/** Keep the options document's own sender identity, navigation and lazy-loaded code. */
export function PanelSettings({
  hash,
  onBack,
}: {
  hash: string
  onBack: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const backAction = useContext(BackActionContext)
  const leave = useEffectEvent(onBack)
  useEffect(() => {
    const back = () => leave()
    const receive = (event: MessageEvent) => {
      if (
        event.source === frame.current?.contentWindow &&
        event.origin === location.origin &&
        event.data === CLOSE_PANEL_SETTINGS
      )
        back()
    }
    if (backAction) backAction.current = back
    window.addEventListener("message", receive)
    return () => {
      window.removeEventListener("message", receive)
      if (backAction?.current === back) backAction.current = null
    }
  }, [backAction])
  return (
    <iframe
      ref={frame}
      title={t("popup.settings")}
      className="min-h-0 w-full flex-1 border-0 bg-canvas"
      src={browser.runtime.getURL(`/options.html?panel#${hash}`)}
      onLoad={(event) => event.currentTarget.contentWindow?.focus()}
    />
  )
}
