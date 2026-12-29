import { afterEach, expect, it, vi } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import { configureToolbar } from "./toolbar-mode"

afterEach(() => {
  vi.restoreAllMocks()
  fakeBrowser.reset()
})

it.each([false, true])(
  "restores the previous toolbar action when the browser rejects a switch (panel %s)",
  async (wasPanel) => {
    vi.spyOn(fakeBrowser.sidePanel, "getPanelBehavior").mockImplementation(
      async () => ({ openPanelOnActionClick: wasPanel }),
    )
    const popup = vi.spyOn(fakeBrowser.action, "setPopup").mockResolvedValue()
    const panel = vi
      .spyOn(fakeBrowser.sidePanel, "setOptions")
      .mockResolvedValue()
    vi.spyOn(fakeBrowser.sidePanel, "setPanelBehavior").mockRejectedValueOnce(
      new Error("Unavailable"),
    )
    await expect(
      configureToolbar(wasPanel ? "popup" : "sidePanel"),
    ).rejects.toThrow("Unavailable")
    expect(popup).toHaveBeenLastCalledWith({
      popup: wasPanel ? "" : "popup.html",
    })
    expect(panel).toHaveBeenLastCalledWith({ enabled: wasPanel })
  },
)
