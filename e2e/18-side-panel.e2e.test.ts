import type { Page } from "playwright-core"
import { expect, it } from "vitest"
import {
  type ChromeStorageGlobal,
  launchExtension,
  openPopupWindow,
  restartWorker,
} from "./harness"
import { startMockBitwarden } from "./mock-bitwarden"
import { MockPasswordsHelper, PAIRING_CODE } from "./mock-passwords-helper"
import { startTestSite } from "./test-site"
import { seedTwoVaults } from "./two-vaults"

type Chrome = {
  chrome: {
    extension: { getViews(): Window[] }
    runtime: {
      sendMessage(message: {
        type: string
        keyward?: number
        payload?: object
      }): Promise<unknown>
    }
    windows: {
      create(options: { url: string }): Promise<unknown>
      getCurrent(): Promise<{ id: number }>
    }
    action: { getPopup(options: object): Promise<string> }
    sidePanel: {
      open(options: { windowId: number }): Promise<void>
      getOptions(options: object): Promise<{ enabled?: boolean }>
      getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }>
    }
  }
}

async function openPanel(settings: Page) {
  const windowId = await settings.evaluate(async () => {
    const { chrome } = globalThis as unknown as Chrome
    return (await chrome.windows.getCurrent()).id
  })
  await settings.evaluate(
    (id) =>
      (globalThis as unknown as Chrome).chrome.sidePanel.open({ windowId: id }),
    windowId,
  )
}

/** Playwright does not include browser side panels in context.pages(). */
function panelState(observer: Page) {
  return observer.evaluate(() => {
    const { chrome } = globalThis as unknown as Chrome
    const panel = chrome.extension
      .getViews()
      .find((view) => view.location.pathname === "/sidepanel.html")
    if (!panel) return null
    const { document } = panel
    const root = document.documentElement
    const options = document.querySelector("iframe")?.contentDocument
    return {
      settings: !!options?.querySelector("nav [role=combobox]"),
      siteFilter: options?.querySelector<HTMLInputElement>("main input")?.value,
      rows: [...document.querySelectorAll<HTMLElement>("[data-row]")].map(
        (r) => r.textContent,
      ),
      text: document.body.textContent,
      overflow: {
        x: root.scrollWidth - panel.innerWidth,
        y: root.scrollHeight - panel.innerHeight,
      },
      search:
        document.querySelector<HTMLInputElement>("input[type=search]")?.value,
    }
  })
}

function clickInPanel(observer: Page, name: string) {
  return observer.evaluate((label) => {
    const { chrome } = globalThis as unknown as Chrome
    const current = chrome.extension
      .getViews()
      .find((view) => view.location.pathname === "/sidepanel.html")
    const root = current?.document
    if (!root) return false
    const doc = root.querySelector("iframe")?.contentDocument ?? root
    const buttons = doc.querySelectorAll<HTMLElement>(
      'button,[role="menuitem"]',
    )
    const button = Array.from(buttons).find(
      (node) =>
        (node.getAttribute("aria-label") ?? node.textContent?.trim()) === label,
    )
    if (!button) return false
    button.click()
    return true
  }, name)
}

it("opens the native panel, follows only its own window and drops locked rows", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const site = await startTestSite()
  onTestFinished(() => site.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  const local = site.origin
  const ip = local.replace("localhost", "127.0.0.1")
  server.reset({
    ciphers: [local, ip].map((uri, index) => ({
      Id: `sample-${index}`,
      Type: 1,
      Edit: true,
      Reprompt: 0,
      Name: server.encrypt(`Sample ${index}`),
      Login: {
        Username: server.encrypt(index ? "ip-user" : "local-user"),
        Password: server.encrypt("example"),
        Uris: [{ Uri: server.encrypt(uri), Match: 1 }],
      },
    })),
  })
  await ext.seedBitwarden({ server })
  const observer = await ext.openExtensionPage("options.html#general")
  await observer
    .getByRole("button", { name: "Side panel", exact: true })
    .click()
  await observer
    .getByRole("button", { name: "Side panel", pressed: true })
    .waitFor()
  await openPanel(observer)
  const first = await ext.context.newPage()
  await first.goto(`${local}/login`)
  const rows = async () => (await panelState(observer))?.rows
  // Chrome can still be resizing its native panel when the first row mounts.
  await expect
    .poll(() => panelState(observer))
    .toMatchObject({
      rows: [expect.stringContaining("local-user")],
      overflow: { x: 0, y: 0 },
      search: "",
    })
  const pageCount = ext.context.pages().length
  await expect.poll(() => clickInPanel(observer, "Keyward menu")).toBe(true)
  await expect
    .poll(() => clickInPanel(observer, "Rules for this site"))
    .toBe(true)
  await expect
    .poll(() => panelState(observer))
    .toMatchObject({ settings: true, siteFilter: "localhost" })
  expect(ext.context.pages()).toHaveLength(pageCount)
  await expect.poll(() => clickInPanel(observer, "Back")).toBe(true)
  await expect.poll(rows).toEqual([expect.stringContaining("local-user")])
  const second = await ext.context.newPage()
  await second.goto(`${ip}/login`)
  await expect.poll(rows).toEqual([expect.stringContaining("ip-user")])
  await first.bringToFront()
  await expect.poll(rows).toEqual([expect.stringContaining("local-user")])
  expect((await panelState(observer))?.overflow).toEqual({ x: 0, y: 0 })
  await first.goto(`${ip}/login`)
  await expect.poll(rows).toEqual([expect.stringContaining("ip-user")])
  const other = ext.context.waitForEvent("page")
  await ext.serviceWorker.evaluate(async (url) => {
    await (globalThis as unknown as Chrome).chrome.windows.create({ url })
  }, `${local}/login`)
  const away = await other
  await away.waitForLoadState()
  expect(await rows()).toEqual([expect.stringContaining("ip-user")])
  await first.goto(`${local}/login`)
  await expect.poll(rows).toEqual([expect.stringContaining("local-user")])
  await first.goto(`${ip}/login`)
  await expect.poll(rows).toEqual([expect.stringContaining("ip-user")])
  await ext.lockFromElsewhere()
  await expect.poll(rows).toEqual([])
  expect((await panelState(observer))?.text).not.toContain("ip-user")
})

it("keeps the selected toolbar action across a worker restart and switches back to the popup", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  await ext.clearStorage({ language: "en" })
  const settings = await ext.openExtensionPage("options.html#general")
  settings.setDefaultTimeout(5000)
  const mode = () =>
    settings.evaluate(async () => {
      const { chrome } = globalThis as unknown as Chrome
      return {
        panelAction:
          (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick ===
          true,
        panelEnabled: (await chrome.sidePanel.getOptions({})).enabled,
        popup: await chrome.action.getPopup({}),
      }
    })
  const popupMode = {
    panelAction: false,
    panelEnabled: false,
    popup: ext.extensionUrl("popup.html"),
  }
  const sideMode = { panelAction: true, panelEnabled: true, popup: "" }
  const popup = settings.getByRole("button", { name: "Popup", exact: true })
  const panel = settings.getByRole("button", {
    name: "Side panel",
    exact: true,
  })
  await expect.poll(() => popup.getAttribute("aria-pressed")).toBe("true")
  await expect.poll(mode).toEqual(popupMode)
  const toolbar = await openPopupWindow(ext, "popup.html", 380, 600)
  await toolbar.getByRole("button", { name: "Keyward menu" }).click()
  await toolbar.getByRole("menuitem", { name: "Settings" }).waitFor()
  expect(
    await toolbar.getByRole("menuitem", { name: /side panel/i }).count(),
  ).toBe(0)
  await toolbar.close()
  await panel.click()
  await expect.poll(mode).toEqual(sideMode)
  await openPanel(settings)
  await expect.poll(() => panelState(settings)).not.toBeNull()
  await restartWorker(ext, settings, ext.serviceWorker)
  await expect.poll(() => panel.getAttribute("aria-pressed")).toBe("true")
  await expect.poll(mode).toEqual(sideMode)
  await expect.poll(() => panelState(settings)).not.toBeNull()
  await popup.click()
  await expect.poll(mode).toEqual(popupMode)
  await expect.poll(() => panelState(settings)).toBeNull()
  await settings.reload()
  await expect.poll(() => popup.getAttribute("aria-pressed")).toBe("true")
  await expect.poll(mode).toEqual(popupMode)
  await panel.click()
  await expect.poll(mode).toEqual(sideMode)
  await openPanel(settings)
  await expect.poll(() => panelState(settings)).not.toBeNull()
  await expect.poll(() => clickInPanel(settings, "Keyward menu")).toBe(true)
  await expect.poll(() => clickInPanel(settings, "Close side panel")).toBe(true)
  await expect.poll(() => panelState(settings)).toBeNull()
  await expect.poll(mode).toEqual(sideMode)
  await openPanel(settings)
  await expect.poll(() => panelState(settings)).not.toBeNull()
  const pageCount = ext.context.pages().length
  await expect.poll(() => clickInPanel(settings, "Keyward menu")).toBe(true)
  await expect.poll(() => clickInPanel(settings, "Settings")).toBe(true)
  await expect
    .poll(() => panelState(settings))
    .toMatchObject({ settings: true })
  expect(ext.context.pages()).toHaveLength(pageCount)
  await settings.evaluate(() => {
    const { chrome } = globalThis as unknown as Chrome
    const current = chrome.extension
      .getViews()
      .find((view) => view.location.pathname === "/sidepanel.html")
    const frame = current?.document.querySelector("iframe")?.contentWindow
    if (!frame) throw new Error("Missing panel settings")
    frame.location.hash = "general"
  })
  await expect.poll(() => clickInPanel(settings, "Popup")).toBe(true)
  await expect.poll(() => panelState(settings)).toBeNull()
  await expect.poll(mode).toEqual(popupMode)
})

it("isolates panel navigation and drafts from toolbar and pending views at narrow widths", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  await ext.seedBitwarden({ server })
  const draft = { name: "generator" }
  await ext.serviceWorker.evaluate(async (view) => {
    const { storage } = (globalThis as unknown as ChromeStorageGlobal).chrome
    await storage.session.set({
      "popup.view": view,
      "popup.viewCache": {
        savedAt: Date.now(),
        query: "toolbar-only",
        view: { name: "main" },
        addDraft: { username: "toolbar-draft" },
      },
    })
  }, draft)
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  await panel.setViewportSize({ width: 320, height: 530 })
  const search = panel.getByRole("searchbox")
  expect(await search.inputValue()).toBe("")
  await panel.getByRole("button", { name: "Keyward menu" }).click()
  await panel.getByRole("menuitem", { name: "Settings" }).waitFor()
  expect(
    await panel
      .getByRole("menuitem", { name: /Open in side panel|Open in a window/ })
      .count(),
  ).toBe(0)
  await panel.keyboard.press("Escape")
  await panel.getByRole("menu").waitFor({ state: "detached" })
  await search.fill("panel-only")
  await panel.getByText("No matches", { exact: true }).waitFor()
  await panel.getByRole("button", { name: "Add item" }).click()
  expect(await panel.locator("#add-username").inputValue()).toBe("")
  await panel.locator("#add-username").fill("panel-draft")
  for (const width of [320, 380, 540]) {
    await panel.setViewportSize({ width, height: 600 })
    expect(
      await panel.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  }
  await panel.close()
  const state = await ext.serviceWorker.evaluate(async () => {
    const { storage } = (globalThis as unknown as ChromeStorageGlobal).chrome
    return {
      ...(await storage.session.get("popup.view")),
      ...(await storage.session.get("popup.viewCache")),
    }
  })
  expect(state).toMatchObject({
    "popup.view": draft,
    "popup.viewCache": {
      query: "toolbar-only",
      addDraft: { username: "toolbar-draft" },
    },
  })
})

it("shows the list beside the selected item, keeps focus and discards revealed values on selection changes", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  server.reset({
    ciphers: [
      ...["Alpha", "Beta", "Gamma"].map((name, index) => ({
        Id: `item-${index}`,
        Type: 1,
        Edit: true,
        Reprompt: 0,
        Name: server.encrypt(name),
        Login: {
          Username: server.encrypt(`${name.toLowerCase()}@example.test`),
          Password: server.encrypt(`Sample-${index}`),
          Uris: [{ Uri: server.encrypt("https://example.test/"), Match: 1 }],
        },
      })),
      {
        Id: "note-sample",
        Type: 2,
        Reprompt: 0,
        Edit: true,
        Name: server.encrypt("Memo"),
        Notes: server.encrypt("Example content"),
        SecureNote: { Type: 0 },
      },
    ],
  })
  await ext.seedBitwarden({ server, name: "Team" })
  // Only count message types. Hold a detail reply so the intermediate frames are observable.
  await ext.context.addInitScript(() => {
    if (location.pathname !== "/sidepanel.html") return
    const { runtime } = (globalThis as unknown as Chrome).chrome
    const send = runtime.sendMessage.bind(runtime)
    runtime.sendMessage = async (message) => {
      if (
        [
          "popup.details",
          "popup.note",
          "popup.oneTimeCode",
          "popup.revealPassword",
          "popup.copyPassword",
          "popup.transferTargets",
        ].includes(message.type)
      )
        performance.mark(message.type)
      if (message.type === "popup.details")
        await new Promise((resolve) => setTimeout(resolve, 180))
      return send(message)
    }
  })
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  const resize = async (width: number) => {
    await panel.setViewportSize({ width, height: 700 })
    await expect
      .poll(() => panel.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width)
  }
  const shot = async (name: string) => {
    if (process.env.KEYWARD_UI_SHOTS_DIR)
      await panel.screenshot({
        path: `${process.env.KEYWARD_UI_SHOTS_DIR}/panel-${name}.png`,
        animations: "disabled",
      })
  }
  await resize(1080)
  const rows = panel.locator("[data-row]")
  const detail = panel.locator("[data-panel-detail]")
  await expect.poll(() => rows.count()).toBe(4)
  const close = detail.getByRole("button", {
    name: "Close details",
    exact: true,
  })
  const checkClosePosition = async () => {
    const edit = detail.getByRole("button", { name: "Edit", exact: true })
    await edit.waitFor()
    const [pane, button, action] = await Promise.all([
      detail.boundingBox(),
      close.boundingBox(),
      edit.boundingBox(),
    ])
    if (!pane || !button || !action) throw new Error("Missing panel controls")
    expect(button.y - pane.y).toBeLessThanOrEqual(8)
    expect(pane.x + pane.width - button.x - button.width).toBeLessThanOrEqual(
      12,
    )
    expect(button.y + button.height).toBeLessThan(action.y)
    expect(button.x).toBeGreaterThan(action.x)
  }
  const unselected = async () => {
    await panel.locator('[data-panel-layout="single"]').waitFor()
    expect(await detail.count()).toBe(0)
    expect(await panel.locator("[data-row][aria-current]").count()).toBe(0)
    expect(
      await panel
        .getByRole("button", { name: "View details", exact: true })
        .count(),
    ).toBe(0)
  }
  await unselected()
  expect((await rows.allTextContents()).join(" ")).not.toContain("Team")
  const list = panel.getByRole("searchbox")
  const before = await list.boundingBox()
  expect(before?.width).toBeGreaterThan(1000)
  expect(
    await panel.evaluate(
      () =>
        performance
          .getEntriesByType("mark")
          .filter((m) => m.name.startsWith("popup.")).length,
    ),
  ).toBe(0)
  await shot("wide")
  await rows.first().click()
  await detail.getByText("alpha@example.test", { exact: true }).waitFor()
  await expect
    .poll(() => rows.first().getAttribute("aria-current"))
    .toBe("true")
  expect(await list.boundingBox()).toEqual(before)
  await detail
    .getByRole("button", { name: "Show password", exact: true })
    .waitFor()
  expect(
    await panel.evaluate(
      () => performance.getEntriesByName("popup.details").length,
    ),
  ).toBe(1)
  await checkClosePosition()
  await shot("split")
  await detail
    .getByRole("button", { name: "Show password", exact: true })
    .click()
  await expect.poll(() => detail.textContent()).toContain("Sample-0")
  await rows.first().focus()
  const frames = await panel.evaluate(async () => {
    const active = document.activeElement
    if (!active) throw new Error("No focused row")
    active.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "ArrowDown" }),
    )
    const samples = []
    for (let index = 0; index < 8; index++) {
      await new Promise(requestAnimationFrame)
      const pane = document.querySelector("[data-panel-detail]")
      const box = pane?.querySelector("section")?.getBoundingClientRect()
      samples.push({
        current: pane?.textContent?.includes("beta@example.test"),
        previous: pane?.textContent?.includes("Sample-0"),
        placeholder: !!pane?.querySelector("[data-slot=skeleton]"),
        position: [box?.x, box?.y, box?.width],
      })
    }
    return samples
  })
  for (const frame of frames) {
    expect(frame).toMatchObject({
      current: true,
      previous: false,
      placeholder: false,
    })
    expect(frame.position).toEqual(frames[0]?.position)
  }
  await detail.getByText("beta@example.test", { exact: true }).waitFor()
  expect(await rows.nth(1).getAttribute("aria-current")).toBe("true")
  expect(await detail.textContent()).not.toContain("Sample-0")
  expect(await detail.textContent()).not.toContain("Sample-1")
  await resize(420)
  await expect.poll(() => rows.count()).toBe(0)
  await detail.getByText("beta@example.test", { exact: true }).waitFor()
  await detail.getByRole("button", { name: "Back", exact: true }).waitFor()
  expect(await close.count()).toBe(0)
  await resize(760)
  await expect.poll(() => rows.count()).toBe(4)
  await detail.getByText("beta@example.test", { exact: true }).waitFor()
  const tops = await panel
    .locator("footer button")
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    )
  expect(new Set(tops).size).toBe(1)
  await checkClosePosition()
  await shot("split-min")
  await panel.keyboard.press("Escape")
  await detail.waitFor({ state: "detached" })
  await unselected()
  await list.fill("Memo")
  await expect.poll(() => rows.count()).toBe(1)
  await unselected()
  expect(await panel.locator("body").textContent()).not.toContain(
    "Example content",
  )
  expect(
    await panel.evaluate(
      () => performance.getEntriesByName("popup.note").length,
    ),
  ).toBe(0)
  await rows.first().click()
  await detail.getByText("Example content", { exact: true }).waitFor()
  await checkClosePosition()
  await shot("split-note")
  await close.click()
  await unselected()
  expect(await list.inputValue()).toBe("Memo")
  await list.fill("")
  await expect.poll(() => rows.count()).toBe(4)
  await rows.nth(2).click()
  await detail.getByText("gamma@example.test", { exact: true }).waitFor()
  await panel.getByRole("searchbox").fill("Beta")
  await detail.waitFor({ state: "detached" })
  await expect.poll(() => rows.count()).toBe(1)
  await unselected()
  await list.press("Enter")
  await detail.getByText("beta@example.test", { exact: true }).waitFor()
  expect(
    await rows.first().evaluate((row) => document.activeElement === row),
  ).toBe(true)
  await close.click()
  await unselected()
  expect(await list.inputValue()).toBe("Beta")
  await expect
    .poll(() => rows.first().evaluate((row) => document.activeElement === row))
    .toBe(true)
  await panel.keyboard.press("Enter")
  await close.focus()
  await panel.keyboard.press("/")
  expect(await list.evaluate((input) => document.activeElement === input)).toBe(
    true,
  )
  await list.fill("")
  await expect.poll(() => rows.count()).toBe(4)
  await unselected()
  for (const index of [0, 2, 0, 1, 2, 1]) await rows.nth(index).click()
  await detail
    .getByRole("button", { name: "Show password", exact: true })
    .waitFor()
  expect(await detail.textContent()).toContain("beta@example.test")
  expect(await detail.textContent()).not.toContain("Sample-0")
  await ext.lockFromElsewhere()
  await detail.waitFor({ state: "detached" })
  await expect.poll(() => rows.count()).toBe(0)
  await unselected()
})

it("opens from the entire highlighted row and keeps the quick actions independent", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  server.reset({
    ciphers: ["First", "Second"].map((name, index) => ({
      Id: `item-${index}`,
      Type: 1,
      Edit: true,
      Reprompt: 0,
      Name: server.encrypt(name),
      Login: {
        Username: server.encrypt(`user${index}`),
        Password: server.encrypt("example"),
        Uris: [],
      },
    })),
  })
  await ext.seedBitwarden({ server })
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  await panel.setViewportSize({ width: 980, height: 650 })
  await panel.getByText("user0").waitFor()
  await checkRowEdges(panel, true)
  await panel.close()
  await ext.seedBitwarden({
    server,
    settings: { language: "en", density: "compact" },
  })
  const narrow = await ext.openExtensionPage("sidepanel.html")
  await narrow.setViewportSize({ width: 360, height: 650 })
  await checkRowEdges(narrow, false)
  await narrow.close()
  const popup = await openPopupWindow(ext, "popup.html", 380, 600)
  await checkRowEdges(popup, false)
})

async function checkRowEdges(panel: Page, split: boolean) {
  panel.setDefaultTimeout(5000)
  const rows = panel.locator("[data-row]")
  const detail = split
    ? panel.locator("[data-panel-detail]")
    : panel.getByRole("heading", {
        name: "Login details",
        exact: true,
      })
  const username = panel.getByRole("button", {
    name: "Copy username for Second",
  })
  await rows.nth(1).hover()
  await username.click()
  expect(await detail.count()).toBe(0)
  const initialTop = await rows
    .first()
    .evaluate((element) => element.getBoundingClientRect().top)
  for (const [index, edge] of [
    "left",
    "right",
    "top",
    "bottom",
    "gap",
  ].entries()) {
    const row = rows.nth(index % 2)
    await row.hover()
    const point = await row.evaluate((button, side) => {
      const shell = button.parentElement
      if (!shell) throw new Error("Missing row")
      const { left, right, top, bottom, width, height } =
        shell.getBoundingClientRect()
      let x = left + width / 2
      let y = top + height / 2
      if (side === "left") x = left + 1
      if (side === "right") x = right - 1
      if (side === "top") y = top + 1
      if (side === "bottom") y = bottom - 1
      if (side === "gap") {
        const [first, second] = shell.querySelectorAll("button:not([data-row])")
        if (!first || !second) throw new Error("Missing quick actions")
        x =
          (first.getBoundingClientRect().right +
            second.getBoundingClientRect().left) /
          2
      }
      return {
        x,
        y,
        opens:
          document.elementFromPoint(x, y)?.closest("[data-row]") === button,
      }
    }, edge)
    expect(point.opens, edge).toBe(true)
    await panel.mouse.click(point.x, point.y)
    await detail.waitFor()
    const content = split ? panel.locator("[data-panel-detail]") : panel
    await content.getByText(`user${index % 2}`, { exact: true }).waitFor()
    if (!split) {
      await panel.keyboard.press("Escape")
      await detail.waitFor({ state: "detached" })
      await rows.nth(1).waitFor()
    }
    expect(
      await rows
        .first()
        .evaluate((element) => element.getBoundingClientRect().top),
    ).toEqual(initialTop)
  }
}

it("adapts locked providers, non-web pages, searches and account actions to the entire panel", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const first = await startMockBitwarden()
  const second = await startMockBitwarden({
    email: "team@example.test",
    userId: "sample-team",
  })
  onTestFinished(() => first.close())
  onTestFinished(() => second.close())
  const helper = await MockPasswordsHelper.install(ext)
  onTestFinished(() => helper.close())
  helper.logins = []
  first.reset({
    ciphers: [
      {
        Id: "first",
        Type: 1,
        Edit: true,
        Reprompt: 0,
        Name: first.encrypt("Example"),
        Login: {
          Username: first.encrypt("alex"),
          Password: first.encrypt("sample"),
          Uris: [],
        },
      },
    ],
  })
  await seedTwoVaults(
    ext,
    { server: first, name: "Studio", unlocked: false },
    { server: second, name: "Office", unlocked: false },
    () => ({ appleEnabled: true, theme: "dark", language: "en" }),
  )
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  const studio = panel.getByRole("button", { name: /Unlock Bitwarden Studio/ })
  const heading = panel.getByRole("heading", { name: "Unlock a vault" })
  const search = panel.getByRole("searchbox")
  const add = panel.getByRole("button", { name: "Add item" })
  const fullPanel = async (width: number) => {
    await panel.setViewportSize({ width, height: 910 })
    const menu = panel.getByRole("button", { name: "Keyward menu" })
    const bounds = await menu.boundingBox()
    expect(bounds?.x).toBeGreaterThan(width - 70)
    expect(
      await panel.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
    expect(await panel.locator("[data-panel-detail]").count()).toBe(0)
  }
  const locked = async (width: number) => {
    await heading.waitFor()
    await fullPanel(width)
    const card = await studio.boundingBox()
    if (!card) throw new Error("Missing account")
    expect(card.x + card.width / 2).toBeCloseTo(width / 2, 0)
    expect(await search.count()).toBe(0)
    expect(await add.count()).toBe(0)
  }
  await locked(1240)
  await locked(340)
  await studio.click()
  await panel.getByPlaceholder("Master password").waitFor()
  await panel.keyboard.press("Escape")
  await locked(820)
  const pair = await ext.openExtensionPage("popup.html?window=1")
  const send = (type: string, payload: object) =>
    pair.evaluate(
      (message) =>
        (globalThis as unknown as Chrome).chrome.runtime.sendMessage(message),
      { keyward: 1, type, payload },
    )
  await send("apple.startPairing", { restart: true })
  expect(await send("apple.submitCode", { code: PAIRING_CODE })).toMatchObject({
    ok: true,
  })
  await pair.close()
  const bw = panel.getByRole("tab", { name: "Bitwarden" })
  const apple = panel.getByRole("tab", { name: "Passwords" })
  for (const width of [1180, 760, 400]) {
    await apple.click()
    const empty = panel.getByText("This page is not a web page.")
    await empty.waitFor()
    await fullPanel(width)
    const tabs = await panel.getByRole("tablist").boundingBox()
    if (!tabs) throw new Error("Missing provider tabs")
    expect(tabs.x + tabs.width / 2).toBeCloseTo(width / 2, 0)
    const box = await empty.boundingBox()
    if (!box) throw new Error("Missing empty state")
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0)
    await bw.click()
    await locked(width)
  }
  await studio.click()
  await panel.getByPlaceholder("Master password").fill(first.masterPassword)
  await panel.keyboard.press("Enter")
  await panel.locator("[data-row]").first().waitFor()
  await fullPanel(1080)
  await add.click()
  await panel
    .getByRole("combobox", { name: "Save to" })
    .getByText("Studio")
    .waitFor()
  await panel.keyboard.press("Escape")
  await search.fill("zero-results")
  await panel.getByText("No matches", { exact: true }).waitFor()
  await fullPanel(1080)
  await search.press("Escape")
  await panel.locator("[data-row]").first().click()
  await panel
    .locator("[data-panel-detail]")
    .getByText("alex", { exact: true })
    .waitFor()
  const group = panel.getByRole("button", { name: "Studio", exact: true })
  await group.click()
  await fullPanel(1080)
  await group.click()
  await panel.locator("[data-row]").first().click()
  await panel
    .locator("[data-panel-detail]")
    .getByText("alex", { exact: true })
    .waitFor()
  await apple.click()
  await fullPanel(1080)
  await bw.click()
  await panel.locator("[data-row]").first().waitFor()
  await fullPanel(1080)
  await panel.getByRole("button", { name: "Lock all", exact: true }).click()
  await locked(1080)
})

it("resizes the list independently of the item and remembers only deliberate changes", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  server.reset({
    ciphers: Array.from({ length: 80 }, (_, index) => ({
      Id: `item-${index}`,
      Type: 1,
      Reprompt: 0,
      Edit: true,
      Name: server.encrypt(`Item ${String(index).padStart(2, "0")}`),
      Login: {
        Username: server.encrypt(`user${index}@example.test`),
        Password: server.encrypt("sample"),
        Uris: [],
      },
    })),
  })
  await ext.seedBitwarden({ server })
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  const resize = (width: number) =>
    panel.setViewportSize({ width, height: 620 })
  await resize(1100)
  const divider = panel.getByRole("separator", { name: "Item list width" })
  const detail = panel.locator("[data-panel-detail]")
  const rows = panel.locator("[data-row]")
  const close = detail.getByRole("button", { name: "Close details" })
  const position = () =>
    detail.evaluate((pane) => pane.getBoundingClientRect().left)
  const sized = async (value: number) => {
    await expect.poll(position).toBe(value)
    expect(await divider.getAttribute("aria-valuenow")).toBe(String(value))
    expect(
      await panel.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(panel.viewportSize()?.width)
  }
  const dragTo = async (x: number, cancel = false) => {
    const rect = await divider.boundingBox()
    if (!rect) throw new Error("Missing divider")
    expect(rect.width).toBeGreaterThanOrEqual(10)
    const y = rect.y + rect.height / 2
    await panel.mouse.move(rect.x + rect.width / 2, y)
    await panel.mouse.down()
    await panel.mouse.move(x, y, { steps: 6 })
    if (cancel) await panel.keyboard.press("Escape")
    await panel.mouse.up()
  }
  await rows.first().waitFor()
  expect(await divider.count()).toBe(0)
  await rows
    .first()
    .evaluate((node) => node.closest(".overflow-y-auto")?.scrollTo(0, 900))
  const item = rows.filter({ hasText: "Item 19" })
  await item.click()
  await detail.getByText("user19@example.test", { exact: true }).waitFor()
  const offset = () =>
    item.evaluate((node) => node.closest(".overflow-y-auto")?.scrollTop)
  const start = await offset()
  expect(start).toBeGreaterThan(0)
  const initial = await position()
  await dragTo(528)
  await sized(528)
  if (process.env.KEYWARD_UI_SHOTS_DIR)
    await panel.screenshot({
      path: `${process.env.KEYWARD_UI_SHOTS_DIR}/panel-resized.png`,
      animations: "disabled",
    })
  expect(await offset()).toBe(start)
  await dragTo(460, true)
  await sized(528)
  await divider.press("ArrowLeft")
  await sized(520)
  await divider.press("Shift+ArrowRight")
  await sized(552)
  await divider.press("Home")
  await sized(320)
  await divider.press("End")
  await sized(740)
  await dragTo(50)
  await sized(320)
  await dragTo(1080)
  await sized(740)
  await dragTo(500)
  await sized(500)
  await rows.filter({ hasText: "Item 20" }).click()
  await detail.getByText("user20@example.test", { exact: true }).waitFor()
  await sized(500)
  await resize(760)
  await sized(400)
  await divider.click()
  await resize(470)
  await expect.poll(() => divider.count()).toBe(0)
  await detail.getByRole("button", { name: "Back" }).waitFor()
  await resize(1100)
  await sized(500)
  await close.click()
  await expect.poll(() => divider.count()).toBe(0)
  const previousScroll = await offset()
  await panel.getByRole("button", { name: "Keyward menu" }).click()
  await panel.getByRole("menuitem", { name: "Settings", exact: true }).click()
  await panel
    .frameLocator("iframe")
    .getByRole("button", { name: "Back", exact: true })
    .click()
  await expect.poll(offset).toBe(previousScroll)
  await panel.reload()
  await rows.first().click()
  await sized(500)
  await divider.dblclick()
  await sized(initial)
  await resize(800)
  await sized(360)
  await divider.press("ArrowRight")
  await sized(368)
  await divider.press("Enter")
  await sized(360)
})

it("keeps the provider tabs above search in both surfaces and centers them in a wide header", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  const helper = await MockPasswordsHelper.install(ext)
  onTestFinished(() => helper.close())
  await ext.seedBitwarden({
    server,
    settings: { language: "zh-CN", theme: "dark", appleEnabled: true },
  })
  const panel = await ext.openExtensionPage("sidepanel.html")
  const popup = await openPopupWindow(ext, "popup.html", 380, 600)
  const layout = async (page: Page, width: number, name: string) => {
    page.setDefaultTimeout(5000)
    await page.setViewportSize({ width, height: 600 })
    const tabs = page.getByRole("tablist")
    const search = page.getByRole("searchbox")
    const title = page.getByRole("heading", { name: "密码库", exact: true })
    await tabs.waitFor()
    await search.waitFor()
    await title.waitFor()
    const bounds = await page.evaluate(() =>
      ["h1", '[role="tablist"]', 'input[type="search"]', "footer"].map(
        (selector) => {
          const box = document.querySelector(selector)?.getBoundingClientRect()
          if (!box) throw new Error(selector)
          return { x: box.x, y: box.y, width: box.width, bottom: box.bottom }
        },
      ),
    )
    const [heading, row, input] = bounds
    if (!heading || !row || !input) throw new Error("Missing header")
    expect(row.bottom).toBeLessThanOrEqual(input.y)
    expect(row.x + row.width / 2).toBeCloseTo(width / 2, 0)
    if (width >= 720) expect(row.y).toBeLessThan(heading.bottom)
    else expect(row.y).toBeGreaterThanOrEqual(heading.bottom)
    if (process.env.KEYWARD_UI_SHOTS_DIR)
      await page.screenshot({
        path: `${process.env.KEYWARD_UI_SHOTS_DIR}/${name}.png`,
        animations: "disabled",
      })
    return bounds
  }
  const toolbar = await layout(popup, 380, "toolbar-header")
  await popup.close()
  expect(await layout(panel, 380, "panel-header")).toEqual(toolbar)
  await layout(panel, 320, "panel-header-small")
  await layout(panel, 720, "panel-header-wide")
})

it("edits settings inside the panel, dismisses nested controls first and restores the search", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  await ext.seedBitwarden({
    server,
    name: "Team",
    settings: { language: "en" },
  })
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  await panel.setViewportSize({ width: 320, height: 630 })
  const pages = ext.context.pages().length
  const settings = panel.frameLocator('iframe[title="Settings"]')
  const sections = settings.getByRole("combobox", { name: "Settings sections" })
  const search = panel.getByRole("searchbox")
  const open = async () => {
    await panel.getByRole("button", { name: "Keyward menu" }).click()
    await panel.getByRole("menuitem", { name: "Settings", exact: true }).click()
    await sections.waitFor()
    expect(ext.context.pages()).toHaveLength(pages)
  }
  const checkPage = async (name: string) => {
    await settings
      .getByRole("heading", { name, exact: true, level: 1 })
      .waitFor({ state: "attached" })
    await settings
      .locator("body")
      .evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      )
    const overflow = await settings
      .locator("body")
      .evaluate(
        (body) =>
          body.ownerDocument.documentElement.scrollWidth - body.clientWidth,
      )
    expect(overflow, name).toBe(0)
    if (process.env.KEYWARD_UI_SHOTS_DIR)
      await panel.screenshot({
        path: `${process.env.KEYWARD_UI_SHOTS_DIR}/panel-settings-${name}-${panel.viewportSize()?.width}.png`,
        animations: "disabled",
      })
  }
  const select = async (name: string) => {
    await sections.click()
    await settings.getByRole("option", { name, exact: true }).click()
    await checkPage(name)
  }
  await search.fill("empty-result")
  await panel.getByText("No matches", { exact: true }).waitFor()
  await open()
  await checkPage("Vaults")
  await sections.click()
  await settings.getByRole("listbox").waitFor()
  await panel.keyboard.press("Escape")
  await settings.getByRole("listbox").waitFor({ state: "hidden" })
  await settings.getByRole("button", { name: "Rename", exact: true }).click()
  await settings.getByRole("dialog").waitFor()
  await panel.keyboard.press("Escape")
  await settings.getByRole("dialog").waitFor({ state: "hidden" })
  await settings.getByRole("button", { name: "Add account" }).click()
  await settings
    .getByRole("button", { name: "Back to settings" })
    .press("Escape")
  await select("General")
  const compact = settings.getByRole("button", { name: "Compact", exact: true })
  await compact.click()
  await expect.poll(() => compact.getAttribute("aria-pressed")).toBe("true")
  if (process.env.KEYWARD_DEBUG === "1") await select("Protocol debug")
  await select("Email aliases")
  await select("Site rules")
  await settings
    .getByRole("button", { name: "Import or export site rules" })
    .click()
  await settings.getByRole("menu").waitFor()
  await panel.keyboard.press("Escape")
  await settings.getByRole("menu").waitFor({ state: "hidden" })
  await settings.getByRole("button", { name: "Back", exact: true }).click()
  expect(await search.inputValue()).toBe("empty-result")
  await open()
  await select("General")
  await expect.poll(() => compact.getAttribute("aria-pressed")).toBe("true")
  await panel.setViewportSize({ width: 920, height: 720 })
  await checkPage("General")
  await sections.press("Escape")
  expect(await search.inputValue()).toBe("empty-result")
  expect(ext.context.pages()).toHaveLength(pages)
})

it("opens settings links from the panel and returns to the originating tool", async ({
  onTestFinished,
}) => {
  const ext = await launchExtension()
  onTestFinished(() => ext.close())
  const server = await startMockBitwarden()
  onTestFinished(() => server.close())
  await ext.seedBitwarden({ server })
  const panel = await ext.openExtensionPage("sidepanel.html")
  panel.setDefaultTimeout(5000)
  await panel.setViewportSize({ width: 360, height: 630 })
  const count = ext.context.pages().length
  const settings = panel.frameLocator('iframe[title="Settings"]')
  const back = settings.getByRole("button", { name: "Back", exact: true })
  await panel.getByRole("button", { name: "Generator", exact: true }).click()
  const tab = panel.getByRole("tab", { name: "Username" })
  await tab.click()
  await panel.getByRole("combobox", { name: "Type" }).click()
  await panel.getByRole("option", { name: "Forwarded email alias" }).click()
  const email = panel.getByRole("button", { name: "Set up email aliases" })
  await email.click()
  await settings
    .getByRole("button", { name: "SimpleLogin", exact: true })
    .waitFor()
  await back.click()
  await email.waitFor()
  expect(await tab.getAttribute("aria-selected")).toBe("true")
  await panel.getByRole("button", { name: "Back", exact: true }).click()
  await panel.getByRole("button", { name: "Keyward menu" }).click()
  await panel.getByRole("menuitem", { name: "Recently used" }).click()
  const configure = panel.getByRole("button", { name: "Open General settings" })
  await configure.click()
  const recent = settings.getByRole("switch", {
    name: "Remember the last 10 logins per session",
  })
  await expect
    .poll(() => recent.evaluate((el) => el.ownerDocument.activeElement === el))
    .toBe(true)
  await back.click()
  await configure.waitFor()
  await panel.getByRole("button", { name: "Back", exact: true }).click()
  expect(ext.context.pages()).toHaveLength(count)
})
