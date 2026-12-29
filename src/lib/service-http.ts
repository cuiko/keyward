/**
 * Network policy for remote APIs. Use the service's explicit cancellation policy when supplied
 * (Bitwarden times each chunk of a large sync), otherwise bound the entire response to 15 seconds.
 */
export function fetchService(
  url: string,
  options: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(15_000),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  })
}
