// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { draftFor, type Transport, templates, toRequest } from "./request"
import { useDraft } from "./use-draft"

afterEach(cleanup)

function openDraft(kind: Transport) {
  const { result } = renderHook(useDraft)
  act(() => result.current.changeKind(kind))
  return result
}

describe.each(["rawQuery", "rawPlain", "rawPost"] as const)(
  "%s editor",
  (kind) => {
    const methods = templates[kind].map(({ cmd, name }) => ({ cmd, name }))
    it.each(methods)(
      "preserves $name through both modes and reset",
      ({ cmd }) => {
        const draft = openDraft(kind)
        const command = String(cmd)
        const expected = toRequest(draftFor(kind, command))
        act(() => draft.current.select(command))
        for (const mode of ["form", "json", "form"] as const) {
          act(() => draft.current.switchMode(mode))
          expect(draft.current.mode).toBe(mode)
          act(() => {
            expect(draft.current.request()).toEqual(expected)
          })
        }
        act(() => draft.current.switchMode("json"))
        act(() =>
          draft.current.update({ body: "{", timeoutMs: "-1", qid: "edited" }),
        )
        act(() => draft.current.switchMode("form"))
        expect(draft.current.error?.input).toBe("json")
        expect(draft.current.draft.body).toBe("{")
        act(() => draft.current.reset())
        expect(draft.current.mode).toBe("json")
        expect(draft.current.error).toBeNull()
        act(() => {
          expect(draft.current.request()).toEqual(expected)
        })
      },
    )
  },
)

it("keeps the last edit and mode of each transport, including an incomplete draft", () => {
  const draft = openDraft("rawQuery")
  act(() => draft.current.update({ cmd: "42", qid: "Custom", replyCmd: "0" }))
  const query = draft.current.draft
  act(() => draft.current.changeKind("rawPlain"))
  act(() => draft.current.switchMode("json"))
  act(() => draft.current.update({ body: '{"unfinished":', timeoutMs: "750" }))
  const plain = draft.current.draft
  act(() => draft.current.changeKind("rawPost"))
  act(() => draft.current.switchMode("json"))
  act(() => draft.current.update({ body: '{"active":false}', cmd: "31" }))
  const post = draft.current.draft
  for (const saved of [query, plain, post]) {
    act(() => draft.current.changeKind(saved.kind))
    expect(draft.current.draft).toEqual(saved)
  }
})

it("keeps the user's JSON on a failed conversion and recovers without resetting", () => {
  const draft = openDraft("rawPlain")
  act(() => draft.current.switchMode("json"))
  for (const body of ["", "[", "null", "[]", "false", "1", '"text"']) {
    act(() => draft.current.update({ body }))
    act(() => draft.current.format())
    expect(draft.current.error?.input).toBe("json")
    act(() => draft.current.switchMode("form"))
    expect(draft.current.mode).toBe("json")
    expect(draft.current.draft.body).toBe(body)
    act(() => {
      expect(draft.current.request()).toBeUndefined()
    })
  }
  const value = {
    text: "行一\n行二 🧪",
    enabled: false,
    empty: null,
    count: -0.25,
    nested: [{ label: '"item"' }],
  }
  act(() => draft.current.update({ body: JSON.stringify(value) }))
  act(() => draft.current.switchMode("form"))
  expect(draft.current.error).toBeNull()
  expect(draft.current.mode).toBe("form")
  act(() => {
    expect(draft.current.request()).toMatchObject({ message: value })
  })
})

it("keeps invalid drafts per method and restores only the selected template", () => {
  const draft = openDraft("rawQuery")
  act(() => draft.current.switchMode("json"))
  act(() => draft.current.update({ body: '{"unfinished":' }))
  expect(draft.current.preview).toBeNull()
  act(() => draft.current.select("6"))
  expect(draft.current.preview).toMatchObject({
    cmd: 6,
    replyCmd: 4,
    timeoutMs: 600000,
  })
  act(() => draft.current.update({ timeoutMs: "32000" }))
  act(() => draft.current.select("4"))
  expect(draft.current.draft.body).toBe('{"unfinished":')
  act(() => draft.current.reset())
  expect(draft.current.preview).toMatchObject({ cmd: 4 })
  act(() => draft.current.select("6"))
  expect(draft.current.preview).toMatchObject({ timeoutMs: 32000 })
})

it("keeps a manually edited command separate from the known template", () => {
  const draft = openDraft("rawQuery")
  act(() => draft.current.update({ qid: "Custom", cmd: "42" }))
  act(() => draft.current.select("4"))
  expect(draft.current.preview).toMatchObject({
    cmd: 4,
    qid: "CmdGetLoginNames4URL",
  })
  act(() => draft.current.select(""))
  expect(draft.current.preview).toMatchObject({ cmd: 42, qid: "Custom" })
})

it("preserves both URL drafts when typed identifiers match another template", () => {
  const draft = openDraft("rawQuery")
  act(() => draft.current.update({ url: "listing.example.test" }))
  act(() => draft.current.select("5"))
  act(() => draft.current.update({ url: "lookup.example.test" }))
  act(() => draft.current.update({ cmd: "4", qid: "CmdGetLoginNames4URL" }))
  expect(draft.current.selected).toBeUndefined()
  act(() => draft.current.update({ url: "custom.example.test" }))
  act(() => draft.current.select("4"))
  expect(draft.current.draft.url).toBe("listing.example.test")
  act(() => draft.current.select("5"))
  expect(draft.current.draft.url).toBe("lookup.example.test")
  act(() => draft.current.select(""))
  expect(draft.current.draft.url).toBe("custom.example.test")
})

it.each([
  ["rawPost", "13", "searchQueryURL"],
  ["rawQuery", "17", "username"],
] as const)("only omits an unfilled suggestion in %s %s", (kind, cmd, key) => {
  const draft = openDraft(kind)
  act(() => draft.current.select(cmd))
  const preview = draft.current.preview
  expect(preview).toBeDefined()
  expect(JSON.stringify(preview)).not.toContain(`"${key}"`)
  act(() => draft.current.switchMode("json"))
  act(() =>
    draft.current.update({ body: JSON.stringify({ [key]: "", extra: 1 }) }),
  )
  act(() => draft.current.switchMode("form"))
  act(() => draft.current.switchMode("json"))
  expect(JSON.parse(String(draft.current.draft.body))).toEqual({
    [key]: "",
    extra: 1,
  })
  expect(draft.current.request()).toEqual(draft.current.preview)
})
