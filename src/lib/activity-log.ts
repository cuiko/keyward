import type { Activity, ActivityStats, Diagnostics } from "./diagnostics"

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR"

/** Messages are written at the decision point. Dynamic values go through the field policy. */
export const LOG_MESSAGES = {
  "toolbar.reuse": [
    "Reused matches for the active tab",
    "复用当前标签页的匹配结果",
  ],
  "toolbar.superseded": [
    "A newer tab refresh replaced this lookup",
    "标签页再次刷新，忽略上一次查询结果",
  ],
  "apple.phase": ["Apple Passwords session changed", "Apple 密码会话状态变化"],
  "vault.locked": ["Vault locked", "密码库已锁定"],
  "sync.joined": ["Joined a sync already in progress", "复用正在进行的同步"],
  "sync.retry": [
    "Items changed during download, retrying sync",
    "下载时条目发生变化，重新同步",
  ],
  "sync.unchanged": [
    "Server revision is unchanged, skipped download",
    "服务器版本未变，跳过下载",
  ],
  "sync.fallback": [
    "Revision check unavailable, requesting full sync",
    "无法检查服务器版本，改为完整同步",
  ],
  "sync.failed": [
    "Background refresh failed, kept the local copy",
    "后台刷新失败，保留本地副本",
  ],
  "worker.restart": ["Background worker restarted", "扩展后台已重启"],
} as const

export type LogMessage = keyof typeof LOG_MESSAGES

type Context = { host?: string; parentId?: number; fields?: ActivityStats }

/** Log events without inventing a request or response. Only stable names go to the report. */
export class ActivityLogger {
  constructor(
    private readonly journal: Diagnostics,
    private readonly channel: Activity["channel"],
    private readonly source: string,
  ) {}

  debug(message: LogMessage, context?: Context) {
    this.write("DEBUG", message, context)
  }
  info(message: LogMessage, context?: Context) {
    this.write("INFO", message, context)
  }
  warn(message: LogMessage, context?: Context) {
    this.write("WARN", message, context)
  }
  error(message: LogMessage, context?: Context) {
    this.write("ERROR", message, context)
  }

  private write(level: LogLevel, operation: LogMessage, context?: Context) {
    this.journal.event({
      level,
      operation,
      channel: this.channel,
      source: this.source,
      host: context?.host,
      parentId: context?.parentId,
      params: context?.fields,
    })
  }
}
