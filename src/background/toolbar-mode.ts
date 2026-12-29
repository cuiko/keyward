import { serialQueue } from "@/lib/serial-queue"
import type { ToolbarMode } from "@/lib/side-panel"

const configure = serialQueue()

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
    } catch (error) {
      await applyMode(openPanelOnActionClick)
      throw error
    }
  })
}
