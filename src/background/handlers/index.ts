import { ACTIVITY_PORT } from "@/lib/diagnostics"
import type { Handlers, PortHandlers } from "@/lib/messaging"
import type { AppleProvider } from "@/lib/providers/apple/apple-provider"
import type { HelperSession } from "@/lib/providers/apple/helper-session"
import type { BitwardenProvider } from "@/lib/providers/bitwarden/bitwarden-provider"
import {
  APPLE_PAIRING_PORT,
  type BackgroundApi,
  HTTP_AUTH_PORT,
  PASSKEY_PORT,
} from "../api"
import { HELPER_NOTIFICATIONS_PORT } from "../api/debug"
import type { ActivityMonitor } from "../diagnostics"
import type { HttpAuth } from "../http-auth"
import type { PasskeyPrompt } from "../passkey-prompt"
import type { PopupPromptLifecycle } from "../popup-prompt"
import type { Providers } from "../providers"
import type { SubmissionGate } from "../submission-gate"
import { appleHandlers } from "./apple"
import { bitwardenHandlers } from "./bitwarden"
import { codeSetupHandlers } from "./code-setup"
import { contentHandlers } from "./content"
import { debugHandlers } from "./debug"
import { generatorHandlers } from "./generator"
import { httpAuthHandlers } from "./http-auth"
import { menuHandlers } from "./menu"
import { passkeyHandlers } from "./passkeys"
import { popupItemHandlers } from "./popup-items"
import { popupNoteHandlers } from "./popup-notes"
import { popupSaveHandlers } from "./popup-save"
import { promptHandlers } from "./prompt"
import { transferHandlers } from "./transfer"
import { welcomeHandlers } from "./welcome"

/** The providers whose own requests, such as pairing or signing in, name them directly. */
export interface NamedProviders {
  apple: AppleProvider
  bitwarden: BitwardenProvider
}

/**
 * The background's answers to requests from the popup, the options page, the pages that set Keyward
 * up, the in-page overlays and the content scripts, one module per sender and subject. Only the requests of one provider reach
 * it by name; every other request goes through `providers`.
 */
export function createHandlers(
  providers: Providers,
  named: NamedProviders,
  httpAuth: HttpAuth,
  submissionGate: SubmissionGate | undefined,
  passkeyPrompt: PasskeyPrompt,
): Handlers<BackgroundApi> {
  return {
    ...popupItemHandlers(providers, {
      httpAuth,
      passkeyPrompt,
    }),
    ...popupNoteHandlers(providers),
    ...popupSaveHandlers(providers),
    ...transferHandlers(providers),
    ...codeSetupHandlers(providers),
    ...appleHandlers(named.apple),
    ...bitwardenHandlers(named.bitwarden, providers),
    ...generatorHandlers(),
    ...menuHandlers(providers),
    ...promptHandlers(providers),
    ...contentHandlers(providers, submissionGate),
    ...welcomeHandlers(),
    ...httpAuthHandlers(httpAuth),
    ...passkeyHandlers(passkeyPrompt),
    ...(__KEYWARD_DEBUG__ ? debugHandlers(named.apple.helper) : {}),
  }
}

/** A port stays open for the life of one prompt or one debug page. */
export function createPortHandlers({
  helper,
  httpAuth,
  passkeyPrompt,
  activity,
}: {
  helper: Pick<HelperSession, "cancelPairing" | "onNotification">
  httpAuth: PopupPromptLifecycle
  passkeyPrompt: PopupPromptLifecycle
  activity?: ActivityMonitor
}): PortHandlers {
  let pairingViews = 0
  const ports: PortHandlers = {
    [HTTP_AUTH_PORT]: { allow: "popup", connect: () => httpAuth.showing() },
    [PASSKEY_PORT]: { allow: "popup", connect: () => passkeyPrompt.showing() },
    [APPLE_PAIRING_PORT]: {
      allow: "popup",
      connect() {
        pairingViews++
        return () => {
          pairingViews--
          // A replacement view may open while an earlier pairing step finishes.
          if (!pairingViews)
            void helper.cancelPairing(() => pairingViews > 0).catch(() => {})
        }
      },
    },
  }

  if (__KEYWARD_DEBUG__) {
    if (activity) {
      ports[ACTIVITY_PORT] = { allow: "options", connect: activity.connect }
    }
    ports[HELPER_NOTIFICATIONS_PORT] = {
      allow: "options",
      connect(port) {
        const stop = helper.onNotification((command) => {
          try {
            port.postMessage(command)
          } catch {
            // The document can disappear before the disconnect event arrives.
            stop()
          }
        })
        return stop
      },
    }
  }
  return ports
}
