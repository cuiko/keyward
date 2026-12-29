import { Popover } from "@base-ui/react/popover"
import { BellIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { HELPER_NOTIFICATIONS_PORT } from "@/background/api/debug"
import { Button } from "@/components/ui/button"
import {
  Cmd,
  type HelperNotification,
  isHelperNotification,
} from "@/lib/providers/apple/protocol"
import { labels } from "./messages"

interface Notice {
  id: string
  time: string
  cmd: HelperNotification
}

export function Notifications() {
  const text = labels()
  const names = {
    [Cmd.PasswordsDisabled]: text.passwordsDisabled,
    [Cmd.ReloginNeeded]: text.reloginNeeded,
    [Cmd.OneTimeCodeAvailable]: text.oneTimeCodeAvailable,
  }
  const [notices, setNotices] = useState<Notice[]>([])
  const [disconnected, setDisconnected] = useState(false)

  useEffect(() => {
    if (disconnected) return
    const onDisconnect = () => setDisconnected(true)
    const onMessage = (cmd: unknown) => {
      if (!isHelperNotification(cmd)) return
      const notice = {
        id: crypto.randomUUID(),
        time: new Date().toLocaleTimeString(undefined, { hourCycle: "h23" }),
        cmd,
      }
      setNotices((previous) => [notice, ...previous].slice(0, 20))
    }
    try {
      const port = browser.runtime.connect({ name: HELPER_NOTIFICATIONS_PORT })
      port.onMessage.addListener(onMessage)
      port.onDisconnect.addListener(onDisconnect)
      return () => {
        port.onMessage.removeListener(onMessage)
        port.onDisconnect.removeListener(onDisconnect)
        port.disconnect()
      }
    } catch {
      onDisconnect()
      return
    }
  }, [disconnected])

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={text.notifications}
        title={
          disconnected ? text.notificationsDisconnected : text.notifications
        }
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-w-8 gap-1 px-1.5"
          />
        }
      >
        <BellIcon
          className={
            disconnected ? "text-destructive" : "text-muted-foreground"
          }
        />
        {notices.length > 0 && (
          <span className="min-w-4 rounded-full bg-accent px-1 text-center text-xs leading-4 font-semibold text-brand-ink tabular-nums">
            {notices.length}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="max-h-(--available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-md">
            <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
              <Popover.Title className="text-[13px] font-semibold">
                {text.notifications}
              </Popover.Title>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={text.clearNotifications}
                disabled={!notices.length}
                onClick={() => setNotices([])}
              >
                {text.clear}
              </Button>
            </div>
            {disconnected && (
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs">
                <span role="status" className="text-destructive">
                  {text.notificationsDisconnected}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setDisconnected(false)}
                >
                  {text.reconnect}
                </Button>
              </div>
            )}
            {notices.length === 0 ? (
              <p className="px-3 py-5 text-center text-xs text-muted-foreground">
                {text.noNotifications}
              </p>
            ) : (
              <ol className="max-h-72 divide-y overflow-y-auto px-3 text-xs">
                {notices.map(({ id, time, cmd }) => (
                  <li
                    key={id}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2"
                  >
                    <time className="text-muted-foreground tabular-nums">
                      {time}
                    </time>
                    <code className="rounded bg-muted px-1 py-0.5">
                      cmd {cmd}
                    </code>
                    <span>{names[cmd]}</span>
                  </li>
                ))}
              </ol>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
