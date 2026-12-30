import { type ContentConfig, callBackground } from "@/background/api"
import type { Language } from "@/lib/i18n/language"
import type { PanelState } from "@/lib/side-panel"
import { markOwnHost } from "./deep-dom"
import { notifyBackground } from "./extension-messages"

type ButtonConfig = NonNullable<ContentConfig["panelButton"]>

const labels = {
  en: {
    open: "Open Keyward side panel",
    close: "Close Keyward side panel",
    failed: "Couldn’t switch the side panel. Try the toolbar icon.",
  },
  "zh-CN": {
    open: "打开 Keyward 侧边栏",
    close: "收起 Keyward 侧边栏",
    failed: "无法切换侧边栏，请使用工具栏图标",
  },
}

const styles = `
:host {
  all: initial !important;
  position: fixed !important;
  inset: clamp(4px, var(--keyward-y) - 24px, 100% - 52px) 0 auto auto !important;
  z-index: 2147483645 !important;
  width: 20px !important;
  height: 48px !important;
  color-scheme: light dark !important;
  user-select: none !important;
}
:host([data-side="left"]) { left: 0 !important; right: auto !important }
button {
  all: unset;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  border: 1px solid light-dark(#d9dce1, #47484d);
  border-right: 0;
  border-radius: 10px 0 0 10px;
  background: light-dark(#fff, #26272b);
  color: light-dark(#62656e, #c2c4ca);
  box-shadow: -1px 1px 4px #0000000d;
  cursor: pointer;
  touch-action: none;
  transition: color 120ms, background 120ms;
}
:host([data-side="left"]) button { transform: scaleX(-1) }
button::before {
  content: "";
  width: 6px;
  height: 6px;
  border: solid currentColor;
  border-width: 0 0 2px 2px;
  border-radius: 1px;
  transform: translateX(2px) rotate(45deg);
}
button[aria-expanded="true"]::before { transform: translateX(-1px) rotate(225deg) }
button:hover, button:focus-visible, button.dragging {
  background: light-dark(#fff4ee, #442f27);
  color: light-dark(#b33d10, #ffac87);
}
button:focus-visible { outline: 2px solid currentColor; outline-offset: -3px }
button.dragging { cursor: ns-resize }
@media print { :host { display: none !important } }
`

export class PanelButton {
  readonly host = document.createElement("keyward-panel-button")
  private readonly button = document.createElement("button")
  private offset: number
  private language: Language
  private start?: PointerEvent
  private dragged = false

  constructor(config: ButtonConfig, language: Language) {
    this.offset = config.offset
    this.language = language
    markOwnHost(this.host)
    const root = this.host.attachShadow({ mode: "closed" })
    const style = document.createElement("style")
    style.textContent = styles
    this.button.type = "button"
    root.append(style, this.button)
    this.button.addEventListener("click", (event) => {
      event.stopPropagation()
      if (!event.isTrusted || (event.detail && this.dragged)) return
      const expanded = this.button.ariaExpanded !== "true"
      // The native close event arrives after the browser finishes animating.
      this.setExpanded(expanded)
      void callBackground("content.setSidePanel", { expanded }).catch(() => {
        this.setExpanded(!expanded)
        this.button.title = labels[this.language].failed
      })
    })
    this.listenForDrag()
    this.update(config, language)
  }

  update(config: ButtonConfig, language: Language) {
    this.offset = config.offset
    this.language = language
    this.setState(config)
    if (!this.start) this.place(this.offset)
    if (!this.host.isConnected) document.documentElement.append(this.host)
  }

  setState({ side, expanded }: PanelState) {
    this.host.dataset.side = side
    this.setExpanded(expanded)
  }

  private setExpanded(expanded: boolean) {
    const label = expanded
      ? labels[this.language].close
      : labels[this.language].open
    this.button.ariaExpanded = String(expanded)
    this.button.ariaLabel = label
    this.button.title = label
  }

  private place(offset: number) {
    this.host.style.setProperty("--keyward-y", `${offset * 100}%`)
  }

  private listenForDrag() {
    const button = this.button
    button.addEventListener("pointerdown", (event) => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0) return
      this.start = event
      this.dragged = false
      button.setPointerCapture(event.pointerId)
    })
    button.addEventListener("pointermove", (event) => {
      const start = this.start
      if (!event.isTrusted || !start || start.pointerId !== event.pointerId)
        return
      const dy = event.clientY - start.clientY
      if (!this.dragged && Math.abs(dy) < 5) return
      this.dragged = true
      button.classList.add("dragging")
      this.place(this.offset + dy / innerHeight)
    })
    button.addEventListener("pointerup", (event) => {
      const start = this.start
      if (
        !event.isTrusted ||
        !start ||
        start.pointerId !== event.pointerId ||
        !this.dragged
      )
        return
      this.offset = Math.min(
        1,
        Math.max(
          0,
          this.offset + (event.clientY - start.clientY) / innerHeight,
        ),
      )
      notifyBackground("content.movePanelButton", { offset: this.offset })
    })
    button.addEventListener("lostpointercapture", () => {
      this.start = undefined
      button.classList.remove("dragging")
      this.place(this.offset)
    })
    button.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.start)
        button.releasePointerCapture(this.start.pointerId)
    })
  }
}
