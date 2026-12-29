import { storage } from "wxt/utils/storage"
import {
  type ActivityUpdate,
  type Diagnostics,
  isLogCapacity,
  type LogEntry,
  summarizeReply,
} from "@/lib/diagnostics"
import { isRecord } from "@/lib/guards"
import type { RequestMiddleware } from "@/lib/messaging"
import { serialQueue } from "@/lib/serial-queue"
import { ActivityStore } from "./activity-store"
import { errorCode } from "./error-code"

const PREFERENCES = "local:debug.activity-preferences"

/** A single worker owns the recording. Options pages may leave and return while reproducing a bug. */
export class ActivityMonitor {
  private readonly pages = new Set<Browser.runtime.Port>()
  private readonly write = serialQueue()
  private readonly store = new ActivityStore()
  private previous = new Map<number, LogEntry>()
  private memoryOnly = false
  private preferencesError = false
  private readonly ready: Promise<void>
  private readonly routing = Promise.withResolvers<void>()
  private timer?: ReturnType<typeof setTimeout>

  constructor(private readonly journal: Diagnostics) {
    this.ready = this.restore().finally(this.routing.resolve)
    journal.subscribe(() => {
      this.timer ??= setTimeout(
        () => this.publish(),
        this.pages.size ? 120 : 1000,
      )
    })
  }

  readonly middleware: RequestMiddleware = async (
    { type, sender, fields },
    next,
  ) => {
    // Stopped recordings can hydrate in parallel with the first popup request.
    await this.routing.promise
    if (!this.journal.enabled) return next()
    const span = this.journal.request(
      type,
      sender.kind,
      fields,
      sender.url,
      sender.frameId,
    )
    if (!span) return next()
    sender.activityId = span.id
    try {
      const value = await next()
      const summary = summarizeReply(type, value, fields)
      if (
        type === "content.closeMenu" &&
        typeof sender.menuDismissed === "boolean"
      )
        summary.result = { ...summary.result, dismissed: sender.menuDismissed }
      span.finish({ status: "ok", ...summary })
      return value
    } catch (error) {
      const code = errorCode(error)
      span.finish({
        status: code === "cancelled" ? "cancelled" : "error",
        error: code,
      })
      throw error
    }
  }

  private async restore() {
    let recording: boolean | undefined
    let limitMb: number | undefined
    try {
      const saved = await storage.getItem(PREFERENCES)
      if (isRecord(saved)) {
        if (typeof saved.recording === "boolean") recording = saved.recording
        if (isLogCapacity(saved.limitMb)) limitMb = saved.limitMb
      }
    } catch {
      this.preferencesError = true
      recording = false
    }
    if (recording === false) this.routing.resolve()
    const previous = await this.store
      .load(recording === undefined ? this.routing.resolve : undefined)
      .catch(() => {
        this.memoryOnly = true
        return null
      })
    if (limitMb) this.journal.setLimit(limitMb)
    if (previous)
      this.journal.restore({
        ...previous,
        recording: recording ?? previous.recording,
      })
    else this.journal.setRecording(recording ?? true)
  }

  private send(port: Browser.runtime.Port, snapshot: ActivityUpdate) {
    try {
      port.postMessage(snapshot)
    } catch {
      this.pages.delete(port)
    }
  }

  private publish(savePreferences = false) {
    clearTimeout(this.timer)
    this.timer = undefined
    const snapshot = this.journal.snapshot
    void this.write(async () => {
      if (savePreferences) {
        const { recording, limitMb } = snapshot
        try {
          await storage.setItem(PREFERENCES, { recording, limitMb })
          this.preferencesError = false
        } catch {
          this.preferencesError = true
        }
      }
      try {
        await this.store.save(snapshot)
        this.memoryOnly = false
      } catch {
        this.memoryOnly = true
      }
      if (!this.pages.size) {
        this.previous.clear()
        return
      }
      // Only ship changed rows. The oldest ID also invalidates evictions on the page.
      const { entries } = snapshot
      const update: ActivityUpdate = {
        ...snapshot,
        memoryOnly: this.memoryOnly,
        preferencesError: this.preferencesError,
        oldestId: entries.at(-1)?.id,
        entries: entries.filter(
          (entry) => this.previous.get(entry.id) !== entry,
        ),
      }
      this.previous = new Map(entries.map((entry) => [entry.id, entry]))
      for (const port of this.pages) this.send(port, update)
    })
  }

  readonly connect = (port: Browser.runtime.Port) => {
    let connected = true
    void this.ready.then(() =>
      this.write(async () => {
        if (!connected) return
        const snapshot = this.journal.snapshot
        if (!this.pages.size) {
          this.previous = new Map(
            snapshot.entries.map((entry) => [entry.id, entry]),
          )
          if (this.timer) {
            clearTimeout(this.timer)
            this.timer = setTimeout(() => this.publish(), 120)
          }
        }
        this.pages.add(port)
        this.send(port, {
          ...snapshot,
          memoryOnly: this.memoryOnly,
          preferencesError: this.preferencesError,
        })
      }),
    )
    const receive = (action: unknown) => {
      const limitMb = isRecord(action) ? action.limitMb : undefined
      if (
        action !== "start" &&
        action !== "stop" &&
        action !== "clear" &&
        !isLogCapacity(limitMb)
      )
        return
      void this.ready.then(() => {
        if (!connected) return
        if (isLogCapacity(limitMb)) this.journal.setLimit(limitMb)
        else if (action === "clear") this.journal.clear()
        else this.journal.setRecording(action === "start")
        this.publish(action !== "clear")
      })
    }
    port.onMessage.addListener(receive)
    return () => {
      connected = false
      this.pages.delete(port)
      port.onMessage.removeListener(receive)
    }
  }
}
