import { storage } from "wxt/utils/storage"
import { utf8 } from "@/lib/bytes"
import {
  type ActivityHistory,
  type LogEntry,
  MAX_ENTRIES,
} from "@/lib/diagnostics"

const INDEX = "session:debug.extension-activity"
const BLOCK_SIZE = 256
// At capacity the oldest and newest blocks can both be partial. Recycle their slots
// so that a cold worker can clear the entire journal without reading unrelated keys.
const SLOT_COUNT = Math.ceil(MAX_ENTRIES / BLOCK_SIZE) + 1
const MAX_ENCODED_BYTES = 4 * 1024 * 1024

type Index = Omit<ActivityHistory, "entries"> & {
  slots: number[]
  count: number
}
type Block = { entries: LogEntry[]; bytes: number }

function slotOf(entry: LogEntry) {
  return Math.floor((entry.id - 1) / BLOCK_SIZE) % SLOT_COUNT
}

function blockKey(slot: number) {
  return `${INDEX}.${slot}` as const
}

function allSlots() {
  return Array.from({ length: SLOT_COUNT }, (_, slot) => slot)
}

async function encode(entries: LogEntry[]) {
  const stream = new Blob([utf8(JSON.stringify(entries))]).stream()
  const compressed = stream.pipeThrough(new CompressionStream("gzip"))
  return new Uint8Array(await new Response(compressed).arrayBuffer()).toBase64()
}

async function decode(value: unknown, slot: number): Promise<Block> {
  if (typeof value !== "string") throw new Error("Missing activity log block")
  const stream = new Blob([Uint8Array.fromBase64(value)]).stream()
  const json = stream.pipeThrough(new DecompressionStream("gzip"))
  const entries: LogEntry[] = await new Response(json).json()
  if (
    !Array.isArray(entries) ||
    !entries.every((entry) => slotOf(entry) === slot)
  )
    throw new Error("Invalid activity log block")
  return { entries, bytes: value.length }
}

/** One worker serializes saves. The journal replaces an entry when its status changes. */
export class ActivityStore {
  private saved?: { index: Index; blocks: Map<number, Block> }

  private async clear() {
    this.saved = undefined
    await storage.removeItems([INDEX, ...allSlots().map(blockKey)])
  }

  async load(onInactive?: () => void): Promise<ActivityHistory | null> {
    const index = await storage.getItem<Index>(INDEX)
    if (!index) {
      this.saved = undefined
      return null
    }
    try {
      const { slots, count, recording, dropped } = index
      if (
        typeof recording !== "boolean" ||
        !Number.isSafeInteger(dropped) ||
        dropped < 0 ||
        !Array.isArray(slots) ||
        slots.length > SLOT_COUNT ||
        !slots.every(
          (slot) => Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT,
        ) ||
        new Set(slots).size !== slots.length
      )
        throw new Error("Invalid activity log index")
      // A stopped recording cannot observe the request that woke the worker.
      if (!recording) onInactive?.()
      const stored = await storage.getItems(slots.map(blockKey))
      const blocks = await Promise.all(
        slots.map(
          async (slot, position) =>
            [slot, await decode(stored[position]?.value, slot)] as const,
        ),
      )
      const entries = blocks.flatMap(([, block]) => block.entries)
      if (entries.length !== count || count > MAX_ENTRIES)
        throw new Error("Incomplete activity log")
      // The journal normally contains consecutive IDs. Gaps can put disjoint ranges in one slot.
      entries.sort((a, b) => b.id - a.id)
      this.saved = { index, blocks: new Map(blocks) }
      return { recording, dropped, entries }
    } catch (error) {
      await this.clear().catch(() => {})
      throw error
    }
  }

  async save({ recording, dropped, entries }: ActivityHistory): Promise<void> {
    try {
      if (!recording && !entries.length) return await this.clear()
      const groups = Map.groupBy(entries, slotOf)
      const slots = [...groups.keys()]
      const index: Index = { recording, dropped, slots, count: entries.length }
      const next = new Map<number, Block>()
      const writes: { key: ReturnType<typeof blockKey>; value: string }[] = []
      await Promise.all(
        Array.from(groups, async ([slot, rows]) => {
          const before = this.saved?.blocks.get(slot)
          if (
            before &&
            before.entries.length === rows.length &&
            rows.every((row, i) => row === before.entries[i])
          ) {
            next.set(slot, before)
            return
          }
          const value = await encode(rows)
          writes.push({ key: blockKey(slot), value })
          next.set(slot, { entries: rows, bytes: value.length })
        }),
      )
      const previous = this.saved?.index
      if (
        !writes.length &&
        previous?.count === index.count &&
        previous.dropped === dropped &&
        previous.recording === recording
      )
        return
      let size = JSON.stringify(index).length
      for (const block of next.values()) size += block.bytes
      if (size > MAX_ENCODED_BYTES)
        throw new Error("Activity log exceeds its session storage budget")

      // WXT commits all keys in one session.set. Only discard obsolete slots after
      // the new index no longer refers to them.
      await storage.setItems([{ key: INDEX, value: index }, ...writes])
      const obsolete = (previous?.slots ?? allSlots()).filter(
        (slot) => !next.has(slot),
      )
      if (obsolete.length) await storage.removeItems(obsolete.map(blockKey))
      this.saved = { index, blocks: next }
    } catch (error) {
      // A failed stop or clear must not leave an older, recording snapshot to restore.
      await this.clear().catch(() => {})
      throw error
    }
  }
}
