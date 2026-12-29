import { isRecord } from "@/lib/guards"
import { QueryStatus } from "./protocol"

/** The entry listed for a site whose passwords are never saved; its words are joined by no-break spaces. */
const NEVER_SAVED = "Passwords not saved"

/** Whether a listed entry says the user chose never to save passwords for the site. */
export function isNeverSavedEntry(entry: Record<string, unknown>): boolean {
  return (
    typeof entry.USR === "string" &&
    entry.USR.replace(/\s/g, " ") === NEVER_SAVED
  )
}

/** A listed login may have an empty username. PWD does not identify the credential type. */
export function isLoginEntry(entry: Record<string, unknown>): boolean {
  return typeof entry.USR === "string" && !isNeverSavedEntry(entry)
}

/** Keep malformed slots in the raw count and prefer the array over numbered entries. */
export function entrySlots(reply: Record<string, unknown>): unknown[] {
  if (reply.STATUS === QueryStatus.NoResults) return []
  if (Array.isArray(reply.Entries)) return reply.Entries
  return Object.keys(reply)
    .filter((key) => /^Entry_\d+$/.test(key))
    .sort((first, second) => Number(first.slice(6)) - Number(second.slice(6)))
    .map((key) => reply[key])
}

export function entriesOf(reply: Record<string, unknown>) {
  return entrySlots(reply).filter(isRecord)
}
