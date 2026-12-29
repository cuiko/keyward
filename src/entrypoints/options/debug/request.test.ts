import { describe, expect, it } from "vitest"
import { Cmd, QUERY_IDS } from "@/lib/providers/apple/protocol"
import {
  draftFor,
  formFieldsOf,
  parseBody,
  templates,
  toRequest,
} from "./request"

describe("protocol request editor", () => {
  it("offers a working template for each encrypted method", () => {
    expect(templates.rawQuery.map((method) => method.cmd)).toEqual(
      Object.keys(QUERY_IDS).map(Number),
    )
    for (const { cmd, name } of templates.rawQuery) {
      const draft = draftFor("rawQuery", String(cmd))
      expect(toRequest(draft)).toMatchObject({ cmd, qid: name })
    }
    expect(
      toRequest(
        draftFor("rawQuery", String(Cmd.SetPasswordForLoginNameAndUrl)),
      ),
    ).toMatchObject({ replyCmd: Cmd.GetLoginNamesForUrl })
  })

  it("uses the standard save reply and keeps reads on a finite debug timeout", () => {
    const save = draftFor("rawQuery", String(Cmd.SetPasswordForLoginNameAndUrl))
    expect(toRequest(save)).toStrictEqual({
      kind: "rawQuery",
      cmd: Cmd.SetPasswordForLoginNameAndUrl,
      qid: QUERY_IDS[Cmd.SetPasswordForLoginNameAndUrl],
      body: {
        ACT: 4,
        URL: "",
        USR: "",
        PWD: "",
        NURL: "example.test",
        NUSR: "",
        NPWD: "",
      },
      replyCmd: Cmd.GetLoginNamesForUrl,
      timeoutMs: 600_000,
    })
    for (const cmd of [Cmd.GetPasswordForLoginName, Cmd.DidFillOneTimeCode]) {
      expect(toRequest(draftFor("rawQuery", String(cmd)))).toMatchObject({
        timeoutMs: 15_000,
      })
    }
    const code = draftFor("rawQuery", String(Cmd.DidFillOneTimeCode))
    expect(code.body).toStrictEqual({
      ACT: 2,
      TYPE: "oneTimeCodes",
      frameURLs: ["https://example.test/login"],
    })
  })

  it("keeps the site status payload encoded as a string", () => {
    expect(
      toRequest(draftFor("rawPlain", String(Cmd.SiteStatus))),
    ).toStrictEqual({
      kind: "rawPlain",
      cmd: Cmd.SiteStatus,
      message: {
        payload: JSON.stringify({
          TID: "CmdSetIconNTitle",
          URL: "example.test",
        }),
      },
      timeoutMs: 15_000,
    })
  })

  it("follows only URL for templates that send a plaintext url", () => {
    const body = { URL: "next.example.test", NURL: "other.example.test" }
    for (const { cmd } of templates.rawQuery) {
      const request = toRequest({ ...draftFor("rawQuery", String(cmd)), body })
      if (cmd === 4 || cmd === 5)
        expect(request).toHaveProperty("url", body.URL)
      else expect(request).not.toHaveProperty("url")
    }
    const draft = draftFor("rawQuery", "4")
    for (const URL of [undefined, "", null, false, 1, "a\nb"]) {
      expect(toRequest({ ...draft, body: { URL } })).not.toHaveProperty("url")
    }
    expect(
      toRequest({ ...draft, urlMode: "omit", url: "old.example.test", body }),
    ).not.toHaveProperty("url")
  })

  it("leaves a custom query untouched, including unrelated outer and inner URLs", () => {
    const body = { ACT: 5, URL: "example.test", extra: ["one", 2, false] }
    expect(
      toRequest({
        ...draftFor("rawQuery", "42"),
        urlMode: "manual",
        url: "192.0.2.10:8080",
        qid: "Custom",
        body,
        replyCmd: "0",
      }),
    ).toEqual({
      kind: "rawQuery",
      cmd: 42,
      qid: "Custom",
      url: "192.0.2.10:8080",
      body,
      replyCmd: 0,
      timeoutMs: 15000,
    })
  })

  it.each([
    { cmd: "" },
    { cmd: "-1" },
    { cmd: "4.1" },
    { qid: "  " },
    { replyCmd: "-1" },
    { timeoutMs: "" },
    { timeoutMs: "0" },
    { timeoutMs: "2147483648" },
  ])("rejects invalid fields %o before sending", (override) => {
    expect(() => toRequest({ ...draftFor("rawQuery"), ...override })).toThrow()
  })

  it.each(["[", "null", "[]"])(
    "rejects malformed or non-object JSON %s",
    (json) => {
      expect(() => parseBody(json)).toThrow(
        expect.objectContaining({ input: "body" }),
      )
    },
  )

  it("ignores hidden response settings on a one-way message", () => {
    expect(
      toRequest({
        ...draftFor("rawPost", "21"),
        replyCmd: "-1",
        timeoutMs: "0",
      }),
    ).toEqual({ kind: "rawPost", cmd: 21, message: {} })
  })

  it("round-trips primitive and structured fields through the form editor", () => {
    const body = {
      ACT: 5,
      URL: "example.test",
      enabled: true,
      frameURLs: ["https://example.test"],
    }
    expect(parseBody(formFieldsOf(body))).toEqual(body)
    expect(
      parseBody([
        { key: "count", type: "number", value: "12" },
        { key: "enabled", type: "boolean", value: "false" },
        { key: "empty", type: "null", value: "" },
        { key: "nested", type: "json", value: '{"x":1}' },
      ]),
    ).toEqual({ count: 12, enabled: false, empty: null, nested: { x: 1 } })
  })

  it("preserves custom names and leaves unnamed JSON properties in JSON mode", () => {
    const original = { " key ": "value", constructor: 1, toString: false }
    expect(parseBody(formFieldsOf(original))).toEqual(original)
    expect(() => formFieldsOf({ "": "" })).toThrow(
      expect.objectContaining({ input: "body" }),
    )
    expect(parseBody([{ key: "", type: "string", value: "" }])).toEqual({})
  })

  it.each([
    { key: "count", type: "number", value: "" },
    { key: "count", type: "number", value: "  " },
    { key: "count", type: "number", value: "x" },
    { key: "enabled", type: "boolean", value: "0" },
    { key: "extra", type: "json", value: "[" },
  ] as const)("locates a malformed $type after another row", (field) => {
    expect(() =>
      parseBody([{ key: "first", type: "string", value: "text" }, field]),
    ).toThrow(expect.objectContaining({ index: 1, input: "value" }))
  })

  it("identifies the key of the duplicate row", () => {
    expect(() =>
      parseBody([
        { key: "ACT", type: "string", value: "1" },
        { key: "ACT", type: "string", value: "2" },
      ]),
    ).toThrow(expect.objectContaining({ index: 1, input: "key" }))
  })
})
