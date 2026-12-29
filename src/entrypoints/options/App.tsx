import {
  BugIcon,
  ChevronLeftIcon,
  GlobeIcon,
  MailIcon,
  SlidersHorizontalIcon,
  VaultIcon,
} from "lucide-react"
import { lazy, Suspense, useEffect, useRef, useState } from "react"
import keywardIcon from "@/assets/icon.svg"
import { Announcer } from "@/components/keyward/announcer"
import { useAppearance } from "@/components/keyward/appearance"
import { ChoiceSelect } from "@/components/keyward/choice-select"
import { hasOpenPopupLayer } from "@/components/keyward/open-layer"
import { usePasswordsAvailability } from "@/components/keyward/passwords-setup"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Toaster } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { CLOSE_PANEL_SETTINGS } from "@/lib/side-panel"
import { cn } from "@/lib/utils"
import { EmailPage } from "./email-page"
import { GeneralPage } from "./general-page"
import { currentHash, debugTitle, inPanel, navigate } from "./navigation"
import { OnboardPage } from "./onboard-page"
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
  ...(__KEYWARD_DEBUG__
    ? ([
        {
          hash: "debug",
          title: debugTitle,
          wide: true,
          Icon: BugIcon,
          Page: lazy(() => import("./debug-protocol-page")),
        },
      ] as const)
    : []),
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

function PanelNavigation({ page }: { page: (typeof PAGES)[number] }) {
  return (
    <nav
      aria-label={t("options.nav.label")}
      className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background pr-4 pl-1"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("popup.back")}
        onClick={leaveSettings}
      >
        <ChevronLeftIcon />
      </Button>
      <span className="mr-auto text-[15px] font-semibold">
        {t("popup.settings")}
      </span>
      <ChoiceSelect
        label={t("options.nav.label")}
        value={page.hash}
        names={PAGES.map(({ hash, title }) => [hash, title()] as const)}
        onChange={navigate}
      />
      {page.hash === "sites" && <SiteFiles />}
    </nav>
  )
}

function Settings({ hash }: { hash: string }) {
  const lookupMemory = useRef({ host: "", expanded: false })
  // Old shortcut bookmarks open General with the keyboard section expanded.
  const activeHash = hash === "keys" ? "general" : hash
  const page =
    PAGES.find((candidate) => candidate.hash === activeHash) ?? PAGES[0]
  // Keep the last setup result across settings tabs while checking again on return.
  const passwords = usePasswordsAvailability(page.hash === "vaults")
  let content: React.ReactNode
  if (page.hash === "vaults") content = <page.Page passwords={passwords} />
  else if (page.hash === "sites")
    content = <page.Page lookupMemory={lookupMemory} />
  else content = <page.Page key={hash} />
  const { version } = browser.runtime.getManifest()
  return (
    <div
      className={cn(
        "flex min-h-screen flex-col bg-canvas",
        !inPanel && "md:flex-row",
      )}
    >
      {inPanel ? (
        <PanelNavigation page={page} />
      ) : (
        <nav
          aria-label={t("options.nav.label")}
          className="flex flex-col gap-4 border-b border-sidebar-border bg-sidebar p-4 md:pt-6 md:sticky md:top-0 md:h-svh md:w-64 md:shrink-0 md:self-start md:overflow-y-auto md:border-r md:border-b-0"
        >
          <div className="flex items-center gap-3 px-3 pt-1.5 pb-2">
            <img
              src={keywardIcon}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="size-9 shrink-0"
            />
            <div className="flex flex-col gap-1 leading-none">
              <span className="flex items-baseline gap-2">
                <span className="wordmark">Keyward</span>
                <span className="text-[13px] text-muted-foreground">
                  {t("options.nav.heading")}
                </span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("options.nav.version", { version })}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1 md:flex-col">
            {PAGES.map((navPage) => {
              const active = navPage === page
              return (
                <a
                  key={navPage.hash}
                  href={`#${navPage.hash}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm leading-5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                    active &&
                      "bg-sidebar-accent text-sidebar-accent-foreground md:font-semibold hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  <navPage.Icon
                    className="size-4.5 shrink-0"
                    aria-hidden="true"
                  />
                  {navPage.title()}
                </a>
              )
            })}
          </div>
        </nav>
      )}
      <main
        className={cn(
          "min-w-0 flex-1 pb-16",
          inPanel ? "px-3 pt-4 sm:px-6" : "px-[clamp(16px,4vw,48px)] pt-8",
        )}
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-6",
            inPanel && "gap-4",
            "wide" in page ? "max-w-[1440px]" : "max-w-[720px]",
          )}
        >
          <Suspense fallback={<Skeleton className="h-16 w-full rounded-xl" />}>
            {content}
          </Suspense>
        </div>
      </main>
    </div>
  )
}
