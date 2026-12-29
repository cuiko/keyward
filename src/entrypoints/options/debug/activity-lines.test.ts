import { expect, it } from "vitest"
import type { LogEntry } from "@/lib/diagnostics"
import {
  activityLine,
  activityMessage,
  activitySummary,
  logLevel,
} from "./activity-lines"

const entry: LogEntry = {
  id: 1,
  startedAt: 0,
  channel: "match",
  source: "background",
  operation: "vault.match",
  status: "ok",
}

it("warns when all three vaults are locked even though matching completed", () => {
  const locked: LogEntry = {
    ...entry,
    result: {
      queried: 0,
      configured: 3,
      locked: 3,
      ready: 0,
      vaults: 3,
      excluded: 0,
      matches: 0,
    },
  }
  expect(logLevel(locked)).toBe("WARN")
  const line = activityLine(locked, "zh-CN")
  expect(line).toContain("锁定")
  expect(line).toContain("3")
})

it("identifies site rules when they exclude every configured vault", () => {
  const excluded: LogEntry = {
    ...entry,
    result: {
      configured: 2,
      excluded: 2,
      vaults: 0,
      locked: 0,
      ready: 0,
      queried: 0,
      matches: 0,
    },
  }
  expect(logLevel(excluded)).toBe("WARN")
  expect(activityLine(excluded, "zh-CN")).toContain("站点规则")
})

it("keeps the session request kind and returned phase searchable", () => {
  const line = activityLine(
    {
      ...entry,
      channel: "runtime",
      source: "options",
      operation: "options.appleSession",
      params: { kind: "state" },
      result: { phase: "disabled" },
    },
    "en",
  )
  expect(line).toContain("options.appleSession")
  expect(line).toMatch(/kind\W+state/)
  expect(line).toMatch(/phase\W+disabled/)
})

it("reports a failed HTTP vault sync with its method and status code", () => {
  const failed: LogEntry = {
    ...entry,
    channel: "http",
    source: "bitwarden",
    operation: "vault.sync",
    method: "GET",
    status: "error",
    httpStatus: 500,
    error: "http",
  }
  expect(logLevel(failed)).toBe("ERROR")
  const line = activityLine(failed, "en")
  expect(line).toContain("GET")
  expect(line).toContain("vault.sync")
  expect(line).toContain("500")
})

it("escapes embedded line breaks so a local search cannot forge a second log entry", () => {
  const line = activityLine(
    {
      ...entry,
      channel: "runtime",
      source: "popup",
      operation: "popup.search",
      params: { query: "first line\r\n[ERROR] forged entry" },
      matchedLogins: [{ username: "fixture-user@example.test" }],
    },
    "en",
  )
  expect(line).toContain("fixture-user@example.test")
  expect(line).toContain("first line")
  expect(line).toContain("\\n")
  expect(line).toContain("forged entry")
  expect(line).not.toMatch(/[\r\n]/)
})

const page: LogEntry = {
  ...entry,
  channel: "runtime",
  source: "contentScript",
  operation: "content.init",
  params: { isTopFrame: false },
  result: {
    active: true,
    menuTrigger: "focus",
    scanCodes: false,
    takeOverPasskeys: false,
    fieldCount: 7,
  },
}

it("explains the frame and menu trigger once while keeping all fields searchable", () => {
  const short = activityMessage(page, "en", false)
  expect(short).toContain("Subframe")
  expect(short).toContain("menu opens on focus")
  expect(short).not.toMatch(
    /isTopFrame|fieldCount|active=|menuTrigger|scanCodes/,
  )
  expect(activityLine(page, "en")).toContain('menuTrigger="focus"')
  expect(activityLine(page, "en")).toContain("fieldCount=7")
  expect(activityLine(page, "en")).toContain("scanCodes=false")
  const inactive = { ...page, result: { ...page.result, active: false } }
  expect(activitySummary(inactive, "zh-CN")).toBe("此页面未启用填充")
  expect(activitySummary(inactive, "en")).not.toMatch(/focus|locked|rules/)
})

it("turns null notices and false answers into distinct page actions", () => {
  const ready: LogEntry = {
    ...page,
    operation: "content.ready",
    result: { responseType: "null" },
  }
  expect(activityMessage(ready, "zh-CN", false)).toContain("页面脚本已就绪")
  expect(activityMessage(ready, "en", false)).not.toContain("responseType")
  expect(activityLine(ready, "en")).toContain('responseType="null"')
  const codes = {
    ...page,
    operation: "content.hasCodes",
    result: { booleanResult: false },
  }
  expect(activityMessage(codes, "en", false)).toBe(
    "Subframe  Code menu unavailable",
  )
  expect(
    activitySummary({ ...codes, result: { booleanResult: true } }, "zh-CN"),
  ).toBe("可显示验证码菜单")
  const field: LogEntry = {
    ...page,
    channel: "page",
    operation: "fieldInfo",
    result: { hasField: true, asksForPassword: true, fieldCount: 4 },
  }
  expect(activitySummary(field, "en")).toBe("Password field is empty")
  expect(
    activitySummary({ ...field, result: { hasField: false } }, "zh-CN"),
  ).toContain("未检测到")
})

it("distinguishes a real zero from skipped lookups and absent counts", () => {
  const looked = {
    ...entry,
    result: { queried: 1, vaults: 1, configured: 1, ready: 1, matches: 0 },
  }
  expect(activityMessage(looked, "en", false)).toBe(
    "Queried 1 vault, found 0 matches",
  )
  expect(activityLine(looked, "en")).toContain("matches=0")
  expect(activitySummary({ ...entry, result: { queried: 0 } }, "en")).toContain(
    "skipped lookup",
  )
  expect(activitySummary({ ...entry, result: { queried: 1 } }, "en")).toBe(
    "Queried 1 vault",
  )
  expect(
    activitySummary(
      { ...entry, result: { queried: 1, matches: Number.NaN } },
      "en",
    ),
  ).toBe("Queried 1 vault")
})

it("keeps lookup warnings, deduplication and zero-valued rule codes together", () => {
  const row = {
    ...entry,
    operation: "vault.lookup",
    result: {
      duplicates: 1,
      codeLookupFailed: true,
      defaultMatch: 0,
      matches: 1,
    },
  }
  expect(logLevel(row)).toBe("WARN")
  const short = activityMessage(row, "en", false)
  expect(short).toContain("Code lookup failed")
  expect(short).toContain("1 duplicate login")
  expect(short).toContain("1 match")
  expect(short).toContain("defaultMatch=0")
  expect(short).not.toMatch(/duplicates=|codeLookupFailed=|matches=/)
})

it("explains an unavailable helper and keeps summaries independent of local identifiers", () => {
  const row: LogEntry = {
    ...page,
    operation: "options.appleSession",
    params: { kind: "state", username: "fixture-private-user" },
    result: { phase: "unavailable", problem: "otherExtension", hasError: true },
    host: "fixture-private-site.test",
    matchedLogins: [{ username: "fixture-private-account" }],
  }
  expect(activitySummary(row, "en")).toContain("does not allow this extension")
  expect(activitySummary(row, "zh-CN")).not.toContain("fixture-private")
  expect(activityMessage(row, "zh-CN", false)).not.toMatch(/phase=|problem=/)
  expect(activityLine(row, "en")).toContain('phase="unavailable"')
})

it("never reports a body timeout as a successful HTTP request after receiving 200 headers", () => {
  const response: LogEntry = {
    ...entry,
    channel: "http",
    operation: "vault.sync",
    method: "GET",
    httpStatus: 200,
  }
  expect(activityMessage(response, "en", false)).toContain("200 · OK")
  const timeout: LogEntry = { ...response, status: "error", error: "timeout" }
  expect(activityLine(timeout, "en")).toContain("timed out")
  expect(activityMessage(timeout, "zh-CN", false)).toContain("请求超时")
  expect(activityLine(timeout, "en")).not.toContain("200 · OK")
  expect(activityLine(timeout, "en")).toContain("200 · Error")
  expect(
    activityLine({ ...timeout, httpStatus: 500, error: "http" }, "en"),
  ).toContain("500 · Error")
})

it("distinguishes native passkey handoff from a failed passkey response", () => {
  const request: LogEntry = {
    ...page,
    operation: "content.passkeyGet",
    params: { requestId: "[REDACTED]" },
    result: { passkeyOutcome: "fallback", fieldCount: 1 },
  }
  expect(activityMessage(request, "en", false)).toBe(
    "Handed passkey request to the browser",
  )
  const failed: LogEntry = {
    ...request,
    result: { passkeyOutcome: "error", hasError: true, fieldCount: 3 },
  }
  expect(logLevel(failed)).toBe("ERROR")
  expect(activityMessage(failed, "zh-CN", false)).toBe("通行密钥请求失败")
})

it("explains a real dismissal, a stale close and older logs with no outcome", () => {
  const close: LogEntry = {
    ...page,
    operation: "content.closeMenu",
    params: { hasMenuToken: true },
    result: { dismissed: true, responseType: "null" },
  }
  expect(activitySummary(close, "zh-CN")).toBe("已关闭当前填充菜单")
  expect(activityMessage(close, "en", false)).toContain(
    "Closed the current field menu",
  )
  const skipped: LogEntry = {
    ...close,
    result: { dismissed: false, responseType: "null" },
  }
  expect(activitySummary(skipped, "zh-CN")).toContain(
    "不匹配或菜单已关闭，已忽略",
  )
  expect(activityMessage(skipped, "en", false)).not.toMatch(
    /responseType|dismissed=|REDACTED/,
  )
  expect(activityLine(skipped, "en")).toContain("dismissed=false")
  expect(activityLine(skipped, "en")).toContain("hasMenuToken=true")
  expect(
    activitySummary({ ...close, result: { responseType: "null" } }, "en"),
  ).toBe("Requested field menu dismissal")
})

it("distinguishes skipped, empty, filtered and merged lookups without guessing from zero results", () => {
  const search: LogEntry = {
    ...entry,
    operation: "vault.search",
    source: "apple",
  }
  const summary = (stats: LogEntry["result"]) =>
    activitySummary({ ...search, result: stats }, "zh-CN")
  expect(summary({ matches: 0 })).toBe("匹配 0 条")
  expect(summary({ siteQuery: false, matches: 0 })).toContain(
    "未查询 Apple 助手",
  )
  expect(summary({ hosts: 0, skippedHosts: 1 })).toContain("未发送登录查询")
  expect(summary({ listed: 0, matches: 0 })).toContain("助手返回 0 条")
  expect(
    summary({
      listed: 3,
      invalidEntries: 1,
      neverSavedEntries: 1,
      siteFiltered: 1,
      matches: 0,
    }),
  ).toMatch(/格式异常.*永不保存.*等效域名不符.*匹配 0 条/)
  const result = { listed: 2, duplicates: 1, portCollisions: 1, matches: 1 }
  expect(summary(result)).toMatch(
    /助手返回 2 条.*合并了 1 条.*仅端口不同.*匹配 1 条/,
  )
  expect(logLevel({ ...search, result })).toBe("WARN")
  expect(logLevel({ ...search, result: { listed: 0, matches: 0 } })).toBe(
    "INFO",
  )
})

it("explains cache omissions and Host rule misses separately", () => {
  const row: LogEntry = {
    ...entry,
    operation: "vault.lookup",
    source: "bitwarden",
    result: {
      cacheHit: true,
      candidates: 3,
      cachedUnreadable: 2,
      disabledLogins: 1,
      portMismatches: 1,
      matches: 0,
    },
  }
  expect(activitySummary(row, "zh-CN")).toMatch(
    /内存缓存.*候选 3 条.*缺少 2 条.*端口不符.*已禁用匹配.*匹配 0 条/,
  )
  expect(activityLine(row, "en")).toContain("portMismatches=1")
  expect(logLevel(row)).toBe("WARN")
})

it("distinguishes empty Apple results from session expiry and unreadable replies", () => {
  const query: LogEntry = {
    ...entry,
    channel: "apple",
    operation: "GetLoginNamesForUrl",
    cmd: 4,
  }
  expect(
    activitySummary(
      { ...query, result: { queryStatus: 3, entries: 0 } },
      "zh-CN",
    ),
  ).toBe("助手返回 0 条")
  expect(
    activitySummary(
      {
        ...query,
        status: "error",
        error: "locked",
        result: { queryStatus: 9 },
      },
      "zh-CN",
    ),
  ).toContain("会话已失效")
  expect(
    activitySummary(
      { ...query, status: "error", error: "invalidResponse" },
      "zh-CN",
    ),
  ).toContain("无法读取有效回复")
})
