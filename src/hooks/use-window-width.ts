import { useSyncExternalStore } from "react"

function watch(change: () => void) {
  window.addEventListener("resize", change)
  return () => window.removeEventListener("resize", change)
}

export function useWindowWidth() {
  return useSyncExternalStore(watch, () => window.innerWidth)
}
