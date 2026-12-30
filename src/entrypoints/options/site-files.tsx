import { DownloadIcon, EllipsisIcon, UploadIcon } from "lucide-react"
import { useRef, useState } from "react"
import { ConfirmDialog } from "@/components/keyward/confirm-dialog"
import { notify, notifyError } from "@/components/keyward/notify"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { t } from "@/lib/i18n"
import { fieldRules } from "@/lib/saved-fields"
import {
  getSettings,
  importedSitePreferences,
  type SitePreferences,
  sitePreferencesFile,
  updateSettings,
} from "@/lib/settings"
import { downloadJson } from "./download-json"
import { JsonFileInput } from "./json-file-input"

export function SiteFiles() {
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{
    file: string
    data: SitePreferences
  } | null>(null)
  async function download(includeFields = false) {
    const file = sitePreferencesFile(
      await getSettings(),
      includeFields ? await fieldRules.getValue() : undefined,
    )
    downloadJson("keyward-site-rules.json", file)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-foreground"
              aria-label={t("options.sites.files")}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => void download().catch(notifyError)}>
            <DownloadIcon />
            {t("options.sites.export")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void download(true).catch(notifyError)}
          >
            <DownloadIcon />
            {t("options.sites.exportFields")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => input.current?.click()}>
            <UploadIcon />
            {t("options.sites.import")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <JsonFileInput
        ref={input}
        parse={importedSitePreferences}
        onSelect={(file, data) => {
          setPending({ file, data })
          setOpen(true)
        }}
      />
      {pending && (
        <ConfirmDialog
          open={open}
          title={t("options.keys.import.confirmTitle", { file: pending.file })}
          description={
            t("options.sites.replace", {
              sites: pending.data.sites.length,
              rules: pending.data.rules.length,
            }) +
            (pending.data.fieldRoles
              ? " " +
                t("options.sites.replaceFields", {
                  count: pending.data.fieldRoles.length,
                })
              : "")
          }
          confirmLabel={t("options.keys.import.confirm")}
          onClose={() => setOpen(false)}
          onConfirm={() =>
            void updateSettings(
              { sites: pending.data.sites, rules: pending.data.rules },
              undefined,
              pending.data.fieldRoles,
            )
              .then(() => notify(t("options.keys.import.done"), "success"))
              .catch(notifyError)
          }
        />
      )}
    </>
  )
}
