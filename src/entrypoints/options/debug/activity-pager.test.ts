import { expect, it } from "vitest"
import { activityWindow } from "./use-activity-view"

it.each([
  {
    total: 101,
    newestFirst: false,
    ranges: [
      [1, 101],
      [0, 1],
    ],
  },
  {
    total: 101,
    newestFirst: true,
    ranges: [
      [0, 100],
      [100, 101],
    ],
  },
  {
    total: 201,
    newestFirst: false,
    ranges: [
      [101, 201],
      [1, 101],
      [0, 1],
    ],
  },
  {
    total: 201,
    newestFirst: true,
    ranges: [
      [0, 100],
      [100, 200],
      [200, 201],
    ],
  },
])(
  "keeps the partial page at the oldest end of $total entries (newestFirst=$newestFirst)",
  ({ total, newestFirst, ranges }) => {
    const pages = ranges.length
    for (const [page, [start, end]] of ranges.entries()) {
      expect(activityWindow(total, page, newestFirst)).toEqual({
        start,
        end,
        page,
        pages,
      })
    }
    // A previous page index can become stale when the filter reduces the total.
    expect(activityWindow(total, pages, newestFirst)).toEqual(
      activityWindow(total, pages - 1, newestFirst),
    )
  },
)
