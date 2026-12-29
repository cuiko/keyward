import { VaultError } from "./providers/types"
import { isLoopbackHost } from "./site"

/** In display order. A default base URL marks services that can also be self-hosted. */
export const FORWARDING_INFO = {
  simplelogin: {
    name: "SimpleLogin",
    baseUrl: "https://app.simplelogin.io",
    needsDomain: false,
  },
  addyio: {
    name: "Addy.io",
    baseUrl: "https://app.addy.io",
    needsDomain: true,
  },
  fastmail: {
    name: "Fastmail",
    label: "Fastmail Masked Email",
    needsDomain: false,
  },
  firefoxRelay: { name: "Firefox Relay", needsDomain: false },
  duckduckgo: {
    name: "DuckDuckGo",
    label: "DuckDuckGo Email Protection",
    needsDomain: false,
  },
  forwardEmail: { name: "ForwardEmail", needsDomain: true },
} as const

export type ForwardingService = keyof typeof FORWARDING_INFO
export const FORWARDING_SERVICES: readonly ForwardingService[] = Object.keys(
  FORWARDING_INFO,
) as ForwardingService[]
export const SERVICE_NAMES: [ForwardingService, string][] = []
export const DEFAULT_BASE_URLS: Partial<Record<ForwardingService, string>> = {}
for (const id of FORWARDING_SERVICES) {
  const service = FORWARDING_INFO[id]
  SERVICE_NAMES.push([id, "label" in service ? service.label : service.name])
  if ("baseUrl" in service) DEFAULT_BASE_URLS[id] = service.baseUrl
}

export type AliasMethod = ForwardingService | "plusEmail" | "catchAll"

export function isForwardingService(
  value: unknown,
): value is ForwardingService {
  return typeof value === "string" && Object.hasOwn(FORWARDING_INFO, value)
}

/** What the user entered for one service; each service keeps its own, so a key goes only to its service. */
export interface ForwardingSettings {
  apiKey: string
  /** Required by Addy.io and ForwardEmail. */
  domain: string
  /** A self-hosted SimpleLogin or Addy.io server; empty for the service's own. */
  baseUrl: string
  /** Only send the current hostname when explicitly enabled for this service. */
  includeWebsite?: boolean
}

export function needsForwardingDomain(service: ForwardingService) {
  return FORWARDING_INFO[service].needsDomain
}

export const emptyForwardingSettings: ForwardingSettings = {
  apiKey: "",
  domain: "",
  baseUrl: "",
}

export function normalizedBaseUrl(
  service: ForwardingService,
  raw?: string,
): string {
  const candidate = (raw?.trim() || DEFAULT_BASE_URLS[service] || "").replace(
    /\/+$/,
    "",
  )
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new VaultError("Invalid forwarding service URL", "invalidSite")
  }
  // The API key travels in a header, so plain HTTP is only for a server on this computer.
  const secure =
    parsed.protocol === "https:" ||
    (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname))
  if (
    !secure ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw new VaultError("Invalid forwarding service URL", "invalidSite")
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "")
}

export function isAliasDomain(domain: string): boolean {
  return (
    domain.includes(".") &&
    domain.length <= 253 &&
    domain
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  )
}

export function isAliasAddress(address: string): boolean {
  const [local, domain, ...extra] = address.split("@")
  return (
    !!local &&
    !!domain &&
    extra.length === 0 &&
    address.length <= 254 &&
    local.length <= 64 &&
    !/[\s<>,;:"]/.test(local) &&
    !local.startsWith(".") &&
    !local.endsWith(".") &&
    !local.includes("..") &&
    isAliasDomain(domain)
  )
}

export function validForwardingUrl(service: ForwardingService, url: string) {
  try {
    normalizedBaseUrl(service, url)
    return true
  } catch {
    return false
  }
}
