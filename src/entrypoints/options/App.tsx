import {
  GlobeIcon,
  MailIcon,
  Maximize2Icon,
  ScrollTextIcon,
  SlidersHorizontalIcon,
  VaultIcon,
} from "lucide-react"
import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Announcer } from "@/components/keyward/announcer"
import { useAppearance } from "@/components/keyward/appearance"
import { BusyButton } from "@/components/keyward/busy-button"
import { hasOpenPopupLayer } from "@/components/keyward/open-layer"
import { usePasswordsAvailability } from "@/components/keyward/passwords-setup"
import { ViewHeader } from "@/components/keyward/view-header"
import { Toaster } from "@/components/ui/toast"
import { useAction } from "@/hooks/use-action"
import { t } from "@/lib/i18n"
import { CLOSE_PANEL_SETTINGS } from "@/lib/side-panel"
import { cn } from "@/lib/utils"
import { debugPages } from "./debug/pages"
import { EmailPage } from "./email-page"
import { GeneralPage } from "./general-page"
import { LoggingContext, useLogSettings } from "./log-options"
import { activityTitle, currentHash, inPanel, navigate } from "./navigation"
import { OnboardPage } from "./onboard-page"
import { SettingsNavigation } from "./settings-navigation"
import { SiteFiles } from "./site-files"
import { SitesPage } from "./sites-page"
import { VaultsPage } from "./vaults-page"

const PAGES = [
  {
    hash: "vaults",
    title: () => t("options.vaults.title"),
    Icon: VaultIcon,
    Page: VaultsPage,
  },
  {
    hash: "general",
    title: () => t("options.general.title"),
    Icon: SlidersHorizontalIcon,
    Page: GeneralPage,
  },
  {
    hash: "email",
    title: () => t("options.email.title"),
    Icon: MailIcon,
    Page: EmailPage,
  },
  {
    hash: "sites",
    title: () => t("options.sites.title"),
    Icon: GlobeIcon,
    Page: SitesPage,
  },
  {
    hash: "diagnostics",
    title: activityTitle,
    Icon: ScrollTextIcon,
    Page: lazy(() => import("./activity/activity-page")),
    wide: true,
  },
  ...debugPages,
] as const

export function App() {
  const { language } = useAppearance()
  const [hash, setHash] = useState(currentHash)

  useEffect(() => {
    const update = () => {
      setHash(currentHash())
      window.scrollTo(0, 0)
    }
    addEventListener("hashchange", update)
    return () => removeEventListener("hashchange", update)
  }, [])

  useEffect(() => {
    if (!inPanel) return
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        hasOpenPopupLayer()
      )
        return
      event.preventDefault()
      if (hash === "onboard") navigate("vaults")
      else leaveSettings()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [hash])

  if (!language) return null
  return (
    // Toasts sit above a dialog's backdrop.
    <Toaster closeLabel={t("common.close")} viewportClassName="z-[60]">
      {hash === "onboard" ? <OnboardPage /> : <Settings hash={hash} />}
      <Announcer />
    </Toaster>
  )
}

function leaveSettings() {
  window.parent.postMessage(CLOSE_PANEL_SETTINGS, location.origin)
}

function OpenSettingsTab() {
  const { busy, run } = useAction()
  const label = t("options.nav.openTab")
  async function open() {
    const { id: windowId } = await browser.windows.getCurrent()
    await browser.tabs.create({
      windowId,
      url: browser.runtime.getURL(`/options.html${location.hash}`),
    })
    if (windowId !== undefined) await browser.sidePanel?.close?.({ windowId })
  }
  return (
    <BusyButton
      size="icon-sm"
      variant="ghost"
      className="text-muted-foreground hover:text-foreground"
      aria-label={label}
      title={label}
      icon={<Maximize2Icon />}
      busy={busy}
      onClick={() => void run(open)}
    />
  )
}

function Settings({ hash }: { hash: string }) {
  const lookupMemory = useRef({ host: "", expanded: false })
  const logging = useLogSettings()
  const pages = PAGES.filter(
    (item) => item.hash !== "diagnostics" || logging?.enabled,
  )
  const hiddenLog = hash === "diagnostics" && !logging?.enabled
  useEffect(() => {
    if (hiddenLog && logging) location.replace("#general")
  }, [hiddenLog, logging])
  // Old shortcut bookmarks open General with the keyboard section expanded.
  const activeHash = hash === "keys" || hiddenLog ? "general" : hash
  const page =
    pages.find((candidate) => candidate.hash === activeHash) ?? PAGES[0]
  const wide = "wide" in page
  // Keep the last setup result across settings tabs while checking again on return.
  const passwords = usePasswordsAvailability(page.hash === "vaults")
  if (hash === "diagnostics" && !logging) return null
  let content: React.ReactNode
  if (page.hash === "vaults") content = <page.Page passwords={passwords} />
  else if (page.hash === "sites")
    content = <page.Page lookupMemory={lookupMemory} />
  else content = <page.Page key={hash} />
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {inPanel && (
        <ViewHeader
          title={page.title()}
          onBack={leaveSettings}
          className="sticky top-0 z-20 min-[520px]:inset-shadow-[0_-1px_var(--border)]"
        >
          {page.hash === "sites" && <SiteFiles />}
          <OpenSettingsTab />
        </ViewHeader>
      )}
      <div className="@container flex flex-1 flex-col min-[520px]:flex-row">
        <SettingsNavigation pages={pages} current={page.hash} />
        <main
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            !inPanel && "py-4 md:py-6",
            !wide &&
              (inPanel ? "px-4 pb-10 sm:px-5" : "pb-10 md:pt-8 md:pb-16"),
          )}
        >
          <div
            className={cn(
              "@container/settings flex min-w-0 flex-1 flex-col",
              wide
                ? "[--page-width:1440px]"
                : "[--page-width:800px] [&>header]:mb-6",
              !(wide && inPanel) && "max-w-(--page-width)",
              // 100% excludes navigation. 50cqw is the center of the entire settings tab.
              inPanel
                ? "mx-auto w-full"
                : "mx-3 md:[--gutter:clamp(16px,4vw,48px)] md:mr-(--gutter) md:ml-[max(var(--gutter),100%-50cqw-var(--page-width)/2)]",
            )}
          >
            <LoggingContext value={logging}>
              <Suspense
                fallback={
                  <span role="status" className="sr-only">
                    {t("common.loading")}
                  </span>
                }
              >
                {content}
              </Suspense>
            </LoggingContext>
          </div>
        </main>
      </div>
    </div>
  )
}
