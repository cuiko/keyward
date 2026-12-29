import { afterEach, expect, expectTypeOf, it, vi } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import { Diagnostics, diagnostics } from "@/lib/diagnostics"
import type { FieldInfo } from "./api"
import { notifyConfigChanged, sendToDocument, sendToFrame } from "./page"

afterEach(() => {
  diagnostics?.setRecording(false)
  diagnostics?.clear()
  vi.restoreAllMocks()
  fakeBrowser.reset()
})

it("keeps a document id and a frame id distinct with the same flat envelope", async () => {
  const track = vi.spyOn(Diagnostics.prototype, "track")
  const begin = vi.spyOn(Diagnostics.prototype, "begin")
  const info = { hasField: false, focused: false }
  const send = vi
    .spyOn(fakeBrowser.tabs, "sendMessage")
    .mockImplementationOnce(() => Promise.resolve(info))
    .mockImplementationOnce(() => Promise.resolve(null))

  const frame = sendToFrame(12, 7, { type: "fieldInfo" })
  expectTypeOf(frame).toEqualTypeOf<Promise<FieldInfo | null>>()
  expect(await frame).toEqual(info)
  expect(send).toHaveBeenNthCalledWith(
    1,
    12,
    { keywardContent: 1, type: "fieldInfo" },
    { frameId: 7 },
  )

  const document = sendToDocument(12, "fixture", {
    type: "menu.close",
    token: "test",
    focusField: false,
  })
  expectTypeOf(document).toEqualTypeOf<Promise<null>>()
  expect(await document).toBeNull()
  expect(send).toHaveBeenNthCalledWith(
    2,
    12,
    { keywardContent: 1, type: "menu.close", token: "test", focusField: false },
    { documentId: "fixture" },
  )
  expect(send).toHaveBeenCalledTimes(2)
  expect(track).not.toHaveBeenCalled()
  expect(begin).not.toHaveBeenCalled()
  expect(diagnostics?.snapshot.entries ?? []).toEqual([])
})

it.runIf(__KEYWARD_DEBUG__)(
  "describes the delivery target without identifying a frame or document in debug builds",
  async () => {
    diagnostics?.setRecording(true)
    const track = vi.spyOn(Diagnostics.prototype, "track")
    const failure = new Error("fixture-only")
    const send = vi
      .spyOn(fakeBrowser.tabs, "sendMessage")
      .mockImplementationOnce(() => Promise.resolve("fixture-only"))
      .mockImplementationOnce(() => Promise.reject(failure))
      .mockImplementationOnce(() => Promise.resolve(null))
    await expect(
      sendToFrame(3, 7, { type: "elementIdentifier" }),
    ).resolves.toBe("fixture-only")
    await expect(
      sendToDocument(3, "fixture", { type: "menu.close", token: "test" }),
    ).rejects.toBe(failure)
    await notifyConfigChanged(3)
    expect(send).toHaveBeenCalledTimes(3)
    expect(send).toHaveBeenLastCalledWith(3, {
      keywardContent: 1,
      type: "config.changed",
    })
    expect(diagnostics?.snapshot.entries.map(({ status }) => status)).toEqual([
      "ok",
      "error",
      "ok",
    ])
    expect(track.mock.calls.map(([meta]) => meta.params)).toEqual([
      { target: "frame", isTopFrame: false },
      { target: "document", hasMenuToken: true },
      { target: "allFrames" },
    ])
    expect(JSON.stringify(diagnostics?.snapshot)).not.toContain("fixture")
  },
)

it.runIf(__KEYWARD_DEBUG__)(
  "shows the local fill target and username without logging passwords or custom field contents",
  async () => {
    diagnostics?.setRecording(true)
    vi.spyOn(fakeBrowser.tabs, "sendMessage").mockImplementationOnce(() =>
      Promise.resolve(true),
    )
    await sendToDocument(9, "private-document", {
      type: "fill",
      origin:
        "https://private-user:private-password@example.test:8443/private-path?private-query#private-fragment",
      username: "fixture-user",
      password: "private-password",
      fields: [],
      autoSubmit: false,
    })
    expect(diagnostics?.snapshot.entries[0]).toMatchObject({
      operation: "fill",
      host: "example.test",
      params: {
        origin: "https://example.test:8443",
        username: "fixture-user",
        password: "[PASSWORD]",
        autoSubmit: false,
        target: "document",
      },
      result: { booleanResult: true },
    })
    expect(JSON.stringify(diagnostics?.snapshot)).not.toContain("private-")
  },
)
