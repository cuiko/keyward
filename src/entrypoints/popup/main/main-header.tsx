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
  type LucideIcon,
  PanelRightCloseIcon,
  RefreshCwIcon,
  SettingsIcon,
} from "lucide-react"
import { type ReactNode, useCallback, useContext, useState } from "react"
import { callBackground, type VaultView } from "@/background/api"
import { notify, notifyError } from "@/components/keyward/notify"
import { SiteIcon } from "@/components/keyward/site-icon"
import { ViewHeader } from "@/components/keyward/view-header"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useSavedValue } from "@/hooks/use-saved-value"
import { secretCopied } from "@/lib/clipboard-state"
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

type HeaderAction = {
  label: string
  Icon: LucideIcon
  onClick: () => void
  title?: string
}

function menuItem({ label, Icon, onClick, title }: HeaderAction) {
  return (
    <DropdownMenuItem key={label} title={title} onClick={onClick}>
      <Icon />
      {label}
    </DropdownMenuItem>
  )
}

function HeaderButton({ label, Icon, onClick }: HeaderAction) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground hover:text-foreground"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon />
    </Button>
  )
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
  const vault: HeaderAction[] = []
  const extra: HeaderAction[] = []
  if (ready.length) {
    vault.push({
      Icon: HistoryIcon,
      label: t("popup.recent.title"),
      onClick: onRecent,
    })
    if (host)
      vault.push({
        Icon: GlobeIcon,
        label: t("popup.main.siteRules"),
        title: t("options.sites.forHost", { host }),
        onClick: () => openOptions(`sites?host=${encodeURIComponent(host)}`),
      })
  }
  const lock = account?.status === "ready" && ready.length > 1
  if (rememberMethods && siteUrl)
    extra.push({
      Icon: LogInIcon,
      label: t("popup.method.title"),
      onClick: () => setOrigin(new URL(siteUrl).origin),
    })
  if (copied)
    extra.push({
      Icon: ClipboardXIcon,
      label: t("assist.clear"),
      onClick: () =>
        void callBackground("popup.clearClipboard", null).then(
          () => notify(t("assist.cleared"), "success"),
          notifyError,
        ),
    })
  if (popOut)
    extra.push({
      Icon: AppWindowIcon,
      label: t("popup.popOut"),
      onClick: popOut,
    })
  if (ready.some((item) => item.kind === "apple"))
    extra.push({
      Icon: ExternalLinkIcon,
      label: t("popup.main.openPasswordsApp"),
      onClick: () => void openPasswords().catch(notifyError),
    })
  if (closePanel)
    extra.push({
      Icon: PanelRightCloseIcon,
      label: t("popup.main.closePanel"),
      onClick: () => void closePanel?.().catch(notifyError),
    })
  const count = vault.length + extra.length + Number(lock)
  const single = count === 1 ? (vault[0] ?? extra[0]) : undefined
  const label = t("popup.main.menu")
  return (
    <>
      <HeaderButton
        label={t("popup.settings")}
        Icon={SettingsIcon}
        onClick={() => openOptions()}
      />
      {single && <HeaderButton key={single.label} {...single} />}
      {count > 1 && (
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
            {vault.map(menuItem)}
            {lock && (
              <LockVaultButton menu vault={account} onLocked={onLocked} />
            )}
            {vault.length > 0 && extra.length > 0 && (
              <DropdownMenuSeparator className="mx-2" />
            )}
            {extra.map(menuItem)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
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
    <ViewHeader
      icon={<SiteIcon host={actions.host} className="size-5" />}
      title={actions.host ?? t("options.vaults.title")}
      titleHint={actions.host}
      tabs={tabs}
    >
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
    </ViewHeader>
  )
}
