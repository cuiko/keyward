import { diagnostics } from "@/lib/diagnostics"
import {
  DEFAULT_BASE_URLS,
  FORWARDING_INFO,
  type ForwardingService,
  isAliasAddress,
  isAliasDomain,
  needsForwardingDomain,
  normalizedBaseUrl,
} from "./email-forwarding"
import { isRecord, recordAt } from "./guards"
import { VaultError } from "./providers/types"
import { fetchService } from "./service-http"

interface ForwardingConfig {
  service: ForwardingService
  apiKey: string
  /** Required for Addy.io and ForwardEmail; optional/unused for others. */
  domain?: string
  /** Optional custom self-hosted base URL for SimpleLogin or Addy.io. */
  baseUrl?: string
  /** Optional active site hostname for alias note/description context. */
  website?: string
}

function requireAlias(value: unknown, service: ForwardingService): string {
  if (typeof value !== "string" || !value)
    throw new VaultError(
      `${FORWARDING_INFO[service].name} returned no alias`,
      "alias.response",
    )
  return value
}

function randomAliasLocalPart(length = 10): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")
}

async function requestJson(
  service: ForwardingService,
  url: string,
  {
    headers,
    payload,
    method = "POST",
  }: {
    headers: Record<string, string>
    payload?: Record<string, unknown>
    method?: "GET" | "POST"
  },
): Promise<Record<string, unknown>> {
  // A timed-out creation may already have succeeded. Never retry automatically.
  const signal = AbortSignal.timeout(15_000)
  const span = diagnostics.enabled
    ? diagnostics.begin({
        channel: "http",
        source: "aliases",
        operation:
          service === "fastmail" && method === "GET"
            ? "Fastmail · session"
            : FORWARDING_INFO[service].name,
        method,
      })
    : undefined
  let response: Response | undefined
  let text: string
  try {
    response = await fetchService(url, {
      method,
      headers: payload
        ? { "Content-Type": "application/json", ...headers }
        : headers,
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal,
    })
    text = await response.text()
  } catch (error) {
    span?.finish({
      status: "error",
      httpStatus: response?.status,
      error: signal.aborted ? "timeout" : "network",
    })
    throw new VaultError(
      "Alias request failed",
      signal.aborted ? "alias.timeout" : "network",
      { cause: error },
    )
  }
  const httpStatus = response.status
  if (!response.ok) span?.finish({ status: "error", httpStatus, error: "http" })
  if (response.status === 401 || response.status === 403)
    throw new VaultError("Alias credentials rejected", "alias.auth")
  if (response.status === 429)
    throw new VaultError("Alias request rate limited", "alias.rate")
  if (!response.ok)
    throw new VaultError("Alias request rejected", "alias.response")
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    span?.finish({ status: "error", httpStatus, error: "invalidResponse" })
    throw new VaultError("Malformed alias response", "alias.response")
  }
  if (!isRecord(parsed)) {
    span?.finish({ status: "error", httpStatus, error: "invalidResponse" })
    throw new VaultError("Invalid alias response", "alias.response")
  }
  span?.finish({ status: "ok", httpStatus })
  return parsed
}

interface AliasRequest {
  apiKey: string
  domain: string
  baseUrl: string
  website: string
  note: string
}

const providers: Record<
  ForwardingService,
  (request: AliasRequest) => Promise<string>
> = {
  async simplelogin({ baseUrl, apiKey, website, note }) {
    const query = website ? `?hostname=${encodeURIComponent(website)}` : ""
    const body = await requestJson(
      "simplelogin",
      `${baseUrl}/api/alias/random/new${query}`,
      {
        headers: { Authentication: apiKey },
        payload: { note },
      },
    )
    return requireAlias(body.email, "simplelogin")
  },

  async addyio({ baseUrl, apiKey, domain, note }) {
    const body = await requestJson("addyio", `${baseUrl}/api/v1/aliases`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "X-Requested-With": "XMLHttpRequest",
      },
      payload: { domain, description: note },
    })
    return requireAlias(recordAt(body, "data")?.email, "addyio")
  },

  async fastmail({ apiKey, website, note }) {
    const capability = "https://www.fastmail.com/dev/maskedemail"
    const headers = { Authorization: `Bearer ${apiKey}` }
    const session = await requestJson(
      "fastmail",
      "https://api.fastmail.com/jmap/session",
      {
        method: "GET",
        headers: { ...headers, "Content-Type": "application/json" },
      },
    )
    const apiUrl = session.apiUrl
    const accountId = recordAt(session, "primaryAccounts")?.[capability]
    if (
      typeof apiUrl !== "string" ||
      !apiUrl.startsWith("https://") ||
      typeof accountId !== "string"
    ) {
      throw new VaultError(
        "Fastmail session lacked Masked Email access",
        "alias.auth",
      )
    }
    const jmap = await requestJson("fastmail", apiUrl, {
      headers,
      payload: {
        using: ["urn:ietf:params:jmap:core", capability],
        methodCalls: [
          [
            "MaskedEmail/set",
            {
              accountId,
              create: {
                "keyward-alias": {
                  state: "enabled",
                  forDomain: website,
                  description: note,
                },
              },
            },
            "0",
          ],
        ],
      },
    })
    const responses = jmap.methodResponses
    const first: unknown = Array.isArray(responses) ? responses[0] : null
    const result: unknown = Array.isArray(first) ? first[1] : null
    const created = recordAt(recordAt(result, "created"), "keyward-alias")
    return requireAlias(created?.email, "fastmail")
  },

  async firefoxRelay({ apiKey, website }) {
    const body = await requestJson(
      "firefoxRelay",
      "https://relay.firefox.com/api/v1/relayaddresses/",
      {
        headers: { Authorization: `Token ${apiKey}` },
        payload: {
          enabled: true,
          generated_for: website,
          description: website,
        },
      },
    )
    return requireAlias(body.full_address, "firefoxRelay")
  },

  async duckduckgo({ apiKey }) {
    const body = await requestJson(
      "duckduckgo",
      "https://quack.duckduckgo.com/api/email/addresses",
      { headers: { Authorization: `Bearer ${apiKey}` } },
    )
    const address = requireAlias(body.address, "duckduckgo")
    return address.includes("@") ? address : `${address}@duck.com`
  },

  async forwardEmail({ apiKey, domain, note }) {
    const body = await requestJson(
      "forwardEmail",
      `https://api.forwardemail.net/v1/domains/${encodeURIComponent(domain)}/aliases`,
      {
        headers: { Authorization: `Basic ${btoa(`${apiKey}:`)}` },
        payload: { name: randomAliasLocalPart(), description: note },
      },
    )
    const name = requireAlias(body.name, "forwardEmail")
    return name.includes("@") ? name : `${name}@${domain}`
  },
}

/** Creates one forwarded email alias via the user's configured provider API. */
export async function createForwardedAlias(
  config: ForwardingConfig,
): Promise<string> {
  const { service, website = "" } = config
  const apiKey = config.apiKey.trim()
  if (!apiKey) throw new VaultError("An API key is required", "invalidInput")
  const baseUrl = DEFAULT_BASE_URLS[service]
    ? normalizedBaseUrl(service, config.baseUrl)
    : ""
  const domain = config.domain?.trim() ?? ""
  if (needsForwardingDomain(service) && !isAliasDomain(domain)) {
    throw new VaultError(
      `${FORWARDING_INFO[service].name} requires a domain`,
      "invalidInput",
    )
  }
  const alias = (
    await providers[service]({
      apiKey,
      baseUrl,
      domain,
      website,
      note: website ? `Generated for ${website}` : "",
    })
  ).trim()
  if (!isAliasAddress(alias))
    throw new VaultError("Invalid forwarded address", "alias.response")
  return alias
}
