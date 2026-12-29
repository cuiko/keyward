import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import { storage } from "wxt/utils/storage"
import { Diagnostics } from "@/lib/diagnostics"
import type { Sender } from "@/lib/messaging"
import { VaultError } from "@/lib/providers/types"
import { ActivityStore } from "./activity-store"
import { ActivityMonitor } from "./diagnostics"
import { contentHandlers } from "./handlers/content"
import { menuSessions } from "./overlays"
import { fakeProviders } from "./test-support"

beforeEach(() => {
  fakeBrowser.reset()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it("records the first request without an options page and batches session writes", async () => {
  const journal = new Diagnostics()
  const save = vi.spyOn(ActivityStore.prototype, "save").mockResolvedValue()
  const preference = vi.spyOn(storage, "setItem")
  const monitor = new ActivityMonitor(journal)
  for (let index = 0; index < 10; index++)
    await monitor.middleware(
      { type: "popup.state", sender: { kind: "popup" }, fields: {} },
      () => null,
    )
  expect(journal.snapshot.entries).toHaveLength(10)
  expect(journal.snapshot).toMatchObject({ limitMb: 5, recording: true })
  await vi.advanceTimersByTimeAsync(999)
  expect(save).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(save).toHaveBeenCalledOnce()
  expect(preference).not.toHaveBeenCalled()
})

it("honors a saved stop and limit without a session and through a stale recording", async () => {
  await storage.setItem("local:debug.activity-preferences", {
    recording: false,
    limitMb: 2,
  })
  for (const stale of [false, true]) {
    if (stale)
      await new ActivityStore().save({
        recording: true,
        entries: [],
        dropped: 0,
      })
    const journal = new Diagnostics()
    const monitor = new ActivityMonitor(journal)
    await monitor.middleware(
      { type: "popup.state", sender: { kind: "popup" }, fields: {} },
      () => null,
    )
    await vi.advanceTimersByTimeAsync(0)
    expect(journal.snapshot).toMatchObject({
      limitMb: 2,
      recording: false,
      entries: [],
    })
  }
})

it("restores a recording before routing the first request and keeps page paths and matching totals", async () => {
  await new ActivityStore().save({
    recording: true,
    entries: [],
    dropped: 0,
  })
  const journal = new Diagnostics()
  const monitor = new ActivityMonitor(journal)
  const response = {
    page: {
      host: "example.test",
      url: "https://private-name:private-password@example.test:8080/sign/in?private-key#private-fragment",
    },
    vaults: [
      {
        kind: "apple",
        status: "ready",
        logins: [{ username: "private-name" }],
      },
    ],
  }
  const next = vi.fn(() => response)
  await expect(
    monitor.middleware(
      {
        type: "popup.state",
        sender: { kind: "popup" },
        fields: { secret: "private-value" },
      },
      next,
    ),
  ).resolves.toBe(response)
  expect(next).toHaveBeenCalledOnce()
  expect(journal.snapshot.entries).toMatchObject([
    {
      operation: "popup.state",
      host: "example.test",
      result: {
        url: "https://example.test:8080/sign/in",
        matches: 1,
        ready: 1,
        vaults: 1,
        apple: 1,
      },
    },
    { operation: "worker.restart" },
  ])
  expect(JSON.stringify(journal.snapshot)).not.toContain("private-")
})

it("passes through an action failure while recording just its stable error code", async () => {
  const journal = new Diagnostics()
  const monitor = new ActivityMonitor(journal)
  journal.setRecording(true)
  const error = new VaultError("private-error", "notFound")
  await expect(
    monitor.middleware(
      {
        type: "content.openMenu",
        sender: {
          kind: "contentScript",
          url: "http://private-user:private-password@example.test:7000/register?private-query#private-name",
        },
        fields: { username: "private-username", password: "private-value" },
      },
      () => {
        throw error
      },
    ),
  ).rejects.toBe(error)
  expect(journal.snapshot.entries).toMatchObject([
    {
      operation: "content.openMenu",
      host: "example.test",
      params: { url: "http://example.test:7000/register" },
      status: "error",
      error: "notFound",
    },
  ])
  expect(JSON.stringify(journal.snapshot)).not.toContain("private-")
})

it("routes a new request without waiting for stopped history to decompress", async () => {
  const restored = Promise.withResolvers<null>()
  const loading = vi
    .spyOn(ActivityStore.prototype, "load")
    .mockImplementation((onInactive) => {
      onInactive?.()
      return restored.promise
    })
  const journal = new Diagnostics()
  const monitor = new ActivityMonitor(journal)
  const next = vi.fn(() => "done")
  const request = monitor.middleware(
    { type: "popup.state", sender: { kind: "popup" }, fields: {} },
    next,
  )
  await vi.waitFor(() => expect(next).toHaveBeenCalledOnce())
  expect(loading).toHaveBeenCalledOnce()
  restored.resolve(null)
  await expect(request).resolves.toBe("done")
  expect(journal.snapshot.entries).toEqual([])
})

it("keeps the menu close reply null and records the serialized decision once, without a token or a second lookup", async () => {
  const journal = new Diagnostics()
  const monitor = new ActivityMonitor(journal)
  journal.setRecording(true)
  const handlers = contentHandlers(fakeProviders([]).providers)
  const content = (frameId = 0) =>
    ({ kind: "contentScript", frameId, tab: { id: 5 } }) as Sender
  const opener = content()
  const options = { kind: "login" }
  const opened = (await monitor.middleware(
    { type: "content.openMenu", sender: opener, fields: options },
    () => handlers["content.openMenu"].handle(options, opener),
  )) as { token: string }
  expect(opened.token).toBeTruthy()
  const read = vi.spyOn(menuSessions, "get")
  async function close(token: string, frameId = 0) {
    const sender = content(frameId)
    const fields = { token, dismissed: true }
    const reply = await monitor.middleware(
      { type: "content.closeMenu", sender, fields },
      () => handlers["content.closeMenu"].handle(fields, sender),
    )
    expect(reply).toBeNull()
    if (!__KEYWARD_DEBUG__ || !journal.enabled)
      expect(sender).not.toHaveProperty("menuDismissed")
  }
  await close("private-stale-menu")
  await close(opened.token, 1)
  await close(opened.token)
  await close(opened.token)
  expect(read).toHaveBeenCalledTimes(4)
  expect(await menuSessions.get(5)).toBeNull()
  const entries = journal.snapshot.entries.toReversed()
  expect(entries).toHaveLength(5)
  expect(entries[0]?.result).toMatchObject({ hasMenuToken: true })
  expect(entries.slice(1).map((row) => row.params?.hasMenuToken)).toEqual([
    true,
    true,
    true,
    true,
  ])
  expect(entries.slice(1).map((row) => row.result?.dismissed)).toEqual(
    __KEYWARD_DEBUG__
      ? [false, false, true, false]
      : [undefined, undefined, undefined, undefined],
  )
  const serialized = JSON.stringify(entries)
  expect(serialized).not.toContain(opened.token)
  expect(serialized).not.toMatch(/private-stale-menu|"token"|REDACTED/)
  journal.setRecording(false)
  await close(opened.token)
  expect(journal.snapshot.entries).toHaveLength(5)
})
