import { useRef, useState } from "react"
import { Connection } from "./debug/connection"
import { Editor } from "./debug/editor"
import { History } from "./debug/history"
import { useDraft } from "./debug/use-draft"
import { type Protocol, useProtocol } from "./debug/use-protocol"
import { debugTitle } from "./navigation"
import { PageHeader } from "./parts"

function Workspace({ protocol }: { protocol: Protocol }) {
  const editor = useDraft()
  const logTitle = useRef<HTMLHeadingElement>(null)
  const latest = protocol.entries[0]?.id
  const [previewFor, setPreviewFor] = useState<string>()
  const previewing = !latest || previewFor === latest
  function showLog() {
    setPreviewFor(undefined)
    logTitle.current?.focus({ preventScroll: true })
    requestAnimationFrame(() => {
      logTitle.current?.scrollIntoView({ block: "start" })
    })
  }
  return (
    <div className="grid min-w-0 gap-4 @min-[54rem]/page:grid-cols-[minmax(0,1.05fr)_minmax(22rem,0.95fr)]">
      <Editor editor={editor} {...protocol} onShowLog={showLog} />
      <History
        {...protocol}
        titleRef={logTitle}
        preview={editor.preview}
        previewing={previewing}
        onTogglePreview={() => setPreviewFor(previewing ? undefined : latest)}
      />
    </div>
  )
}

export default function DebugProtocolPage() {
  const protocol = useProtocol()
  return (
    <div className="@container/page flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-3 @min-[54rem]/page:flex-row @min-[54rem]/page:items-center @min-[54rem]/page:justify-between">
        <div className="shrink-0">
          <PageHeader title={debugTitle()} />
        </div>
        <Connection {...protocol} />
      </div>
      <Workspace key={protocol.editorKey} protocol={protocol} />
    </div>
  )
}
