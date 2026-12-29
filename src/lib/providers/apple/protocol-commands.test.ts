import { describe, expect, it, vi } from "vitest"
import { Action, Cmd } from "./protocol"
import { type CommandSession, HelperCommands } from "./protocol-commands"

function mockCommands() {
  const session = {
    ask: vi.fn<CommandSession["ask"]>(),
    query: vi.fn<CommandSession["query"]>(),
    post: vi.fn<CommandSession["post"]>(),
  }
  return { commands: new HelperCommands(session), ...session }
}

describe("raw Apple protocol commands", () => {
  it("sends the site status command without applying provider parsing", async () => {
    const { commands, ask } = mockCommands()
    ask.mockResolvedValue({
      cmd: Cmd.SiteStatus,
      payload: "RememberLoginAndPassword",
    })

    await expect(commands.getSiteStatus("example.test")).resolves.toEqual({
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
    const { commands, query } = mockCommands()
    query.mockResolvedValue(reply)

    await expect(commands.getLoginNamesForUrl("example.test")).resolves.toBe(
      reply,
    )
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.GetLoginNamesForUrl, url: "example.test" },
      { ACT: Action.GhostSearch, URL: "example.test" },
      { timeoutMs: 15_000 },
    )
  })

  it("passes password query fields through unchanged", async () => {
    const { commands, query } = mockCommands()
    query.mockResolvedValue({ STATUS: 0, PWD: "secret" })

    await expect(
      commands.getPasswordForLoginName("example.test", "test-user"),
    ).resolves.toEqual({ STATUS: 0, PWD: "secret" })
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.GetPasswordForLoginName, url: "example.test" },
      { ACT: Action.Search, URL: "example.test", USR: "test-user" },
      { timeoutMs: null, newestOnly: true },
    )
  })

  it("preserves frame URLs in the given order", async () => {
    const { commands, query } = mockCommands()
    query.mockResolvedValue({ STATUS: 3 })

    await expect(
      commands.getOneTimeCodes([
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

  it("sends the existing login fields on update and waits for a listing", async () => {
    const { commands, query } = mockCommands()
    query.mockResolvedValue({ STATUS: 0 })
    const fields = {
      URL: "old.example.test",
      USR: "old-user",
      NURL: "example.test",
      NUSR: "new-user",
      NPWD: "test-value",
    }
    await commands.setPasswordForLogin(fields)
    expect(query).toHaveBeenCalledWith(
      { cmd: Cmd.SetPasswordForLoginNameAndUrl },
      { ACT: Action.MaybeAdd, PWD: "", ...fields },
      { timeoutMs: 600_000, replyCmd: Cmd.GetLoginNamesForUrl },
    )
  })

  it.each(["", "test-user"])(
    "reads a code with username %j",
    async (username) => {
      const { commands, query } = mockCommands()
      query.mockResolvedValue({ STATUS: 0 })
      const frameURLs = ["https://example.test/login"]
      await commands.getOneTimeCode(frameURLs, username)
      expect(query).toHaveBeenCalledWith(
        { cmd: Cmd.DidFillOneTimeCode },
        {
          ACT: Action.Search,
          TYPE: "oneTimeCodes",
          frameURLs,
          ...(username ? { username } : {}),
        },
        { timeoutMs: null, newestOnly: true },
      )
    },
  )

  it("routes each instance's queries to its own session", async () => {
    const first = mockCommands()
    const second = mockCommands()
    first.query.mockResolvedValue({ STATUS: 3 })
    second.query.mockResolvedValue({ STATUS: 0 })
    await expect(
      first.commands.getLoginNamesForUrl("example.test"),
    ).resolves.toEqual({ STATUS: 3 })
    await expect(
      second.commands.getLoginNamesForUrl("example.test"),
    ).resolves.toEqual({ STATUS: 0 })
    expect(first.query).toHaveBeenCalledOnce()
    expect(second.query).toHaveBeenCalledOnce()
  })

  it("posts each Passwords app action without adding fields", () => {
    const { commands, post } = mockCommands()
    const url = "https://example.test"
    const setup = {
      setUpTOTPPageURL: "example.test",
      setUpTOTPURI: "otpauth://totp/test",
    }
    commands.launchPasswordsApp()
    commands.launchPasswordsApp({ searchQueryURL: url })
    commands.launchPasswordsApp({ newPasswordWithSuggestedURL: url })
    commands.launchPasswordsApp(setup)
    expect(post.mock.calls).toStrictEqual([
      [{ cmd: Cmd.LaunchPasswordsApp }],
      [{ cmd: Cmd.LaunchPasswordsApp, searchQueryURL: url }],
      [{ cmd: Cmd.LaunchPasswordsApp, newPasswordWithSuggestedURL: url }],
      [{ cmd: Cmd.LaunchPasswordsApp, ...setup }],
    ])
  })
})
