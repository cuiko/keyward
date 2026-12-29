import type { Ref } from "react"
import { notify } from "@/components/keyward/notify"
import { t } from "@/lib/i18n"

/** Both settings importers clear the picker so choosing the same file again fires a change. */
export function JsonFileInput<T>({
  ref,
  parse,
  onSelect,
}: {
  ref: Ref<HTMLInputElement>
  parse: (data: unknown) => T | null
  onSelect: (fileName: string, data: T) => void
}) {
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    const data = await file
      .text()
      .then((text) => parse(JSON.parse(text)))
      .catch(() => null)
    if (!data) return notify(t("options.keys.import.failed"), "error")
    onSelect(file.name, data)
  }

  return (
    <input
      ref={ref}
      hidden
      type="file"
      accept="application/json,.json"
      onChange={(event) => void choose(event.currentTarget)}
    />
  )
}
