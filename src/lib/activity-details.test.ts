import { expect, it } from "vitest"
import { localActivity, sharedActivity } from "./activity-details"
import { summarizeReply } from "./diagnostics"

it("describes a state check, a failed session and a pairing attempt without recording any code or error text", () => {
  expect(
    localActivity.parameters("options.appleSession", { kind: "state" }),
  ).toEqual({ kind: "state" })
  expect(
    localActivity.parameters("options.appleSession", {
      kind: "submitCode",
      code: "123456",
    }),
  ).toEqual({ kind: "submitCode", code: "[REDACTED]" })
  expect(
    localActivity.reply("apple.state", {
      phase: "unavailable",
      problem: "notSetUp",
      error: "private-content",
    }),
  ).toEqual({ phase: "unavailable", problem: "notSetUp", hasError: true })
  expect(
    localActivity.reply("popup.oneTimeCode", {
      code: "654321",
      period: 30,
      expiresAt: 1_800_000_000_000,
    }),
  ).toEqual({ code: "[REDACTED]", period: 30, expiresAt: 1_800_000_000_000 })
})

it("restricts local fields to the operations using them and masks secrets before recording", () => {
  const save = localActivity.parameters("options.appleProtocol", {
    kind: "rawQuery",
    cmd: 6,
    replyCmd: 4,
    requestId: "fixture-id",
    body: {
      USR: "fixture-user",
      NPWD: "private-password",
      token: "private-token",
      other: { username: "private-name" },
    },
  })
  expect(save).toMatchObject({
    kind: "rawQuery",
    cmd: 6,
    replyCmd: 4,
    USR: "fixture-user",
    NPWD: "[PASSWORD]",
    token: "[REDACTED]",
  })
  expect(JSON.stringify(save)).not.toContain("private-")
  expect(sharedActivity.project(save)).toMatchObject({
    USR: "[USERNAME]",
    NPWD: "[PASSWORD]",
  })
  expect(
    localActivity.parameters("content.submitted", {
      username: "private-input",
      password: "private-password",
    }),
  ).toEqual({ username: "private-input", password: "[PASSWORD]" })
  expect(
    localActivity.reply("popup.revealPassword", {
      password: "private-password",
    }),
  ).toEqual({ password: "[PASSWORD]", fieldCount: 1 })
  expect(
    localActivity.parameters("popup.search", { query: "fixture-search" }),
  ).toEqual({ query: "fixture-search" })
})

it("counts notes and logins together without treating the archive and trash as active matches", () => {
  const views = [
    {
      status: "ready",
      kind: "bitwarden",
      logins: [],
      notes: [{}],
      trashed: [{}],
      archived: [{}, {}],
    },
  ]
  expect(summarizeReply("popup.search", views).result).toMatchObject({
    matches: 1,
    notes: 1,
    logins: 0,
    bitwarden: 1,
  })
  expect(summarizeReply("popup.allItems", views).result).toMatchObject({
    items: 1,
    archived: 2,
    trashed: 1,
  })
  expect(
    summarizeReply(
      "popup.state",
      { page: { host: "example.test" }, vaults: [] },
      { pageOnly: true },
    ).result,
  ).toMatchObject({ hasPage: true, matchAttempted: false })
  expect(summarizeReply("content.hasCodes", false)).toEqual({
    result: { booleanResult: false },
  })
})

it("only admits documented availability answers and counts known arrays without reading their members", () => {
  for (const projection of [localActivity, sharedActivity]) {
    expect(
      projection.reply("bitwarden.passwordsAvailability", "locked"),
    ).toEqual({ availability: "locked", responseType: "string" })
    expect(
      projection.reply("bitwarden.passwordsAvailability", "private-response"),
    ).toEqual({ responseType: "string" })
    expect(
      projection.reply("popup.recent", {
        enabled: true,
        entries: [{ username: "private-username", host: "private-site" }],
      }),
    ).toEqual({ enabled: true, fieldCount: 2, entries: 1 })
    expect(
      projection.reply("popup.codeSetup", {
        issuer: "private-issuer",
        account: "private-account",
        vaults: [],
        locked: [{ id: "private-id" }],
      }),
    ).toEqual({ vaults: 0, locked: 1, fieldCount: 4 })
    expect(
      projection.reply("popup.httpAuth", {
        vaults: [{ logins: [{ password: "private-password" }] }],
        refusedUsername: "private-username",
      }),
    ).toEqual({ fieldCount: 2, vaults: 1 })
    expect(
      projection.reply("other", { entries: [{}], vaults: [{}], locked: [{}] }),
    ).toEqual({ fieldCount: 3 })
  }
})

it("keeps form values and QR data out of page diagnostics even in local mode", () => {
  const candidate = {
    uri: "private-uri",
    image: "private-image",
    value: "private-input",
    token: "private-token",
  }
  expect(localActivity.parameters("content.codeCandidate", candidate)).toEqual({
    token: "[REDACTED]",
  })
  const fields = localActivity.reply("fieldInfo", {
    hasField: true,
    asksForPassword: false,
    identifier: "private-input",
    error: "private-message",
  })
  expect(fields).toEqual({
    hasField: true,
    asksForPassword: false,
    fieldCount: 4,
  })
  expect(sharedActivity.project(fields)).toEqual({
    hasField: true,
    asksForPassword: false,
  })
})

it("records only a fixed passkey outcome, never the credential, error body or ceremony input", () => {
  for (const projection of [localActivity, sharedActivity]) {
    expect(
      projection.reply("content.passkeyGet", {
        kind: "asserted",
        credential: { id: "private-id", response: "private-response" },
      }),
    ).toEqual({ passkeyOutcome: "asserted", fieldCount: 2 })
    expect(
      projection.reply("content.passkeyCreate", {
        kind: "error",
        name: "private-name",
        message: "private-message",
      }),
    ).toEqual({ passkeyOutcome: "error", hasError: true, fieldCount: 3 })
    expect(
      projection.reply("content.passkeyGet", { kind: "private-kind" }),
    ).toEqual({ fieldCount: 1 })
  }
})

it("projects menu tokens to presence only on the content message boundaries", () => {
  for (const projection of [localActivity, sharedActivity]) {
    expect(
      projection.reply("content.openMenu", { token: "private-menu-id" }),
    ).toEqual({ hasMenuToken: true, fieldCount: 1 })
    expect(
      projection.parameters("content.openMenu", {
        kind: "code",
        token: "private-menu-id",
        dismissed: true,
      }),
    ).toEqual({ kind: "code" })
    expect(
      projection.parameters("content.closeMenu", {
        token: "private-menu-id",
        dismissed: true,
        hasMenuToken: false,
      }),
    ).toEqual({ hasMenuToken: true })
    for (const token of [false, undefined, null, "", 42, {}])
      expect(
        projection.parameters("content.closeMenu", {
          token,
          hasMenuToken: true,
        }),
      ).toEqual({ hasMenuToken: false })
  }
  expect(
    sharedActivity.project({ hasMenuToken: true, dismissed: false }),
  ).toEqual({ hasMenuToken: true, dismissed: false })
})

it("preserves separate Apple URL fields locally and masks all three in a sharing projection", () => {
  const payload = {
    kind: "rawQuery",
    url: "outer.example.test:8080?return=https://private-search.test#private-fragment",
    body: {
      URL: "https://private-user:private-password@accounts.example.test:8443/login/a%20b?private-search#private-fragment",
      NURL: "new.example.test/reset?token=private-query#private-fragment",
      extra: { URL: "https://private-nested.test" },
    },
  }
  const details = localActivity.parameters("options.appleProtocol", payload)
  expect(details).toMatchObject({
    url: "outer.example.test:8080",
    URL: "https://accounts.example.test:8443/login/a%20b",
    NURL: "new.example.test/reset",
  })
  expect(JSON.stringify(details)).not.toContain("private-")
  for (const shared of [
    sharedActivity.project(details),
    sharedActivity.parameters("options.appleProtocol", payload),
  ]) {
    expect(shared).toMatchObject({
      url: "[REDACTED]",
      URL: "[REDACTED]",
      NURL: "[REDACTED]",
    })
    expect(JSON.stringify(shared)).not.toMatch(
      /example\.test|private-|login|reset/,
    )
  }
})

it("retains only a web origin for origin fields and never treats a non-web address or arbitrary Apple string as a page", () => {
  const input = {
    origin:
      "http://private-u:private-p@[::1]:8081/private-route?private-query#private-fragment",
  }
  const details = localActivity.parameters("fill", input)
  expect(details).toEqual({ origin: "http://[::1]:8081" })
  expect(sharedActivity.project(details)).toEqual({ origin: "[REDACTED]" })
  for (const value of [
    "file:///private-value",
    "otpauth://totp/private-value",
    "javascript:private-value",
    "private-value",
    "private-value@site.example.test",
    "//secret.example.test",
    "/private-value",
    {},
    false,
  ]) {
    expect(localActivity.page(value)).toBeUndefined()
    expect(
      localActivity.parameters("options.appleProtocol", {
        url: value,
        body: { URL: value, NURL: value },
      }),
    ).toMatchObject({
      url: "[REDACTED]",
      URL: "[REDACTED]",
      NURL: "[REDACTED]",
    })
  }
  expect(
    sharedActivity.page("https://private-site.test/account"),
  ).toBeUndefined()
})

it("uses token presence on every menu request while keeping allowed fields and masking shared IDs", () => {
  const payload = {
    token: "private-menu-token",
    hasMenuToken: false,
    vaultId: "fixture-vault",
    loginId: "fixture-login",
    confirmInsecure: false,
    preview: "private-suggestion",
    credentialId: "private-credential",
  }
  const details = localActivity.parameters("menu.fill", payload)
  expect(details).toStrictEqual({
    hasMenuToken: true,
    vaultId: "fixture-vault",
    loginId: "fixture-login",
    confirmInsecure: false,
  })
  expect(payload.token).toBe("private-menu-token")
  const shared = {
    hasMenuToken: true,
    vaultId: "[REDACTED]",
    loginId: "[REDACTED]",
    confirmInsecure: false,
  }
  expect(sharedActivity.project(details)).toStrictEqual(shared)
  expect(sharedActivity.parameters("menu.fill", payload)).toStrictEqual(shared)
  for (const projection of [localActivity, sharedActivity]) {
    for (const [operation, fields] of [
      ["menu.resize", {}],
      ["menu.focusField", {}],
      ["menu.state", { part: "accounts" }],
      ["menu.close", { focusField: false }],
    ] as const) {
      const request = {
        ...fields,
        token: "private-menu-token",
        hasMenuToken: false,
      }
      expect(projection.parameters(operation, request)).toStrictEqual({
        ...fields,
        hasMenuToken: true,
      })
      for (const token of [false, undefined, null, "", 42, {}])
        expect(
          projection.parameters(operation, {
            ...fields,
            token,
            hasMenuToken: true,
          }),
        ).toStrictEqual({ ...fields, hasMenuToken: false })
      expect(projection.parameters(operation, null)).toStrictEqual({
        hasMenuToken: false,
      })
    }
    expect(
      projection.parameters("prompt.state", { token: "private-prompt-token" }),
    ).toStrictEqual({ token: "[REDACTED]" })
  }
})

it("strips userinfo and URL parameters even when the address was pasted into popup search", () => {
  const details = (query: string) =>
    localActivity.parameters("popup.search", { query })
  expect(
    details(
      "https://user:private@example.test:8443/login?token=private#private",
    ),
  ).toEqual({
    query: "https://example.test:8443/login",
  })
  expect(details("192.0.2.42:8443/login?token=private#private")).toEqual({
    query: "192.0.2.42:8443/login",
  })
  expect(details("otpauth://totp/private")).toEqual({ query: "[REDACTED]" })
})
