import { isRecord } from "@/lib/guards"
import type { Handlers, Sender } from "@/lib/messaging"
import type { HelperSession } from "@/lib/providers/apple/helper-session"
import { VaultError } from "@/lib/providers/types"
import type { DebugApi } from "../api/debug"
import { requireText } from "./validation"

type DebugSession = Pick<
  HelperSession,
  | "getState"
  | "ensureConnected"
  | "startPairing"
  | "submitCode"
  | "lock"
  | "cancelPairing"
  | "ask"
  | "post"
  | "exchange"
>

function command(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new VaultError("Invalid command", "invalidInput")
  return value
}

function requestKey(sender: Sender, requestId: unknown) {
  const id = requireText(requestId, "requestId", 128)
  if (!id) throw new VaultError("Missing request ID", "invalidInput")
  return `${sender.documentId ?? sender.tab?.id}:${id}`
}

/** Only the options page in a debug build has access to the session transport. */
export function debugHandlers(helper: DebugSession): Handlers<DebugApi> {
  const pending = new Map<string, AbortController>()
  return {
    "options.appleSession": {
      allow: ["options"],
      handle: async (request: Record<string, unknown>) => {
        switch (request.kind) {
          case "state":
            break
          case "refresh":
            if (helper.getState().phase !== "disabled")
              await helper.ensureConnected()
            break
          case "startPairing":
            await helper.startPairing(false)
            break
          case "cancelPairing":
            await helper.cancelPairing()
            break
          case "submitCode": {
            const code = requireText(request.code, "code", 6)
            if (!/^\d{6}$/.test(code))
              throw new VaultError("Invalid pairing code", "invalidInput")
            await helper.submitCode(code)
            break
          }
          case "lock":
            helper.lock()
            break
          default:
            throw new VaultError("Unknown session action", "invalidInput")
        }
        return helper.getState()
      },
    },
    "options.cancelAppleProtocol": {
      allow: ["options"],
      handle: ({ requestId }, sender) => {
        const controller = pending.get(requestKey(sender, requestId))
        if (!controller || controller.signal.aborted) return false
        controller.abort(new VaultError("Request cancelled", "cancelled"))
        return true
      },
    },
    "options.appleProtocol": {
      allow: ["options"],
      handle: async (request: Record<string, unknown>, sender) => {
        const { kind } = request
        const cmd = command(request.cmd)
        if (kind === "rawPost") {
          if (!isRecord(request.message))
            throw new VaultError("Invalid message", "invalidInput")
          await helper.ensureConnected()
          helper.post({ ...request.message, cmd })
          return null
        }
        if (kind !== "rawPlain" && kind !== "rawQuery")
          throw new VaultError("Unknown transport", "invalidInput")
        const { timeoutMs, replyCmd } = request
        if (
          typeof timeoutMs !== "number" ||
          !Number.isInteger(timeoutMs) ||
          timeoutMs <= 0 ||
          timeoutMs > 2147483647
        )
          throw new VaultError("Invalid timeout", "invalidInput")
        const key = requestKey(sender, request.requestId)
        if (pending.has(key))
          throw new VaultError("Duplicate request ID", "invalidInput")
        const controller = new AbortController()
        const options = {
          timeoutMs,
          ...(replyCmd === undefined ? {} : { replyCmd: command(replyCmd) }),
          signal: controller.signal,
        }
        // Register before connection or encryption starts. Cancellation also prevents a late send.
        pending.set(key, controller)
        try {
          if (kind === "rawPlain") {
            if (!isRecord(request.message))
              throw new VaultError("Invalid message", "invalidInput")
            return await helper.ask({ ...request.message, cmd }, options)
          }
          const qid = requireText(request.qid, "qid", 256)
          if (!qid.trim() || !isRecord(request.body))
            throw new VaultError("Invalid query", "invalidInput")
          const url =
            request.url === undefined
              ? undefined
              : requireText(request.url, "url", 4096)
          return await helper.exchange(
            { cmd, qid, ...(url === undefined ? {} : { url }) },
            request.body,
            options,
          )
        } finally {
          pending.delete(key)
        }
      },
    },
  }
}
