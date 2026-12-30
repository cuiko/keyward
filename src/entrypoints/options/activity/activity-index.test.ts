import { expect, it } from "vitest"
import type { LogEntry } from "@/lib/diagnostics"
import { ActivityIndex } from "./activity-index"
import { mergeActivity } from "./use-activity"

const root: LogEntry = {
  id: 1,
  startedAt: 0,
  channel: "runtime",
  source: "popup",
  operation: "popup.state",
  status: "pending",
}
const match: LogEntry = {
  ...root,
  id: 2,
  parentId: 1,
  channel: "match",
  operation: "vault.match",
}
const lookup: LogEntry = {
  ...match,
  id: 4,
  parentId: 2,
  operation: "vault.lookup",
  status: "ok",
}
const unrelated: LogEntry = { ...root, id: 3, status: "error" }
const snapshot = {
  limitMb: 5,
  bytesUsed: 500,
  entries: [lookup, unrelated, match, root],
  recording: true,
  dropped: 0,
}

it("finds the same ordered family from any depth without including concurrent operations", () => {
  const index = new ActivityIndex(snapshot.entries)
  expect(index.select({ query: "", channel: "all" }).errors).toBe(1)
  for (const id of [1, 2, 4])
    expect(index.chain(id)).toEqual([root, match, lookup])
  expect(index.chain(3)).toBeUndefined()
})

it("inserts late outcomes at their original positions even before the previous oldest row", () => {
  const early = { ...snapshot, entries: [lookup, match] }
  const late = mergeActivity(early, {
    ...snapshot,
    oldestId: 1,
    entries: [unrelated, root],
  })
  expect(late.entries).toEqual(snapshot.entries)
})

it("merges completions, evictions and appends, and accepts a full clear or fresh connection", () => {
  const done = { ...match, status: "ok" as const }
  const newest = { ...root, id: 5 }
  const merged = mergeActivity(snapshot, {
    ...snapshot,
    recording: true,
    dropped: 1,
    oldestId: 2,
    entries: [newest, done],
  })
  expect(merged.entries).toEqual([newest, lookup, unrelated, done])
  expect(
    mergeActivity(merged, { ...snapshot, bytesUsed: 0, entries: [] }).entries,
  ).toEqual([])
  expect(mergeActivity(merged, snapshot)).toEqual(snapshot)
})

it("counts warnings and errors after phrase, channel and duration filters but before severity", () => {
  const warning: LogEntry = {
    ...match,
    status: "ok",
    durationMs: 250,
    params: { query: "blue sky" },
    result: { queried: 0 },
  }
  const error: LogEntry = {
    ...warning,
    id: 3,
    status: "error",
    durationMs: 251,
  }
  const index = new ActivityIndex([
    { ...error, id: 6, channel: "runtime" },
    { ...error, id: 5, params: { query: "blue cloudy sky" } },
    { ...warning, id: 4, durationMs: undefined },
    error,
    warning,
  ])
  expect(
    index.select({
      query: '"Blue sky" >=250ms',
      channel: "match",
      severity: "WARN",
    }),
  ).toEqual({ matches: [warning], warnings: 1, errors: 1 })
  expect(
    index.select({
      query: '"blue sky" >250ms',
      channel: "match",
      severity: "ERROR",
    }),
  ).toEqual({ matches: [error], warnings: 0, errors: 1 })
})

it("compares a filtered failure with the last completed call for the same target", () => {
  const success: LogEntry = {
    ...root,
    channel: "http",
    source: "bitwarden",
    operation: "vault.sync",
    method: "GET",
    status: "ok",
    httpStatus: 200,
  }
  const failure: LogEntry = {
    ...success,
    id: 5,
    status: "error",
    httpStatus: 500,
  }
  const index = new ActivityIndex([
    failure,
    { ...success, id: 4, status: "pending" },
    { ...success, id: 3, method: "POST" },
    { ...success, id: 2, operation: "vault.revisionDate" },
    success,
  ])
  const filtered = index.select({
    query: "vault.sync",
    channel: "http",
    severity: "ERROR",
  })
  expect(filtered.matches).toEqual([failure])
  expect(index.previous(failure)).toBe(success)
})

it("points through an active filter to a concrete child failure before other warnings", () => {
  const parent = { ...root, status: "ok" as const }
  const merged = { ...lookup, result: { portCollisions: 1, duplicates: 1 } }
  const failed: LogEntry = {
    ...lookup,
    id: 5,
    parentId: 4,
    status: "error",
    error: "timeout",
  }
  const index = new ActivityIndex([failed, merged, unrelated, match, parent])
  expect(
    index.select({ query: "popup.state", channel: "runtime" }).matches,
  ).toEqual([parent, unrelated])
  expect(index.finding(parent)).toBe(failed)
  expect(index.finding(unrelated)).toBeUndefined()
  expect(index.finding(merged)).toBeUndefined()
  expect(new ActivityIndex([merged, match, parent]).finding(parent)).toBe(
    merged,
  )
})
