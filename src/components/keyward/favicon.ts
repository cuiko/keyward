import { iconHostsOf } from "@/lib/site"

// A popped-out window can browse thousands of sites. Keep only a few screens of results.
const MAX_ICONS = 256
type Icon = string | null

function faviconUrl(host: string): string {
  return `/_favicon/?pageUrl=${encodeURIComponent(`https://${host}/`)}&size=32`
}

class FaviconCache {
  private readonly icons = new Map<string, Icon | Promise<Icon>>()
  private defaultIcon?: Promise<Uint8Array>

  /** Undefined during a lookup. A settled miss (null) is a cache hit too. */
  cached(host: string): Icon | undefined {
    const entry = this.icons.get(host)
    return entry instanceof Promise ? undefined : entry
  }

  /** Share concurrent requests, then replace the promise with just the result. */
  lookup(host: string): Promise<Icon> {
    const existing = this.icons.get(host)
    if (existing !== undefined) return Promise.resolve(existing)
    if (this.icons.size >= MAX_ICONS) {
      const oldest = this.icons.keys().next().value
      if (oldest !== undefined) this.icons.delete(oldest)
    }
    const request = this.find(host).then(
      (icon) => {
        if (this.icons.get(host) === request) this.icons.set(host, icon)
        return icon
      },
      () => {
        if (this.icons.get(host) === request) this.icons.delete(host)
        return null
      },
    )
    this.icons.set(host, request)
    return request
  }

  /** Compare against the browser's default globe without requesting anything from a site. */
  private async find(host: string): Promise<Icon> {
    this.defaultIcon ??= this.bytes(faviconUrl("keyward.invalid")).catch(
      (error) => {
        this.defaultIcon = undefined
        throw error
      },
    )
    const fallback = await this.defaultIcon
    for (const candidate of iconHostsOf(host)) {
      const url = faviconUrl(candidate)
      const bytes = await this.bytes(url)
      if (
        bytes.length !== fallback.length ||
        bytes.some((byte, index) => byte !== fallback[index])
      )
        return url
    }
    return null
  }

  private async bytes(url: string): Promise<Uint8Array> {
    const response = await fetch(url)
    return new Uint8Array(await response.arrayBuffer())
  }
}

export const faviconCache = new FaviconCache()
