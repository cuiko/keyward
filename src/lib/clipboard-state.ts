import { storage } from "wxt/utils/storage"

// Only the popup and worker have storage access. The offscreen document imports the message codec alone.
export const secretCopied = storage.defineItem<boolean>(
  "session:clipboard.secret",
  { fallback: false },
)
