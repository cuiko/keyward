import { expect, it, vi } from "vitest"
import { serialQueue } from "./serial-queue"

it("returns each result to its caller without passing it to the next task", async () => {
  const queue = serialQueue()
  const pending = Promise.withResolvers<string>()
  const first = queue(() => pending.promise)
  const next = vi.fn(async () => 2)
  const second = queue(next)
  await Promise.resolve()
  expect(next).not.toHaveBeenCalled()
  pending.resolve("first result")
  await expect(first).resolves.toBe("first result")
  await expect(second).resolves.toBe(2)
  expect(next.mock.calls.flat()).not.toContain("first result")
})

it("reports a failed task and still runs the next one", async () => {
  const queue = serialQueue()
  const failed = queue(async () => {
    throw new Error("failed")
  })
  const next = queue(async () => "done")
  await expect(failed).rejects.toThrow("failed")
  await expect(next).resolves.toBe("done")
})
