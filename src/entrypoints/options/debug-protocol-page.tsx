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
  // In two columns the workspace takes the remaining height, independent of either pane's content.
  return (
    <div className="grid min-w-0 content-start border-t @min-[54rem]/page:min-h-48 @min-[54rem]/page:flex-1 @min-[54rem]/page:grid-cols-[minmax(0,1.05fr)_minmax(22rem,0.95fr)] @min-[54rem]/page:[contain:size]">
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
    <div className="@container/page flex min-w-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 px-3 py-2 @min-[54rem]/page:flex-row @min-[54rem]/page:items-center @min-[54rem]/page:justify-between">
        <PageHeader title={debugTitle()} />
        <Connection {...protocol} />
      </div>
      <Workspace key={protocol.editorKey} protocol={protocol} />
    </div>
  )
}
