import { BugIcon } from "lucide-react"
import DebugProtocolPage from "../debug-protocol-page"
import { debugTitle } from "../navigation"

// Load with settings so that rebuilding an unpacked extension cannot invalidate a later import.
export const debugPages = [
  {
    hash: "debug",
    title: debugTitle,
    wide: true,
    Icon: BugIcon,
    Page: DebugProtocolPage,
  },
] as const
