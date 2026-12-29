import { currentLanguage } from "@/lib/i18n"

export const inPanel =
  globalThis.window?.parent !== globalThis.window &&
  new URLSearchParams(location.search).has("panel")

/** The settings page shown, named by the address's hash, such as "vaults" or "onboard". */
export function currentHash(): string {
  const page = location.hash.replace(/^#/, "").split("?")[0] ?? ""
  // Keep links to the previous locations of the global preferences working.
  if (page === "fill" || location.hash === "#vaults?section=save")
    return "general"
  return page
}

export function navigate(hash: string): void {
  location.hash = hash
}

export function debugTitle() {
  return currentLanguage() === "zh-CN" ? "协议调试" : "Protocol debug"
}

export function activityTitle() {
  return currentLanguage() === "zh-CN" ? "插件调试" : "Extension debug"
}
