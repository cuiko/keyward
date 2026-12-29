import { ActivityIcon, BugIcon } from "lucide-react"
import DebugProtocolPage from "../debug-protocol-page"
import { activityTitle, debugTitle } from "../navigation"
import ActivityPage from "./activity-page"

// Load with settings so that rebuilding an unpacked extension cannot invalidate a later import.
export const debugPages = [
  {
    hash: "diagnostics",
    title: activityTitle,
    wide: true,
    Icon: ActivityIcon,
    Page: ActivityPage,
  },
  {
    hash: "debug",
    title: debugTitle,
    wide: true,
    Icon: BugIcon,
    Page: DebugProtocolPage,
  },
] as const
