import { dequal } from "dequal/lite"
import type { ContentScriptContext } from "wxt/utils/content-script-context"
import { type ContentConfig, callBackground } from "@/background/api"

/** How a frame behaves until the background has configured it. */
const UNCONFIGURED: ContentConfig = {
  active: false,
  scanCodes: false,
  menuTrigger: "click",
  takeOverPasskeys: false,
  bitwardenPasskeys: false,
  theme: "system",
  language: "en",
}

/**
 * This frame's configuration, which follows the settings and the connected vaults. It is asked for
 * again whenever either changes; only the answer to the latest request is applied.
 */
export class ContentConfiguration {
  private config = UNCONFIGURED
  private requests = 0

  constructor(
    private readonly ctx: ContentScriptContext,
    /** Applies a new configuration; `current` already returns it. */
    private readonly apply: (
      config: ContentConfig,
      previous: ContentConfig,
    ) => void,
  ) {}

  get current(): ContentConfig {
    return this.config
  }

  async load(): Promise<void> {
    const request = ++this.requests
    const config = await callBackground("content.init", null).catch(() => null)
    if (!config || request !== this.requests || this.ctx.isInvalid) return
    const previous = this.config
    // Messages clone arrays. Reuse unchanged field rules so a vault sync doesn't rescan the DOM.
    if (config.fieldRoles && dequal(config.fieldRoles, previous.fieldRoles))
      config.fieldRoles = previous.fieldRoles
    this.config = config
    this.apply(config, previous)
  }

  /** The answer to a question about this configuration, or null when a newer one was asked for meanwhile. */
  async whileCurrent<T>(answer: Promise<T>): Promise<T | null> {
    const request = this.requests
    const value = await answer
    return request === this.requests ? value : null
  }
}
