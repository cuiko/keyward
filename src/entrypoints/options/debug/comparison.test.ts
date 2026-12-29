import { expect, it } from "vitest"
import { comparison, previousExchange } from "./comparison"
import type { Entry } from "./use-protocol"

function exchange(sequence: number, body: Record<string, unknown>): Entry {
  return {
    sequence,
    id: String(sequence),
    startedAt: sequence,
    request: {
      kind: "rawQuery",
      cmd: 4,
      qid: "List",
      url: "outer.example.test",
      body,
      timeoutMs: 15000,
    },
    status: "success",
    response: { STATUS: 0 },
  }
}

it("matches the last request with the same transport, command and QID", () => {
  const first = exchange(1, {})
  const request = { cmd: 4, timeoutMs: 15000 }
  const entries: Entry[] = [
    exchange(5, {}),
    { ...exchange(4, {}), request: { kind: "refresh" } },
    {
      ...exchange(3, {}),
      request: { ...request, kind: "rawPlain", message: {} },
    },
    {
      ...exchange(2, {}),
      request: { ...request, kind: "rawQuery", body: {}, qid: "Other" },
    },
    first,
  ]
  expect(previousExchange(entries, 0)).toBe(first)
  expect(previousExchange(entries, 1)).toBeUndefined()
  expect(previousExchange(entries, 2)).toBeUndefined()
})

it("reports an omitted outer url separately from changes to body.URL", () => {
  const first = exchange(1, { URL: "first.example.test" })
  const next = exchange(2, { URL: "second.example.test" })
  if (next.request.kind !== "rawQuery") throw new Error("Expected a query")
  delete next.request.url
  expect(comparison(first, next)?.request).toEqual([
    { kind: "removed", field: "url" },
    { kind: "changed", field: "body.URL" },
  ])
  expect(comparison(next, first)?.request).toContainEqual({
    kind: "added",
    field: "url",
  })
})

it("identifies changes separately without duplicating values or counting reordered keys", () => {
  const first = exchange(1, {
    URL: "first.example.test",
    removed: true,
    nested: { a: 1, b: 2 },
  })
  const second: Entry = {
    ...exchange(2, {
      URL: "second.example.test",
      added: 0,
      nested: { b: 2, a: 1 },
    }),
    status: "success",
    response: { STATUS: 3 },
  }
  expect(comparison(first, second)).toEqual({
    request: [
      { kind: "changed", field: "body.URL" },
      { kind: "removed", field: "body.removed" },
      { kind: "added", field: "body.added" },
    ],
    response: [{ kind: "changed", field: "STATUS" }],
  })
})
