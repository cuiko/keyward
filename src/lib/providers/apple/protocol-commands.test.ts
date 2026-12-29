import { describe, expect, it, vi } from "vitest"
import { Action, Cmd } from "./protocol"
import {
  getLoginNamesForUrl,
  getOneTimeCodes,
  getPasswordForLoginName,
  getSiteStatus,
} from "./protocol-commands"

describe("raw Apple protocol commands", () => {
  it("sends the site status command without applying provider parsing", async () => {
    const ask = vi.fn(async () => ({
      cmd: Cmd.SiteStatus,
      payload: "RememberLoginAndPassword",
    }))

    await expect(getSiteStatus({ ask }, "example.test")).resolves.toEqual({
      cmd: Cmd.SiteStatus,
      payload: "RememberLoginAndPassword",
    })
    expect(ask).toHaveBeenCalledWith(
      {
        cmd: Cmd.SiteStatus,
        payload: JSON.stringify({
          TID: "CmdSetIconNTitle",
          URL: "example.test",
        }),
      },
      { timeoutMs: 15_000 },
    )
  })

  it("returns the login listing reply unchanged", async () => {
    const reply = { STATUS: 0, Entries: [{ USR: "test-user" }] }
    const query = vi.fn(async () => reply)

    await expect(getLoginNamesForUrl({ query }, "example.test")).resolves.toBe(
      reply,
    )
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.GetLoginNamesForUrl, url: "example.test" },
      { ACT: Action.GhostSearch, URL: "example.test" },
      { timeoutMs: 15_000 },
    )
  })

  it("passes password query fields through unchanged", async () => {
    const query = vi.fn(async () => ({ STATUS: 0, PWD: "secret" }))

    await expect(
      getPasswordForLoginName({ query }, "example.test", "test-user"),
    ).resolves.toEqual({ STATUS: 0, PWD: "secret" })
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.GetPasswordForLoginName, url: "example.test" },
      { ACT: Action.Search, URL: "example.test", USR: "test-user" },
      { timeoutMs: null, newestOnly: true },
    )
  })

  it("preserves frame URLs in the given order", async () => {
    const query = vi.fn(async () => ({ STATUS: 3 }))

    await expect(
      getOneTimeCodes({ query }, [
        "https://example.test/login?step=1",
        "https://frame.example.test/inner",
      ]),
    ).resolves.toEqual({ STATUS: 3 })
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.GetOneTimeCodes },
      {
        ACT: Action.GhostSearch,
        TYPE: "oneTimeCodes",
        frameURLs: [
          "https://example.test/login?step=1",
          "https://frame.example.test/inner",
        ],
      },
      { timeoutMs: 15_000 },
    )
  })
})
