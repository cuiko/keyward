/** Release the temporary URL even when Chrome rejects the download. */
export function downloadFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}
