import { ContextMenu } from "@base-ui/react/context-menu"
import {
  AppWindowIcon,
  CheckIcon,
  ClipboardXIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  GlobeIcon,
  HistoryIcon,
  LockIcon,
  LogInIcon,
  PanelRightCloseIcon,
  RefreshCwIcon,
  SettingsIcon,
} from "lucide-react"
import { type ReactNode, useCallback, useContext, useState } from "react"
import { callBackground, type VaultView } from "@/background/api"
import { notify, notifyError } from "@/components/keyward/notify"
import { SiteIcon } from "@/components/keyward/site-icon"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSavedValue } from "@/hooks/use-saved-value"
import { secretCopied } from "@/lib/clipboard-message"
import { t } from "@/lib/i18n"
import { rememberLoginMethods } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { useOpenOptions } from "../header"
import { usePopOut } from "../pop-out"
import { closePanel } from "../surface"
import { OpenPasswordsContext } from "./entry-actions"
import { LockVaultButton } from "./lock-vault"
import { LoginHintDialog } from "./login-hint-dialog"

type MenuActions = {
  account?: VaultView
  onLocked: () => void
  onRecent: () => void
  host?: string
  siteUrl?: string
}

function MainMenu({
  account,
  onLocked,
  host,
  siteUrl,
  ready,
  onRecent,
}: MenuActions & { ready: readonly VaultView[] }) {
  const [origin, setOrigin] = useState("")
  const close = useCallback(() => setOrigin(""), [])
  const rememberMethods = useSavedValue(rememberLoginMethods)
  const copied = useSavedValue(secretCopied)
  const openOptions = useOpenOptions()
  const popOut = usePopOut()
  const openPasswords = useContext(OpenPasswordsContext)
  const apple = ready.some((vault) => vault.kind === "apple")
  const label = t("popup.main.menu")
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={label}
          title={label}
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-foreground"
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-auto min-w-40 max-w-[min(20rem,var(--available-width))] [&_[role=menuitem]]:min-h-8 [&_[role=menuitem]]:gap-2 [&_[role=menuitem]]:px-2 [&_svg]:text-muted-foreground"
        >
          {ready.length > 0 && (
            <>
              <DropdownMenuItem onClick={onRecent}>
                <HistoryIcon />
                {t("popup.recent.title")}
              </DropdownMenuItem>
              {host && (
                <DropdownMenuItem
                  title={t("options.sites.forHost", { host })}
                  onClick={() =>
                    openOptions(`sites?host=${encodeURIComponent(host)}`)
                  }
                >
                  <GlobeIcon />
                  {t("popup.main.siteRules")}
                </DropdownMenuItem>
              )}
              {account?.status === "ready" && ready.length > 1 && (
                <LockVaultButton menu vault={account} onLocked={onLocked} />
              )}
              <DropdownMenuSeparator className="mx-2" />
            </>
          )}
          {rememberMethods && siteUrl && (
            <DropdownMenuItem
              onClick={() => setOrigin(new URL(siteUrl).origin)}
            >
              <LogInIcon />
              {t("popup.method.title")}
            </DropdownMenuItem>
          )}
          {copied && (
            <DropdownMenuItem
              onClick={() =>
                void callBackground("popup.clearClipboard", null).then(
                  () => notify(t("assist.cleared"), "success"),
                  notifyError,
                )
              }
            >
              <ClipboardXIcon />
              {t("assist.clear")}
            </DropdownMenuItem>
          )}
          {popOut && (
            <DropdownMenuItem onClick={popOut}>
              <AppWindowIcon />
              {t("popup.popOut")}
            </DropdownMenuItem>
          )}
          {apple && (
            <DropdownMenuItem
              onClick={() => void openPasswords().catch(notifyError)}
            >
              <ExternalLinkIcon />
              {t("popup.main.openPasswordsApp")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => openOptions()}>
            <SettingsIcon />
            {t("popup.settings")}
          </DropdownMenuItem>
          {closePanel && (
            <DropdownMenuItem
              onClick={() => void closePanel?.().catch(notifyError)}
            >
              <PanelRightCloseIcon />
              {t("popup.main.closePanel")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {rememberMethods && origin && (
        <LoginHintDialog origin={origin} close={close} />
      )}
    </>
  )
}

function LockAction({
  ready,
  onLockAll,
  onLocked,
}: {
  ready: readonly VaultView[]
  onLockAll: () => void
  onLocked: () => void
}) {
  if (!ready.length) return null
  const button = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground hover:text-foreground"
      aria-label={t("popup.main.lockAll")}
      title={t(ready.length > 1 ? "popup.main.lockHint" : "popup.main.lockAll")}
      onClick={onLockAll}
    >
      <LockIcon />
    </Button>
  )
  if (ready.length === 1) return button
  // A vault without matches has no group header on This site.
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={button} />
      <DropdownMenuContent className="w-auto min-w-44 max-w-80">
        {ready.map((vault) => (
          <LockVaultButton
            menu
            key={vault.id}
            vault={vault}
            onLocked={onLocked}
          />
        ))}
      </DropdownMenuContent>
    </ContextMenu.Root>
  )
}

/** Vault controls stay in the header while the item list scrolls. */
export function MainHeader({
  tabs,
  syncShown,
  syncing,
  synced,
  vaults,
  onLocked,
  onSync,
  onLockAll,
  ...actions
}: MenuActions & {
  tabs?: ReactNode
  syncShown: boolean
  syncing: boolean
  synced: boolean
  vaults: readonly VaultView[]
  onSync: () => void
  onLockAll: () => void
}) {
  const ready = vaults.filter((vault) => vault.status === "ready")
  return (
    <div
      className={cn(
        "grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center",
        tabs && "min-[720px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
      )}
    >
      <div className="flex h-14 min-w-0 items-center gap-2 px-4">
        <SiteIcon host={actions.host} className="size-5" />
        <h1
          className="truncate text-[15px] font-semibold tracking-tight"
          title={actions.host}
        >
          {actions.host ?? t("options.vaults.title")}
        </h1>
      </div>
      {tabs && (
        <div className="col-span-full row-start-2 min-w-0 px-4 pb-2 min-[720px]:w-[clamp(348px,38vw,420px)] min-[720px]:p-0 min-[720px]:col-span-1 min-[720px]:col-start-2 min-[720px]:row-start-1">
          {tabs}
        </div>
      )}
      <div className="flex items-center justify-end gap-0.5 pr-5">
        {/* Focusable while it syncs, as a BusyButton is, but with its own icon turning. */}
        {syncShown && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
            aria-label={t("popup.main.sync")}
            title={t("popup.main.sync")}
            disabled={syncing}
            focusableWhenDisabled={syncing}
            aria-busy={syncing || undefined}
            onClick={onSync}
          >
            {synced ? (
              <CheckIcon className="text-success" />
            ) : (
              <RefreshCwIcon className={cn(syncing && "animate-spin")} />
            )}
          </Button>
        )}
        <LockAction ready={ready} onLockAll={onLockAll} onLocked={onLocked} />
        <MainMenu ready={ready} onLocked={onLocked} {...actions} />
      </div>
    </div>
  )
}
