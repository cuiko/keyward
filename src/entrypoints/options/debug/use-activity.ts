import { useEffect, useRef, useState } from "react"
import {
  ACTIVITY_PORT,
  type ActivityCommand,
  type ActivitySnapshot,
  type ActivityUpdate,
} from "@/lib/diagnostics"

/** Rows are immutable and arrive newest first, including completions of older requests. */
export function mergeActivity(
  previous: ActivitySnapshot | undefined,
  update: ActivityUpdate,
): ActivitySnapshot {
  const { oldestId, entries, ...state } = update
  if (!previous || oldestId === undefined) return { ...state, entries }
  const changed = new Map(entries.map((entry) => [entry.id, entry]))
  const latest = previous.entries[0]?.id ?? 0
  const next = entries.filter((entry) => entry.id > latest)
  for (const entry of previous.entries) {
    if (entry.id < oldestId) break
    next.push(changed.get(entry.id) ?? entry)
  }
  return { ...state, entries: next }
}

/** One options-only connection per mounted page. Recording itself belongs to the worker. */
export function useActivity() {
  const port = useRef<Browser.runtime.Port | null>(null)
  const [snapshot, setSnapshot] = useState<ActivitySnapshot>()
  const [disconnected, setDisconnected] = useState(false)
  useEffect(() => {
    if (disconnected) return
    const receive = (update: ActivityUpdate) =>
      setSnapshot((previous) => mergeActivity(previous, update))
    const onDisconnect = () => {
      setSnapshot(undefined)
      setDisconnected(true)
    }
    try {
      const connection = browser.runtime.connect({ name: ACTIVITY_PORT })
      port.current = connection
      connection.onMessage.addListener(receive)
      connection.onDisconnect.addListener(onDisconnect)
      return () => {
        connection.onMessage.removeListener(receive)
        connection.onDisconnect.removeListener(onDisconnect)
        connection.disconnect()
        port.current = null
      }
    } catch {
      onDisconnect()
      return
    }
  }, [disconnected])
  function send(action: ActivityCommand) {
    try {
      port.current?.postMessage(action)
    } catch {
      setSnapshot(undefined)
      setDisconnected(true)
    }
  }
  return {
    snapshot,
    disconnected,
    send,
    reconnect: () => setDisconnected(false),
  }
}
