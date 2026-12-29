import type { HelperSession } from "./helper-session"
import { Action, Cmd } from "./protocol"

type QuerySession = Pick<HelperSession, "query">
const LIST_TIMEOUT_MS = 15_000
/** A save waits for the user to answer macOS's confirmation. */
const SAVE_TIMEOUT_MS = 10 * 60_000

/** Standard messages issued by HelperApi. Matching and interpretation live above this layer. */
export function getSiteStatus(
  session: Pick<HelperSession, "ask">,
  host: string,
) {
  return session.ask(
    {
      cmd: Cmd.SiteStatus,
      payload: JSON.stringify({ TID: "CmdSetIconNTitle", URL: host }),
    },
    { timeoutMs: LIST_TIMEOUT_MS },
  )
}

export function getLoginNamesForUrl(session: QuerySession, host: string) {
  return session.query(
    { cmd: Cmd.GetLoginNamesForUrl, url: host },
    { ACT: Action.GhostSearch, URL: host },
    { timeoutMs: LIST_TIMEOUT_MS },
  )
}

export function getPasswordForLoginName(
  session: QuerySession,
  site: string,
  username: string,
) {
  return session.query(
    { cmd: Cmd.GetPasswordForLoginName, url: site },
    { ACT: Action.Search, URL: site, USR: username },
    { timeoutMs: null, newestOnly: true },
  )
}

export function getOneTimeCodes(session: QuerySession, frameURLs: string[]) {
  return session.query(
    { cmd: Cmd.GetOneTimeCodes },
    { ACT: Action.GhostSearch, TYPE: "oneTimeCodes", frameURLs },
    { timeoutMs: LIST_TIMEOUT_MS },
  )
}

export interface LoginFields {
  URL?: string
  USR?: string
  NURL: string
  NUSR: string
  NPWD: string
}

export function setPasswordForLogin(
  session: QuerySession,
  fields: LoginFields,
) {
  return session.query(
    { cmd: Cmd.SetPasswordForLoginNameAndUrl },
    { ACT: Action.MaybeAdd, URL: "", USR: "", PWD: "", ...fields },
    // The helper answers a save as it answers a listing.
    { timeoutMs: SAVE_TIMEOUT_MS, replyCmd: Cmd.GetLoginNamesForUrl },
  )
}

export function getOneTimeCode(
  session: QuerySession,
  frameURLs: string[],
  username: string,
) {
  return session.query(
    { cmd: Cmd.DidFillOneTimeCode },
    {
      ACT: Action.Search,
      TYPE: "oneTimeCodes",
      frameURLs,
      ...(username ? { username } : {}),
    },
    { timeoutMs: null, newestOnly: true },
  )
}
