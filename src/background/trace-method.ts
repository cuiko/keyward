import type {
  Activity,
  ActivityStats,
  Diagnostics,
  LogEntry,
  LookupTrace,
} from "@/lib/diagnostics"
import { errorCode } from "./error-code"

export interface MethodTrace<Args, Value> {
  journal: Diagnostics
  activity: Activity
  withTrace(trace: LookupTrace): Args
  summarize(
    value: Value,
    stats: ActivityStats,
  ): Pick<LogEntry, "result" | "matchedLogins">
}

/** Each invocation owns its span and counters. Only explicitly projected fields reach the journal. */
export function traceMethod<This, Args extends unknown[], Value>(
  observe: (this: This, ...args: Args) => MethodTrace<Args, Value>,
) {
  type Method = (this: This, ...args: Args) => Promise<Value>

  return function decorate(
    _target: This,
    _key: string | symbol,
    descriptor: TypedPropertyDescriptor<Method>,
  ) {
    const method = descriptor.value
    if (!method) throw new TypeError("A trace requires an asynchronous method")
    descriptor.value = async function (...args) {
      const call = observe.apply(this, args)
      const span = call.journal.begin(call.activity)
      if (!span) return method.apply(this, args)
      const result: ActivityStats = {}
      try {
        const value = await method.apply(
          this,
          call.withTrace({ id: span.id, result }),
        )
        span.finish({ status: "ok", ...call.summarize(value, result) })
        return value
      } catch (error) {
        span.finish({ status: "error", error: errorCode(error), result })
        throw error
      }
    }
  }
}
