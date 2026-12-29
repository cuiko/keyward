import { afterEach, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it("shares in-flight requests, remembers misses and evicts older entries", async () => {
  const { faviconCache } = await import("./favicon")
  const fetchIcon = vi.fn(async () => new Response("default"))
  vi.stubGlobal("fetch", fetchIcon)
  const first = faviconCache.lookup("first.invalid")
  expect(faviconCache.cached("first.invalid")).toBeUndefined()
  expect(faviconCache.lookup("first.invalid")).toBe(first)
  expect(await first).toBeNull()
  expect(faviconCache.cached("first.invalid")).toBeNull()
  const requests = fetchIcon.mock.calls.length
  await faviconCache.lookup("first.invalid")
  expect(fetchIcon).toHaveBeenCalledTimes(requests)
  for (let index = 0; index < 255; index++)
    await faviconCache.lookup(`site${index}.invalid`)
  const atCapacity = fetchIcon.mock.calls.length
  expect(await faviconCache.lookup("first.invalid")).toBeNull()
  expect(fetchIcon).toHaveBeenCalledTimes(atCapacity)
  await faviconCache.lookup("site255.invalid")
  expect(faviconCache.cached("first.invalid")).toBeUndefined()
  expect(faviconCache.cached("site255.invalid")).toBeNull()
})

it("retries after a failed browser lookup without contacting a website", async () => {
  const { faviconCache } = await import("./favicon")
  const fetchIcon = vi
    .fn(async (url: string) => {
      expect(url.startsWith("/_favicon/")).toBe(true)
      return new Response(url.includes("keyward.invalid") ? "default" : "found")
    })
    .mockRejectedValueOnce(new Error("unavailable"))
  vi.stubGlobal("fetch", fetchIcon)
  expect(await faviconCache.lookup("example.com")).toBeNull()
  expect(await faviconCache.lookup("example.com")).toContain("example.com")
})

it("retries a failed candidate while keeping the default icon", async () => {
  const { faviconCache } = await import("./favicon")
  const fetchIcon = vi
    .fn(async () => new Response("found"))
    .mockResolvedValueOnce(new Response("default"))
    .mockRejectedValueOnce(new Error("unavailable"))
  vi.stubGlobal("fetch", fetchIcon)
  expect(await faviconCache.lookup("example.test")).toBeNull()
  expect(faviconCache.cached("example.test")).toBeUndefined()
  expect(await faviconCache.lookup("example.test")).toContain("example.test")
  expect(fetchIcon).toHaveBeenCalledTimes(3)
})

it.each(["resolve", "reject"] as const)(
  "ignores an evicted request when it settles late (%s)",
  async (outcome) => {
    const { faviconCache } = await import("./favicon")
    const pending = Promise.withResolvers<Response>()
    const fetchIcon = vi
      .fn(async () => new Response("default"))
      .mockResolvedValueOnce(new Response("default"))
      .mockReturnValueOnce(pending.promise)
    vi.stubGlobal("fetch", fetchIcon)
    const host = "first.invalid"
    const first = faviconCache.lookup(host)
    for (let index = 0; index < 256; index++)
      await faviconCache.lookup(`site${index}.invalid`)
    expect(await faviconCache.lookup(host)).toBeNull()
    if (outcome === "resolve") pending.resolve(new Response("old"))
    else pending.reject(new Error("unavailable"))
    await first
    expect(faviconCache.cached(host)).toBeNull()
  },
)
