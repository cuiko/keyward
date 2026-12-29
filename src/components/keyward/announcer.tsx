import { useEffect, useRef, useSyncExternalStore } from "react"

/** How long an announcement stays in the region, so that reading the page later does not find it. */
const ANNOUNCEMENT_MS = 3000

interface Announcement {
  /** Tells apart two announcements of the same text, so the second is read as well. */
  id: number
  text: string
}

class AnnouncementStore {
  private current: Announcement | null = null
  private lastText: string | null = null
  private clearTimer?: ReturnType<typeof setTimeout>
  private readonly listeners = new Set<() => void>()

  private publish(next: Announcement | null) {
    this.current = next
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.current

  /** Ask the screen reader to read a short message, even if it repeats the last one. */
  announce = (text: string): void => {
    this.lastText = text
    this.publish({ id: (this.current?.id ?? 0) + 1, text })
    clearTimeout(this.clearTimer)
    this.clearTimer = setTimeout(() => this.publish(null), ANNOUNCEMENT_MS)
  }

  /** The last message remains available after the live region clears. */
  lastAnnouncement = () => this.lastText
}

const announcements = new AnnouncementStore()
export const { announce, lastAnnouncement } = announcements

/** The hidden region that `announce` writes to; a page that announces renders it once. */
export function Announcer() {
  const announcement = useSyncExternalStore(
    announcements.subscribe,
    announcements.getSnapshot,
  )
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {announcement && <span key={announcement.id}>{announcement.text}</span>}
    </div>
  )
}

/**
 * How long an overlay's frame shows before its first announcement, so that screen readers have
 * taken in the empty region before text arrives in it.
 */
const FIRST_ANNOUNCEMENT_DELAY_MS = 100

function subscribeToResize(listener: () => void): () => void {
  addEventListener("resize", listener)
  return () => removeEventListener("resize", listener)
}

/**
 * Announces `text` the first time it is not empty once the frame shows, as an overlay does when
 * its content first appears. The region comes from `Announcer`, rendered from the page's start. The
 * content script holds an overlay's frame at a height of 0 until the frame reports its own, and a
 * live region that already holds text when it appears is usually not read.
 */
export function AnnounceOnce({ text }: { text: string }) {
  const announced = useRef(false)
  const shows = useSyncExternalStore(subscribeToResize, () => innerHeight > 0)
  useEffect(() => {
    if (announced.current || !text || !shows) return
    const timer = setTimeout(() => {
      announced.current = true
      announce(text)
    }, FIRST_ANNOUNCEMENT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, shows])
  return null
}
