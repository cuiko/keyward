import { downloadFile } from "./download-file"

export function downloadJson(filename: string, data: object): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  })
  downloadFile(filename, blob)
}
