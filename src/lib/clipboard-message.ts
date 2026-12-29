import { isRecord } from "./guards"

interface ClipboardWrite {
  keywardOffscreen: 1
  text: string
}

interface ClipboardReply {
  ok: boolean
}

/** Offscreen writes use a separate message format from requests handled by the background. */
export const clipboardMessage = {
  write(text: string): ClipboardWrite {
    return { keywardOffscreen: 1, text }
  },

  isWrite(message: unknown): message is ClipboardWrite {
    return (
      isRecord(message) &&
      message.keywardOffscreen === 1 &&
      typeof message.text === "string"
    )
  },

  reply(ok: boolean): ClipboardReply {
    return { ok }
  },

  succeeded(reply: unknown): boolean {
    return isRecord(reply) && reply.ok === true
  },
}
