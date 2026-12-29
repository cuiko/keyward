import { describe, expect, it } from "vitest"
import { Cmd, QUERY_IDS } from "@/lib/providers/apple/protocol"
import {
  bodyFromFormFields,
  draftFor,
  formFieldsOf,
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

  it("leaves a custom query untouched, including unrelated outer and inner URLs", () => {
    const body = { ACT: 5, URL: "example.test", extra: ["one", 2, false] }
    expect(
      toRequest({
        ...draftFor("rawQuery", "42"),
        url: "192.0.2.10:8080",
        qid: "Custom",
        json: JSON.stringify(body),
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
    { json: "[" },
    { json: "null" },
    { json: "[]" },
    { qid: "  " },
    { replyCmd: "-1" },
    { timeoutMs: "" },
    { timeoutMs: "0" },
    { timeoutMs: "2147483648" },
  ])("rejects invalid fields %o before sending", (override) => {
    expect(() => toRequest({ ...draftFor("rawQuery"), ...override })).toThrow()
  })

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
    const json = JSON.stringify({
      ACT: 5,
      URL: "example.test",
      enabled: true,
      frameURLs: ["https://example.test"],
    })
    expect(bodyFromFormFields(formFieldsOf(json))).toEqual(JSON.parse(json))
    expect(
      bodyFromFormFields([
        { key: "count", type: "number", value: "12" },
        { key: "enabled", type: "boolean", value: "false" },
        { key: "empty", type: "null", value: "" },
        { key: "nested", type: "json", value: '{"x":1}' },
      ]),
    ).toEqual({ count: 12, enabled: false, empty: null, nested: { x: 1 } })
  })

  it("preserves custom names and leaves unnamed JSON properties in JSON mode", () => {
    const original = { " key ": "value", constructor: 1, toString: false }
    expect(bodyFromFormFields(formFieldsOf(JSON.stringify(original)))).toEqual(
      original,
    )
    expect(() => formFieldsOf('{"":""}')).toThrow(
      expect.objectContaining({ input: "json" }),
    )
    expect(
      bodyFromFormFields([{ key: "", type: "string", value: "" }]),
    ).toEqual({})
  })

  it.each([
    { key: "count", type: "number", value: "" },
    { key: "count", type: "number", value: "  " },
    { key: "count", type: "number", value: "x" },
    { key: "enabled", type: "boolean", value: "0" },
    { key: "extra", type: "json", value: "[" },
  ] as const)("locates a malformed $type after another row", (field) => {
    expect(() =>
      bodyFromFormFields([
        { key: "first", type: "string", value: "text" },
        field,
      ]),
    ).toThrow(expect.objectContaining({ index: 1, input: "value" }))
  })

  it("identifies the key of the duplicate row", () => {
    expect(() =>
      bodyFromFormFields([
        { key: "ACT", type: "string", value: "1" },
        { key: "ACT", type: "string", value: "2" },
      ]),
    ).toThrow(expect.objectContaining({ index: 1, input: "key" }))
  })
})
