import { serialQueue } from "@/lib/serial-queue"
import { settingsItem } from "@/lib/settings"
import {
  type PanelState,
  supportsPanelButton,
  type ToolbarMode,
} from "@/lib/side-panel"
import { sendToFrame } from "./page"

const configure = serialQueue()
let panelActive = false

const panelKey = (windowId: number) => `sidePanel.open.${windowId}`

/** Native open/close events include the real window ID, even across worker restarts. */
export function watchPanelButton() {
  if (!supportsPanelButton()) return
  const shouldNotify = async () =>
    panelActive && (await settingsItem.getValue())?.panelButtonEnabled !== false
  const changed = (windowId: number, expanded: boolean) => {
    void configure(async () => {
      const key = panelKey(windowId)
      if (expanded) await browser.storage.session.set({ [key]: true })
      else await browser.storage.session.remove(key)
      if (!(await shouldNotify())) return
      const [{ side }, tabs] = await Promise.all([
        browser.sidePanel.getLayout(),
        browser.tabs.query({
          windowId,
          url: ["http://*/*", "https://*/*"],
          discarded: false,
        }),
      ])
      for (const { id } of tabs) {
        if (id !== undefined)
          void sendToFrame(id, 0, {
            type: "panel.changed",
            side,
            expanded,
          }).catch(() => {})
      }
    }).catch(() => {})
  }
  browser.sidePanel.onOpened.addListener(({ windowId }) =>
    changed(windowId, true),
  )
  browser.sidePanel.onClosed.addListener(({ windowId }) =>
    changed(windowId, false),
  )
  browser.tabs.onAttached.addListener((tabId, { newWindowId }) => {
    void shouldNotify()
      .then((enabled) => (enabled ? panelButtonState(newWindowId) : undefined))
      .then(
        (state) =>
          state && sendToFrame(tabId, 0, { type: "panel.changed", ...state }),
      )
      .catch(() => {})
  })
}

export function panelButtonState(
  windowId: number,
): Promise<PanelState | undefined> {
  return configure(async () => {
    if (!panelActive || !supportsPanelButton()) return
    const key = panelKey(windowId)
    const [{ side }, state] = await Promise.all([
      browser.sidePanel.getLayout(),
      browser.storage.session.get(key),
    ])
    return { side, expanded: state[key] === true }
  }).catch(() => undefined)
}

/** Disable the outgoing surface before enabling the incoming one. */
async function applyMode(panel: boolean) {
  if (panel) {
    await browser.action.setPopup({ popup: "" })
    await browser.sidePanel.setOptions({ enabled: true })
  } else {
    // Disabling the global entry also removes it from Chrome's menu and closes open panels.
    await browser.sidePanel.setOptions({ enabled: false })
    await browser.action.setPopup({ popup: "popup.html" })
  }
}

/** Chrome persists the action preference, but resets panel options when the browser restarts. */
export function configureToolbar(mode?: ToolbarMode): Promise<void> {
  return configure(async () => {
    const { openPanelOnActionClick = false } =
      await browser.sidePanel.getPanelBehavior()
    const panel =
      mode === undefined ? openPanelOnActionClick : mode === "sidePanel"
    try {
      await applyMode(panel)
      if (openPanelOnActionClick !== panel)
        await browser.sidePanel.setPanelBehavior({
          openPanelOnActionClick: panel,
        })
      panelActive = panel
    } catch (error) {
      await applyMode(openPanelOnActionClick)
      throw error
    }
  })
}
