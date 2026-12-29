import { Action, Cmd } from "./protocol"

export const SITE_STATUS_TID = "CmdSetIconNTitle"

export function siteStatusMessage(host: string) {
  return {
    cmd: Cmd.SiteStatus,
    payload: JSON.stringify({ TID: SITE_STATUS_TID, URL: host }),
  }
}

export function loginNamesQuery(host: string) {
  return {
    cmd: Cmd.GetLoginNamesForUrl,
    url: host,
    body: { ACT: Action.GhostSearch, URL: host },
  } as const
}

export function passwordQuery(site: string, username: string) {
  return {
    cmd: Cmd.GetPasswordForLoginName,
    url: site,
    body: { ACT: Action.Search, URL: site, USR: username },
  } as const
}

export interface LoginFields {
  URL?: string
  USR?: string
  NURL: string
  NUSR: string
  NPWD: string
}

// A save waits for macOS confirmation and receives a listing reply.
export const SAVE_OPTIONS = {
  timeoutMs: 10 * 60_000,
  replyCmd: Cmd.GetLoginNamesForUrl,
} as const

export function saveLoginQuery(fields: LoginFields) {
  return {
    cmd: Cmd.SetPasswordForLoginNameAndUrl,
    body: { ACT: Action.MaybeAdd, URL: "", USR: "", PWD: "", ...fields },
  } as const
}

export function oneTimeCodesQuery(frameURLs: string[]) {
  return {
    cmd: Cmd.GetOneTimeCodes,
    body: { ACT: Action.GhostSearch, TYPE: "oneTimeCodes", frameURLs },
  } as const
}

export function oneTimeCodeQuery(frameURLs: string[], username: string) {
  return {
    cmd: Cmd.DidFillOneTimeCode,
    body: {
      ACT: Action.Search,
      TYPE: "oneTimeCodes",
      frameURLs,
      ...(username ? { username } : {}),
    },
  } as const
}
