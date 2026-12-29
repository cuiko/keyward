import type { Locator, Page } from "playwright-core"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Cmd } from "@/lib/providers/apple/protocol"
import { type ExtensionHarness, launchExtension } from "./harness"
import { documentLayoutFaults } from "./layout-faults"
import { MockPasswordsHelper, PAIRING_CODE } from "./mock-passwords-helper"

const debug = process.env.KEYWARD_DEBUG === "1"

// Capture only the test page's copy action, leaving the system clipboard alone.
async function copyRecord(button: Locator) {
  const page = button.page()
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async (value: string) => {
        document.body.dataset.copied = value
      },
    })
  })
  await button.click()
  return page.locator("body").getAttribute("data-copied")
}

async function capture(page: Page, name: string) {
  await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    )
    await document.fonts.ready
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished),
    )
  })
  if (process.env.KEYWARD_UI_SHOTS_DIR)
    await page.screenshot({
      path: `${process.env.KEYWARD_UI_SHOTS_DIR}/protocol-${name}.png`,
      fullPage: true,
    })
  expect(await page.evaluate(documentLayoutFaults), name).toEqual([])
}

it.skipIf(debug)(
  "falls back to the vaults page without a debug entry in a release",
  async () => {
    const extension = await launchExtension()
    try {
      await extension.clearStorage()
      const page = await extension.openExtensionPage("options.html#debug")
      await page
        .getByRole("heading", { name: "Vaults", exact: true })
        .waitFor({ timeout: 4000 })
      expect(await page.locator('a[href="#debug"]').count()).toBe(0)
    } finally {
      await extension.close()
    }
  },
)

it.runIf(debug)(
  "checks the helper without prompting, pairs on demand, and cancels just the active exchange",
  async () => {
    const extension = await launchExtension()
    const helper = await MockPasswordsHelper.install(extension)
    try {
      await extension.clearStorage({
        appleEnabled: true,
        language: "zh-CN",
        theme: "light",
      })
      const page = await extension.openExtensionPage("options.html#debug")
      page.setDefaultTimeout(4000)
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true })
      const method = page.getByRole("combobox", { name: "方法" })
      const command = page.getByLabel("命令号", { exact: true })
      const body = page.locator("textarea")
      const log = page
        .locator('[data-slot="collapsible"]')
        .filter({ has: page.locator("code") })
        .first()
      const start = button("开始配对")
      const send = button("发送")
      await start.waitFor()
      expect(helper.pairingMessages).toBe(0)
      expect(
        await page.locator('nav [aria-current="page"]').allTextContents(),
      ).toEqual(["协议调试"])
      expect(await send.isDisabled()).toBe(true)
      await page.setViewportSize({ width: 1440, height: 900 })
      await capture(page, "unpaired")
      const selectRect = await method.boundingBox()
      const inputRect = await command.boundingBox()
      expect(selectRect?.height).toBe(32)
      expect(selectRect?.height).toBe(inputRect?.height)
      expect(selectRect?.y).toBe(inputRect?.y)
      const formValues = page.getByRole("textbox", { name: "值", exact: true })
      const formAct = formValues.nth(0)
      const formUrl = formValues.nth(1)
      await button("ACT · 说明").hover()
      const actionHint = page.getByText(/操作编号。模板用/)
      await actionHint.waitFor()
      await capture(page, "field-help")
      await command.hover()
      await actionHint.waitFor({ state: "hidden" })
      await button("Helper 消息 url · 说明").press("Enter")
      await page.getByText(/两个字段独立编辑/).waitFor()
      await capture(page, "url-help-zh")
      await page.keyboard.press("Escape")
      await page.getByText(/两个字段独立编辑/).waitFor({ state: "hidden" })
      expect(await button("格式化").count()).toBe(0)
      expect(await formAct.inputValue()).toBe("5")
      await formUrl.fill("form.example.test")
      expect(
        await page.getByLabel("Helper 消息 url", { exact: true }).inputValue(),
      ).toBe("example.test")
      await capture(page, "url-mismatch-zh")
      await button("用 body.URL 填入外层").click()
      expect(
        await page.getByLabel("Helper 消息 url", { exact: true }).inputValue(),
      ).toBe("form.example.test")
      expect(await button("用 body.URL 填入外层").count()).toBe(0)
      await button("JSON").click()
      expect(await body.inputValue()).toContain("form.example.test")
      await body.fill('{"ACT":7,"URL":"json.example.test"}')
      await button("表单").click()
      expect(await formAct.inputValue()).toBe("7")
      expect(await formUrl.inputValue()).toBe("json.example.test")
      await button("明文请求").click()
      await send.click()
      await log
        .getByText(/UnknownPage/)
        .first()
        .waitFor()
      expect(helper.pairingMessages).toBe(0)
      await start.click()
      await button("取消配对").click()
      await start.click()
      const pin = page.getByLabel("配对码", { exact: true })
      await capture(page, "pairing")
      await pin.fill(PAIRING_CODE)
      await pin.press("Enter")
      await button("锁定").waitFor()
      expect(await log.textContent()).not.toContain(PAIRING_CODE)
      expect(await log.textContent()).toContain("••••••")
      const copied = await copyRecord(
        log.getByRole("button", { name: "复制请求和结果" }),
      )
      expect(copied).not.toContain(PAIRING_CODE)
      expect(JSON.parse(copied ?? "null")).toMatchObject({
        request: { code: "••••••" },
        response: { phase: "paired" },
        status: "success",
      })
      await button("加密查询").click()
      await button("JSON").click()
      await body.fill('{"bad":')
      await button("表单").click()
      await page.getByText("请检查 JSON 语法。").waitFor()
      expect(await body.inputValue()).toBe('{"bad":')
      expect(await button("JSON").getAttribute("aria-pressed")).toBe("true")
      await send.click()
      await page.getByText("请检查 JSON 语法。").waitFor()
      expect(helper.queries).toEqual([])
      await button("重置模板").click()
      await body.press("Control+Enter")
      await log
        .getByText(/STATUS/)
        .first()
        .waitFor()
      expect(await log.locator("code").count()).toBe(2)
      expect(await log.textContent()).toContain("CmdGetLoginNames4URL")
      expect(await log.locator(".hljs-attr").count()).toBeGreaterThan(0)
      expect(
        await log
          .getByRole("button", { name: /4 · CmdGetLoginNames4URL/ })
          .textContent(),
      ).toContain("example.test")
      expect(
        await log
          .getByRole("heading", { name: /响应 · STATUS 3 · 无匹配项/ })
          .count(),
      ).toBe(1)
      await capture(page, "response")
      const colors = await log
        .locator(".hljs-attr, .hljs-string, .hljs-number")
        .evaluateAll((tokens) =>
          tokens.map((token) => getComputedStyle(token).color),
        )
      expect(new Set(colors).size).toBe(3)
      await method.click()
      await page
        .getByRole("option", { name: /CmdGetPassword4LoginName/ })
        .click()
      expect(await command.inputValue()).toBe("5")
      const release = helper.holdReads()
      await send.click()
      await expect
        .poll(() => helper.queries.at(-1))
        .toBe(Cmd.GetPasswordForLoginName)
      await button("取消请求").click()
      await page.getByText("已取消", { exact: true }).waitFor()
      await capture(page, "cancelled")
      await send.click()
      await expect
        .poll(() => helper.queries.filter((cmd) => cmd === 5).length)
        .toBe(2)
      release()
      await log
        .getByText(/STATUS/)
        .first()
        .waitFor()
      expect(await page.getByText("已取消", { exact: true }).count()).toBe(1)
      expect(await button("锁定").isEnabled()).toBe(true)
      await method.click()
      await page.getByRole("option", { name: "自定义命令" }).click()
      expect(await method.textContent()).toContain("自定义命令")
      expect(await command.inputValue()).toBe("")
      await send.click()
      await page.getByText("命令号必须是非负整数。").waitFor()
      await command.fill("41")
      await page.getByLabel("QID", { exact: true }).fill("CustomQuery")
      await body.fill('{"URL":"example.test","extra":true}')
      await button("格式化").click()
      expect(await body.inputValue()).toContain('  "extra": true')
      expect(await command.inputValue(), "after format").toBe("41")
      await button("单向消息").click()
      expect(await command.inputValue(), "post").toBe("13")
      await capture(page, "launch-zh")
      expect(
        await page
          .getByRole("textbox", { name: "字段名", exact: true })
          .inputValue(),
      ).toBe("searchQueryURL")
      await page
        .getByRole("textbox", { name: "值", exact: true })
        .fill("https://example.test")
      await button("searchQueryURL · 说明").hover()
      await page.getByText(/可选的搜索网址/).waitFor()
      await capture(page, "launch-help-zh")
      await send.click()
      await page.getByText("已发送", { exact: true }).waitFor()
      await expect
        .poll(() => helper.launches)
        .toEqual([{ cmd: 13, searchQueryURL: "https://example.test" }])
      await capture(page, "launch-sent-zh")
      expect(await button("取消请求").count()).toBe(0)
      await formValues.fill("")
      await send.click()
      await expect.poll(() => helper.launches.at(-1)).toEqual({ cmd: 13 })
      await log.getByRole("button", { name: /对比 #/ }).click()
      await log.getByText("移除 searchQueryURL", { exact: true }).waitFor()
      await capture(page, "comparison-zh")
      await button("加密查询").click()
      expect(await command.inputValue()).toBe("41")
      await send.click()
      await log
        .getByText(/STATUS/)
        .first()
        .waitFor()
      expect(helper.queries.at(-1)).toBe(41)
      expect(await log.textContent()).toContain("CustomQuery")
      await button("清空").click()
      await button("锁定").click()
      await start.waitFor()
      expect(await send.isDisabled()).toBe(true)
    } finally {
      await extension.close()
      helper.close()
    }
  },
)

it.runIf(debug)(
  "fits narrow and wide layouts with long method names in dark mode",
  async () => {
    const extension = await launchExtension()
    try {
      await extension.clearStorage({ theme: "dark" })
      const page = await extension.openExtensionPage("options.html#debug")
      page.setDefaultTimeout(4000)
      const method = page.getByRole("combobox", { name: "Method" })
      await method.click()
      await page.getByRole("option", { name: /CmdSetPassword/ }).click()
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 840 })
        await capture(page, `dark-form-${width}`)
        const send = await page
          .getByRole("button", { name: "Send", exact: true })
          .boundingBox()
        expect(send && send.y + send.height).toBeLessThanOrEqual(840)
      }
      await page.getByRole("button", { name: "Advanced" }).click()
      await page.getByRole("button", { name: "JSON", exact: true }).click()
      expect(
        await page.getByLabel("Reply command", { exact: true }).inputValue(),
      ).toBe("4")
      for (const width of [1280, 1024, 800, 390]) {
        await page.setViewportSize({ width, height: 840 })
        await capture(page, `dark-${width}`)
        const send = page.getByRole("button", { name: "Send", exact: true })
        expect(
          await send.evaluate((element) => {
            const bar = element.parentElement
            if (!bar) return false
            const rect = bar.getBoundingClientRect()
            return [0.25, 0.5, 0.75, 0.9].every((position) =>
              bar.contains(
                document.elementFromPoint(
                  rect.left + position * rect.width,
                  rect.top + rect.height / 2,
                ),
              ),
            )
          }),
          `Send bar at ${width}px`,
        ).toBe(true)
        expect(await page.locator("textarea").inputValue()).toContain("NPWD")
      }
    } finally {
      await extension.close()
    }
  },
)

it.runIf(debug)(
  "recovers from an incorrect code, retains failed requests, and clears transient state on navigation",
  async () => {
    const extension = await launchExtension()
    const helper = await MockPasswordsHelper.install(extension)
    try {
      await extension.clearStorage({ appleEnabled: true, theme: "dark" })
      const page = await extension.openExtensionPage("options.html#debug")
      page.setDefaultTimeout(4000)
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true })
      const start = button("Start pairing")
      const pin = page.getByLabel("Pairing code", { exact: true })
      await start.click()
      await pin.waitFor()
      await expect
        .poll(() =>
          pin.evaluate((element) => element === document.activeElement),
        )
        .toBe(true)
      await pin.fill("00a0")
      expect(await button("Pair").isDisabled()).toBe(true)
      const incorrect = "000000"
      await pin.fill(incorrect)
      await pin.press("Enter")
      await start.waitFor()
      await page
        .getByText("The code is not correct.", { exact: true })
        .waitFor()
      expect(await page.locator("main").textContent()).not.toContain(incorrect)
      await start.click()
      await pin.fill(PAIRING_CODE)
      await pin.press("Enter")
      await button("Lock").waitFor()
      expect(
        await page
          .getByText("The code is not correct.", { exact: true })
          .count(),
      ).toBe(0)
      await button("Clear").click()
      await button("Plain").click()
      const payload = page.getByRole("textbox", { name: "Value", exact: true })
      expect(await payload.evaluate((element) => element.tagName)).toBe(
        "TEXTAREA",
      )
      await button("Advanced").click()
      const timeout = page.getByLabel("Timeout (ms)", { exact: true })
      await timeout.fill("0")
      await button("Advanced").click()
      await button("Send").click()
      await page.getByText(/Timeout must be between/).waitFor()
      expect(await timeout.getAttribute("aria-invalid")).toBe("true")
      await page.getByLabel("Reply command", { exact: true }).fill("82")
      await page.getByLabel("Timeout (ms)", { exact: true }).fill("150")
      await button("Send").click()
      await page
        .getByText(/did not answer command/)
        .first()
        .waitFor()
      const parts = page.locator("main code")
      expect(await parts.count()).toBe(2)
      expect(
        await page.locator('code[data-direction="request"]').textContent(),
      ).toContain('"cmd": 3')
      await page.getByText(/Reply 82 · Timeout 150 ms/).waitFor()
      expect(
        await page.locator('code[data-direction="response"]').textContent(),
      ).toContain("apple.unavailable")
      await page.getByLabel("Timeout (ms)", { exact: true }).fill("10000")
      await button("Send").click()
      await button("Cancel request").click()
      await page.getByText("Cancelled", { exact: true }).waitFor()
      await capture(page, "dark-cancelled")
      await button("Send").click()
      await button("Cancel request").waitFor()
      await page.getByRole("link", { name: "General", exact: true }).click()
      await page
        .getByRole("heading", { name: "General", exact: true })
        .waitFor()
      await page.getByRole("link", { name: "Protocol debug" }).click()
      await button("Lock").waitFor()
      await page.getByText("No requests yet").waitFor()
      expect(helper.pairingMessages).toBe(4)
    } finally {
      await extension.close()
      helper.close()
    }
  },
)

it.runIf(debug)(
  "keeps unfinished edits and sends only the visible, validated form",
  async () => {
    const extension = await launchExtension()
    const helper = await MockPasswordsHelper.install(extension)
    try {
      await extension.clearStorage({ appleEnabled: true, language: "zh-CN" })
      const page = await extension.openExtensionPage("options.html#debug")
      page.setDefaultTimeout(4000)
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true })
      const input = (name: string) =>
        page.getByRole("textbox", { name, exact: true })
      const keys = input("字段名")
      const values = input("值")
      const send = button("发送")
      await button("开始配对").click()
      const pin = page.getByLabel("配对码", { exact: true })
      await pin.fill(PAIRING_CODE)
      await pin.press("Enter")
      await button("锁定").waitFor()
      await button("清空").click()
      await values.first().fill("")
      expect(await send.isDisabled()).toBe(true)
      expect(await values.first().getAttribute("aria-invalid")).toBe("true")
      expect(await keys.first().getAttribute("aria-invalid")).toBeNull()
      await input("Helper 消息 url").fill("outer.example.test")
      await values.nth(1).fill("inner.example.test")
      await values.nth(1).press("Control+Enter")
      await button("JSON").click()
      expect(await button("表单").getAttribute("aria-pressed")).toBe("true")
      await button("明文请求").click()
      await button("加密查询").click()
      expect(await values.first().inputValue()).toBe("")
      expect(await page.getByRole("alert").textContent()).toBe(
        "请输入有效数字。",
      )
      await capture(page, "field-error")
      expect(helper.queries).toEqual([])
      await values.first().fill("5")
      await button("添加字段").click()
      await expect
        .poll(() =>
          keys.last().evaluate((element) => document.activeElement === element),
        )
        .toBe(true)
      expect(await page.getByRole("alert").count()).toBe(0)
      await keys.last().fill("ACT")
      await page.getByText("字段名不能重复。").waitFor()
      expect(await keys.last().getAttribute("aria-invalid")).toBe("true")
      await keys.last().fill("extra")
      await page
        .getByRole("combobox", { name: "类型", exact: true })
        .last()
        .click()
      await page.getByRole("option", { name: "JSON", exact: true }).click()
      const nested = values.last()
      await nested.fill("[")
      await page.getByText("请检查 JSON 语法。").waitFor()
      expect(await send.isDisabled()).toBe(true)
      await nested.fill('[1, false, {"key": "test"}]')
      await button("JSON").click()
      const json = input("请求体")
      expect(JSON.parse(await json.inputValue())).toEqual({
        ACT: 5,
        URL: "inner.example.test",
        extra: [1, false, { key: "test" }],
      })
      await button("表单").click()
      expect(JSON.parse(await nested.inputValue())).toEqual([
        1,
        false,
        { key: "test" },
      ])
      await values.first().press("Meta+Enter")
      await page.getByText("已收到", { exact: true }).waitFor()
      expect(helper.queries).toEqual([Cmd.GetLoginNamesForUrl])
      const pair = page.locator("main code")
      expect(await pair.count()).toBe(2)
      expect(
        JSON.parse(
          (await page
            .locator('code[data-direction="request"]')
            .textContent()) ?? "null",
        ),
      ).toMatchObject({
        url: "outer.example.test",
        body: {
          ACT: 5,
          URL: "inner.example.test",
          extra: [1, false, { key: "test" }],
        },
      })
      await page.setViewportSize({ width: 1440, height: 1000 })
      await capture(page, "nested")
      expect(
        await page
          .locator('code[data-direction="request"]')
          .evaluate((code) => {
            const block = code.parentElement
            return block && block.scrollHeight === block.clientHeight
          }),
      ).toBe(true)
      expect(await button("查看日志").isVisible()).toBe(false)
      await page.setViewportSize({ width: 390, height: 840 })
      await button("预览").click()
      await page.getByRole("heading", { name: "请求预览" }).waitFor()
      await button("查看日志").click()
      const logHeading = page.getByRole("heading", { name: /请求日志/ })
      await logHeading.waitFor()
      expect(
        await logHeading.evaluate(
          (element) => element === document.activeElement,
        ),
      ).toBe(true)
      expect(new URL(page.url()).hash).toBe("#debug")
      await page.setViewportSize({ width: 1280, height: 840 })
      await button("删除字段").last().click()
      expect(await keys.count()).toBe(2)
      await values.first().fill("bad")
      await button("重置模板").click()
      expect(await values.first().inputValue()).toBe("5")
      expect(await page.getByRole("alert").count()).toBe(0)
      expect(await send.isEnabled()).toBe(true)
    } finally {
      await extension.close()
      helper.close()
    }
  },
)

describe.runIf(debug)("protocol editor scenarios", () => {
  let extension: ExtensionHarness
  let helper: MockPasswordsHelper
  let page: Page

  beforeEach(async () => {
    extension = await launchExtension({ showsScrollbars: true })
    helper = await MockPasswordsHelper.install(extension)
    await extension.clearStorage({ appleEnabled: true, theme: "light" })
    page = await extension.openExtensionPage("options.html#debug")
    page.setDefaultTimeout(4000)
    await button("Start pairing").waitFor()
  })
  afterEach(async () => {
    await extension.close()
    helper.close()
  })

  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const input = (name: string) =>
    page.getByRole("textbox", { name, exact: true })
  const logs = () =>
    page
      .locator('[data-slot="collapsible"]')
      .filter({ has: button("Copy request and result") })

  async function pair() {
    await button("Start pairing").click()
    const pin = page.getByLabel("Pairing code", { exact: true })
    await pin.fill(PAIRING_CODE)
    await pin.press("Enter")
    await button("Lock").waitFor()
    await button("Clear").click()
  }

  it("sends command 13 with no fields or a top-level search URL, with no invented reply", async () => {
    await button("Post").click()
    const preview = page.getByRole("region", { name: "Request preview" })
    const send = button("Send")
    await capture(page, "launch-optional")
    expect(await input("Field name").inputValue()).toBe("searchQueryURL")
    expect(await input("Value").inputValue()).toBe("")
    expect(
      JSON.parse((await preview.locator("code").textContent()) ?? "null"),
    ).toEqual({ cmd: 13 })
    await send.click()
    await expect
      .poll(() => helper.launches)
      .toEqual([{ cmd: Cmd.LaunchPasswordsApp }])
    await logs().first().getByText("Sent", { exact: true }).waitFor()
    expect(await logs().first().locator("code").count()).toBe(1)

    const url = "https://192.0.2.15:8443/ui?view=demo&item=a%20b"
    await input("Value").fill(url)
    await button("Preview").click()
    expect(
      JSON.parse((await preview.locator("code").textContent()) ?? "null"),
    ).toEqual({ cmd: 13, searchQueryURL: url })
    expect(helper.launches).toHaveLength(1)
    await button("JSON").click()
    const json = input("Message fields")
    expect(JSON.parse(await json.inputValue())).toEqual({ searchQueryURL: url })
    await button("Form").click()
    await page.setViewportSize({ width: 1280, height: 780 })
    await send.click()
    await expect
      .poll(() => helper.launches.at(-1))
      .toEqual({ cmd: 13, searchQueryURL: url })
    await logs().first().getByText("Sent", { exact: true }).waitFor()
    const shown = await logs().first().locator("code").textContent()
    expect(JSON.parse(shown ?? "null")).toEqual(helper.launches.at(-1))
    await button("Compare with #1").click()
    await logs()
      .first()
      .getByText("Added searchQueryURL", { exact: true })
      .waitFor()
    await capture(page, "launch-search")
    const copied = await copyRecord(button("Copy request and result").first())
    const record = JSON.parse(copied ?? "null")
    expect(record).toMatchObject({
      request: helper.launches.at(-1),
      status: "sent",
    })
    expect(record).not.toHaveProperty("response")

    await button("Remove field").click()
    await button("JSON").click()
    expect(await json.inputValue()).toBe("{}")
    await json.fill('{"extra":')
    await button("searchQueryURL").click()
    await page.getByText("Check the JSON syntax.").waitFor()
    expect(await json.inputValue()).toBe('{"extra":')
    await json.fill('{"extra":false}')
    await button("searchQueryURL").click()
    expect(JSON.parse(await json.inputValue())).toEqual({
      extra: false,
      searchQueryURL: "https://example.test",
    })
    await button("Form").click()
    await input("Value").last().fill("")
    await button("JSON").click()
    expect(JSON.parse(await json.inputValue())).toEqual({ extra: false })
    await button("Form").click()
    expect(await input("Field name").last().inputValue()).toBe("searchQueryURL")
    await input("Value").last().fill("https://example.test")
    await button("JSON").click()
    expect(JSON.parse(await json.inputValue())).toEqual({
      extra: false,
      searchQueryURL: "https://example.test",
    })
    const custom = { searchQueryURL: "中文 测试", extra: false }
    await json.fill(JSON.stringify(custom))
    await button("Form").click()
    expect(await input("Field name").count()).toBe(2)
    await button("JSON").click()
    await send.click()
    await expect
      .poll(() => helper.launches.at(-1))
      .toEqual({ cmd: 13, ...custom })
    await button("Reset template").click()
    expect(await json.inputValue()).toBe("{}")
    expect(helper.launches).toHaveLength(3)
    expect(helper.pairingMessages).toBe(0)
    expect(helper.queries).toEqual([])
  })

  it("aligns the outer url only on demand, leaving the JSON intact and previously sent queries unchanged", async () => {
    await pair()
    await button("JSON").click()
    const outer = input("Top-level url")
    const body = input("Request body")
    const json = '{"URL":"inner.example.test", "ACT":5, "extra":[false,0]}'
    const align = button("Set url from body.URL")
    await body.fill(json)
    await align.click()
    expect(await outer.inputValue()).toBe("inner.example.test")
    expect(
      await outer.evaluate((node) => node === document.activeElement),
    ).toBe(true)
    expect(await body.inputValue()).toBe(json)
    expect(helper.queries).toEqual([])
    await outer.fill("outer.example.test")
    await button("Send").click()
    const first = logs().first()
    await first.getByText(/No matches/).waitFor()
    await first.getByText(/url ≠ body.URL/).waitFor()
    await first
      .getByRole("button", { name: "Message to Helper · Help" })
      .click()
    await page.getByText(/encrypted body \(SMSG\)/).waitFor()
    await page.keyboard.press("Escape")
    await outer.fill("")
    await button("Preview").click()
    const preview = page.getByRole("region", { name: "Request preview" })
    await preview.getByText(/without a top-level url/).waitFor()
    expect(
      JSON.parse((await preview.locator("code").textContent()) ?? "null"),
    ).toEqual({
      cmd: 4,
      qid: "CmdGetLoginNames4URL",
      body: JSON.parse(json),
    })
    await page.setViewportSize({ width: 390, height: 780 })
    await align.click()
    expect(await outer.inputValue()).toBe("inner.example.test")
    await outer.fill("")
    await preview.getByText(/without a top-level url/).waitFor()
    await capture(page, "url-omitted")
    await page.setViewportSize({ width: 1280, height: 760 })
    await button("Send").click()
    await first.getByText(/No matches/).waitFor()
    await first.getByRole("button", { name: /Compare with/ }).click()
    await first.getByText("Removed url", { exact: true }).waitFor()
    await capture(page, "url-removed")
    const original = logs().last()
    await original.getByRole("button").first().click()
    expect(
      JSON.parse(
        (await original
          .locator('code[data-direction="request"]')
          .textContent()) ?? "null",
      ),
    ).toMatchObject({
      url: "outer.example.test",
      body: JSON.parse(json),
    })
    for (const invalid of [
      "{",
      '{"URL":false}',
      '{"URL":""}',
      '{"URL":"first\\nsecond"}',
      '{"url":"other.example.test"}',
    ]) {
      await body.fill(invalid)
      expect(await align.count()).toBe(0)
    }
    await page.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option", { name: /CmdSetPassword/ }).click()
    await body.fill('{"URL":"saved.example.test","NURL":"new.example.test"}')
    expect(await align.count()).toBe(0)
    expect(await outer.inputValue()).toBe("")
    expect(helper.queries).toEqual([4, 4])
  })

  it("selects any method directly, restores each draft and compares repeated requests", async () => {
    await pair()
    const method = page.getByRole("combobox", { name: "Method", exact: true })
    const chosen = (name: RegExp) => page.getByRole("option", { name })
    await input("Value").nth(1).fill("first.example.test")
    await page.getByText(/url and body.URL differ/).waitFor()
    await button("Send").click()
    await logs()
      .first()
      .getByText(/No matches/)
      .waitFor()
    await method.click()
    await capture(page, "methods")
    await chosen(/LaunchPasswordsApp/).click()
    expect(await button("Post").getAttribute("aria-pressed")).toBe("true")
    await input("Value").fill("https://second.example.test")
    await method.click()
    await chosen(/CmdGetLoginNames4URL/).click()
    expect(await input("Value").nth(1).inputValue()).toBe("first.example.test")
    await method.click()
    await chosen(/CmdGetPassword4LoginName/).click()
    await input("Value").last().fill("draft-only")
    await method.click()
    await chosen(/CmdGetLoginNames4URL/).click()
    expect(await input("Value").nth(1).inputValue()).toBe("first.example.test")
    await button("Remove field").first().click()
    await button("Restore ACT").click()
    expect(await input("Value").first().inputValue()).toBe("first.example.test")
    await input("Value").first().fill("third.example.test")
    await button("Send").click()
    await logs()
      .first()
      .getByText(/No matches/)
      .waitFor()
    await logs()
      .first()
      .getByRole("button", { name: /Compare with/ })
      .click()
    await logs().first().getByText("body.URL", { exact: true }).waitFor()
    await capture(page, "comparison")
    await logs().last().getByRole("button").first().click()
    await logs().last().locator("code").first().waitFor()
    await button("Preview").click()
    await button("Request log").click()
    expect(await logs().last().locator("code").first().isVisible()).toBe(true)
    expect(
      await logs().first().getByText("body.URL", { exact: true }).isVisible(),
    ).toBe(true)
    await button("Post").click()
    expect(await input("Value").inputValue()).toBe(
      "https://second.example.test",
    )
    expect(helper.launches).toEqual([])
  })

  it("keeps the method list and the selected method usable at 360px", async () => {
    await page.setViewportSize({ width: 360, height: 560 })
    const method = page.getByRole("combobox", { name: "Method", exact: true })
    await method.click()
    await capture(page, "methods-narrow")
    const options = page.getByRole("option")
    expect(await options.count()).toBe(9)
    await page.keyboard.press("End")
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("Enter")
    expect(await input("Command").inputValue()).toBe("13")
    expect(await input("Field name").inputValue()).toBe("searchQueryURL")
    await capture(page, "launch-narrow")
  })

  it("recovers from the helper disconnecting, without prompting for a new code", async () => {
    await pair()
    helper.disconnect()
    await page
      .getByText(/Helper unavailable/)
      .first()
      .waitFor()
    for (const kind of ["Query", "Plain", "Post"]) {
      await button(kind).click()
      expect(await button("Send").isDisabled()).toBe(true)
    }
    await button("Refresh status").click()
    await button("Start pairing").waitFor()
    expect(helper.pairingMessages).toBe(2)
    await button("Query").click()
    expect(await button("Send").isDisabled()).toBe(true)
    await button("Plain").click()
    await page.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option", { name: /Hello/ }).click()
    await button("Send").click()
    await logs()
      .first()
      .getByText(/capabilities/)
      .first()
      .waitFor()
    await pair()
    expect(helper.pairingMessages).toBe(4)
  })

  it("keeps send and cancel reachable across short split-view windows", async () => {
    await button("Plain").click()
    await button("Advanced").click()
    await input("Reply command").fill("82")
    await input("Timeout (ms)").fill("60000")
    for (const [width, height] of [
      [1215, 540],
      [1216, 540],
      [1280, 480],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      for (const name of ["Send", "Cancel request"]) {
        const action = button(name)
        await action.waitFor()
        expect(
          await action.evaluate((element) => {
            const rect = element.getBoundingClientRect()
            return (
              rect.bottom <= innerHeight &&
              element.contains(
                document.elementFromPoint(
                  rect.left + rect.width / 2,
                  rect.top + rect.height / 2,
                ),
              )
            )
          }),
          `${name} at ${width}x${height}`,
        ).toBe(true)
        await action.click()
      }
      await logs().first().getByText("Cancelled", { exact: true }).waitFor()
      await capture(page, `short-${width}`)
    }
    await logs()
      .first()
      .getByRole("button", { name: /Compare with/ })
      .click()
    await logs().first().getByText("Both requests were cancelled.").waitFor()
    expect(
      await logs().first().getByText("Response", { exact: true }).count(),
    ).toBe(0)
  })

  it("keeps help for a long custom key on screen and returns focus after Escape", async () => {
    await page.setViewportSize({ width: 360, height: 520 })
    await button("Add field").click()
    const name = input("Field name").last()
    await name.fill("test".repeat(200))
    await name.press("Tab")
    const trigger = page.getByRole("button", { name: /^test.*Help$/ })
    expect(
      await trigger.evaluate((element) => document.activeElement === element),
    ).toBe(true)
    await page.keyboard.press("Enter")
    const help = page.getByRole("dialog")
    await help.waitFor()
    const bounds = await help.boundingBox()
    expect(bounds?.y).toBeGreaterThanOrEqual(0)
    expect(bounds && bounds.y + bounds.height).toBeLessThanOrEqual(520)
    await capture(page, "long-help")
    await page.keyboard.press("Escape")
    await help.waitFor({ state: "hidden" })
    expect(
      await trigger.evaluate((element) => document.activeElement === element),
    ).toBe(true)
  })

  it("keeps every mock entry for a shared IP, with long text and distinct ports", async () => {
    await pair()
    const site = "192.0.2.30"
    helper.logins = Array.from({ length: 40 }, (_, index) => ({
      site,
      username: index === 39 ? `长文本<&>${"x".repeat(350)}` : "same-name",
      alsoFor: [`${site}:${8000 + index}`],
      password: "fixture-only",
    }))
    await input("Top-level url").fill("outer.example.test")
    await input("Value").nth(1).fill(site)
    await button("Send").click()
    const result = logs().first().locator('code[data-direction="response"]')
    await result.waitFor()
    const expected = helper.logins.map(({ username, alsoFor }) => ({
      USR: username,
      PWD: "Not Included",
      sites: [site, ...(alsoFor ?? [])],
    }))
    expect(JSON.parse((await result.textContent()) ?? "null")).toEqual({
      STATUS: 0,
      Entries: expected,
    })
    for (const width of [1440, 1216, 1024, 390]) {
      await page.setViewportSize({ width, height: 760 })
      await result.getByText(/长文本/).scrollIntoViewIfNeeded()
      await capture(page, `long-reply-${width}`)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    await input("Value").nth(1).fill("missing.example.test")
    await button("Send").click()
    await logs()
      .first()
      .getByText(/No matches/)
      .waitFor()
    expect(await logs().count()).toBe(2)
    expect(
      await logs()
        .nth(1)
        .getByRole("button")
        .first()
        .getAttribute("aria-expanded"),
    ).toBe("false")
    await logs().nth(1).getByRole("button").first().click()
    expect(
      await logs()
        .nth(1)
        .locator('code[data-direction="response"]')
        .textContent(),
    ).toContain("长文本")
    await button("Clear").click()
    await page.getByText("No requests yet").waitFor()
    expect(await logs().count()).toBe(0)
    expect(
      await page.getByRole("region", { name: "Request preview" }).count(),
    ).toBe(1)
  })

  it("drops paired data and drafts when another window locks Passwords, then allows a fresh pairing", async () => {
    await pair()
    helper.logins = [
      {
        site: "example.test",
        username: "previous-session",
        password: "fixture-only",
      },
    ]
    await button("Send").click()
    await logs()
      .first()
      .getByText(/previous-session/)
      .waitFor()
    await input("Top-level url").fill("edited.example.test")
    await button("Plain").click()
    await input("Value").fill("other-draft")
    await button("Query").click()
    await extension.lockFromElsewhere()
    await page.bringToFront()
    await button("Start pairing").waitFor()
    expect(await button("Send").isDisabled()).toBe(true)
    expect(await page.locator("main").textContent()).not.toContain(
      "previous-session",
    )
    expect(await input("Top-level url").inputValue()).toBe("example.test")
    await button("Plain").click()
    expect(await input("Value").inputValue()).not.toBe("other-draft")
    await pair()
    expect(await logs().count()).toBe(0)
    expect(
      await page.getByRole("region", { name: "Request preview" }).count(),
    ).toBe(1)
  })

  it("never restores a pending exchange after locking from a second tab", async () => {
    await pair()
    const other = await extension.openExtensionPage("options.html#debug")
    await page.bringToFront()
    await page.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option", { name: /CmdGetPassword4LoginName/ }).click()
    const release = helper.holdReads()
    try {
      await input("Value").last().fill("before-lock")
      await button("Send").click()
      await expect.poll(() => helper.queries.length).toBe(1)
      await other.bringToFront()
      await other.getByRole("button", { name: "Lock", exact: true }).click()
      await other
        .getByRole("button", { name: "Start pairing", exact: true })
        .waitFor({ timeout: 4000 })
      await page.getByText("No requests yet").waitFor()
      await page.bringToFront()
      await button("Start pairing").waitFor()
      expect(await button("Cancel request").count()).toBe(0)
      expect(await input("Value").count()).toBe(2)
    } finally {
      release()
    }
    await pair()
    await button("Send").click()
    await logs()
      .first()
      .getByText(/No matches/)
      .waitFor()
    expect(await logs().count()).toBe(1)
    expect(await page.locator("main").textContent()).not.toContain(
      "before-lock",
    )
  })

  it("keeps a running request immutable across edits, switches and repeated shortcuts", async () => {
    await pair()
    await page.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option", { name: /CmdGetPassword4LoginName/ }).click()
    const release = helper.holdReads()
    try {
      await input("Value").last().fill("initial")
      await button("Send").click()
      await button("Cancel request").waitFor()
      expect(await button("Clear").isDisabled()).toBe(true)
      expect(await button("Copy request and result").isDisabled()).toBe(true)
      await input("Value").last().fill("edited")
      await input("Value").last().press("Control+Enter")
      await button("Plain").click()
      await input("Value").press("Meta+Enter")
      await button("Cancel request").click()
      await logs().first().getByText("Cancelled", { exact: true }).waitFor()
      expect(helper.queries).toEqual([Cmd.GetPasswordForLoginName])
      expect(await logs().first().locator("code").count()).toBe(1)
      expect(await logs().first().textContent()).toContain("initial")
      expect(await logs().first().textContent()).not.toContain("edited")
      await button("Query").click()
      expect(await input("Value").last().inputValue()).toBe("edited")
      await button("Send").click()
      await expect.poll(() => helper.queries.length).toBe(2)
    } finally {
      release()
    }
    await logs()
      .first()
      .getByText(/No matches/)
      .waitFor()
    expect(await logs().count()).toBe(2)
    expect(await logs().first().textContent()).toContain("edited")
    expect(await logs().last().textContent()).toContain("Cancelled")
  })

  it("round-trips multiline strings without losing focus and removes the last row by keyboard", async () => {
    await button("Plain").click()
    await button("JSON").click()
    const json = input("Message fields")
    await json.fill(
      JSON.stringify({
        title: "line one\nline two",
        flag: true,
        none: null,
        n: -1.25,
      }),
    )
    await button("Form").click()
    const values = input("Value")
    expect(await values.nth(2).inputValue()).toBe("null")
    await values.first().fill("edited")
    expect(
      await values
        .first()
        .evaluate((element) => document.activeElement === element),
    ).toBe(true)
    await page.keyboard.type(" line")
    await page.keyboard.press("Enter")
    await page.keyboard.type("next")
    await button("JSON").click()
    expect(JSON.parse(await json.inputValue())).toEqual({
      title: "edited line\nnext",
      flag: true,
      none: null,
      n: -1.25,
    })
    await button("Form").click()
    for (let remaining = 3; remaining >= 0; remaining--) {
      await button("Remove field").last().press("Enter")
      await expect.poll(() => input("Field name").count()).toBe(remaining)
      const target =
        remaining === 0 ? button("Add field") : input("Field name").last()
      await expect
        .poll(() =>
          target.evaluate((element) => document.activeElement === element),
        )
        .toBe(true)
    }
    await button("JSON").click()
    expect(await json.inputValue()).toBe("{}")
  })

  it("rejects reserved plain fields and retains only the 20 newest exchanges", async () => {
    await button("Plain").click()
    await button("JSON").click()
    const json = input("Message fields")
    for (const key of ["cmd", "frameId", "tabId"]) {
      await json.fill(JSON.stringify({ [key]: 1 }))
      await button("Send").click()
      await page.getByText(/Set cmd in the command field/).waitFor()
      expect(await logs().count()).toBe(0)
    }
    for (let index = 0; index < 22; index++) {
      await json.fill(JSON.stringify({ sequence: index }))
      await json.press("Control+Enter")
      const reply = logs().first().locator('code[data-direction="response"]')
      await expect
        .poll(
          async () =>
            JSON.parse((await reply.textContent()) ?? "null").sequence,
        )
        .toBe(index)
    }
    expect(await logs().count()).toBe(20)
    await logs().last().getByRole("button").first().click()
    const oldest = logs().last()
    expect(
      JSON.parse(
        (await oldest
          .locator('code[data-direction="request"]')
          .textContent()) ?? "null",
      ),
    ).toMatchObject({ cmd: 3, sequence: 2 })
    expect(
      JSON.parse(
        (await oldest
          .locator('code[data-direction="response"]')
          .textContent()) ?? "null",
      ),
    ).toMatchObject({ sequence: 2 })
    await page.reload()
    await page.getByText("No requests yet").waitFor()
    expect(helper.pairingMessages).toBe(0)
  })
})
