import { afterEach, expect, it, vi } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import { storage } from "wxt/utils/storage"
import { randomBytes } from "@/lib/bytes"
import {
  type ActivityHistory,
  Diagnostics,
  type LogEntry,
} from "@/lib/diagnostics"
import { ActivityStore } from "./activity-store"

afterEach(() => {
  vi.restoreAllMocks()
  fakeBrowser.reset()
})

function entry(id: number): LogEntry {
  return {
    id,
    parentId: id - 1,
    channel: "match",
    source: "background",
    operation: "vault.match",
    status: "ok",
    startedAt: 1_800_000_000_000 + id * 37,
    durationMs: id % 127,
    host: `site-${id}.example.test`,
    params: { passive: id % 3 === 0, withoutCodes: true },
    result: {
      vaults: 2,
      ready: 2,
      locked: 0,
      failed: 0,
      matches: id % 17,
      apple: 0,
      bitwarden: id % 17,
    },
  }
}

const empty: ActivityHistory = { recording: false, entries: [], dropped: 0 }

it("restores 20,000 rows and rewrites only the affected blocks after a late reply and rollover", async () => {
  const entries = Array.from({ length: 20_000 }, (_, i) => entry(20_480 - i))
  const waiting = { ...entry(4_321), status: "pending" as const }
  const position = 20_480 - waiting.id
  entries[position] = waiting
  const full = { recording: true, entries, dropped: 480 }
  const store = new ActivityStore()
  await store.save(full)
  const stored = JSON.stringify(await storage.snapshot("session"))
  expect(stored.length).toBeLessThan(1024 * 1024)
  expect(stored).not.toContain("example.test")
  expect(await storage.snapshot("local")).toEqual({})

  const next = new ActivityStore()
  const restored = await next.load()
  if (!restored) throw new Error("Missing recording")
  expect(restored).toEqual(full)
  const write = vi.spyOn(storage, "setItems")
  await next.save(restored)
  expect(write).not.toHaveBeenCalled()
  restored.entries[position] = entry(waiting.id)
  await next.save(restored)
  // The index and one changed block are committed together.
  expect(write).toHaveBeenCalledOnce()
  expect(write.mock.calls[0]?.[0]).toHaveLength(2)
  expect(JSON.stringify(write.mock.calls[0]).length).toBeLessThan(16 * 1024)

  const shifted = {
    ...restored,
    entries: [entry(20_481), ...restored.entries.slice(0, -1)],
    dropped: 481,
  }
  await next.save(shifted)
  expect(write.mock.calls[1]?.[0]).toHaveLength(3)
  expect(await new ActivityStore().load()).toEqual(shifted)
})

it("persists stop while a late completion cannot replace the stopped entry", async () => {
  const store = new ActivityStore()
  const journal = new Diagnostics()
  journal.setRecording(true)
  const pending = journal.begin(entry(1))
  await store.save(journal.snapshot)
  journal.setRecording(false)
  await store.save(journal.snapshot)
  pending?.finish({ status: "ok" })
  await store.save(journal.snapshot)
  expect(await new ActivityStore().load()).toMatchObject({
    recording: false,
    entries: [{ id: 1, status: "stopped" }],
  })
})

it("persists interrupted requests and the restart event when a recording resumes", async () => {
  const journal = new Diagnostics()
  journal.setRecording(true)
  journal.begin({
    channel: "runtime",
    source: "popup",
    operation: "popup.state",
  })
  await new ActivityStore().save(journal.snapshot)

  const store = new ActivityStore()
  const loaded = await store.load()
  if (!loaded) throw new Error("Missing recording")
  const resumed = new Diagnostics()
  resumed.restore(loaded)
  await store.save(resumed.snapshot)
  expect(await new ActivityStore().load()).toMatchObject({
    recording: true,
    entries: [
      { id: 2, operation: "worker.restart", status: "event" },
      {
        id: 1,
        operation: "popup.state",
        status: "error",
        error: "interrupted",
      },
    ],
  })
})

it("clears only its own blocks even before a new worker loads the index", async () => {
  await storage.setItem("session:unrelated", "keep")
  await new ActivityStore().save({ ...empty, entries: [entry(777), entry(1)] })
  const recording = { ...empty, recording: true }
  await new ActivityStore().save(recording)
  expect(await new ActivityStore().load()).toEqual(recording)
  expect(Object.keys(await storage.snapshot("session"))).toHaveLength(2)
  await new ActivityStore().save({ ...recording, entries: [entry(777)] })
  await new ActivityStore().save(empty)
  expect(await new ActivityStore().load()).toBeNull()
  expect(await storage.snapshot("session")).toEqual({ unrelated: "keep" })
})

it("discards an incomplete snapshot instead of resuming an outdated recording", async () => {
  await new ActivityStore().save({
    ...empty,
    recording: true,
    entries: [entry(1)],
  })
  await storage.removeItem("session:debug.extension-activity.0")
  await expect(new ActivityStore().load()).rejects.toThrow(
    "Missing activity log block",
  )
  expect(await new ActivityStore().load()).toBeNull()
})

it("reports a failed write, removes stale data and retries from a clean state", async () => {
  const store = new ActivityStore()
  const snapshot = { ...empty, recording: true, entries: [entry(1)] }
  await storage.setItem("session:unrelated", "keep")
  await store.save(snapshot)
  const failure = new Error("Storage full")
  vi.spyOn(storage, "setItems").mockRejectedValueOnce(failure)
  await expect(store.save({ ...snapshot, recording: false })).rejects.toBe(
    failure,
  )
  expect(await storage.snapshot("session")).toEqual({ unrelated: "keep" })
  await store.save(snapshot)
  expect(await new ActivityStore().load()).toEqual(snapshot)
})

it("protects the shared session budget before committing incompressible input", async () => {
  const store = new ActivityStore()
  const write = vi.spyOn(storage, "setItems")
  const host = Array.from({ length: 52 }, () =>
    randomBytes(65_536).toBase64(),
  ).join("")
  await expect(
    store.save({ ...empty, entries: [{ ...entry(1), host }] }),
  ).rejects.toThrow("budget")
  expect(write).not.toHaveBeenCalled()
  expect(await storage.snapshot("session")).toEqual({})
})
