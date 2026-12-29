import type { LoginSummary } from "./providers/types"

/** Fold case and accents the same way for the query and the text being searched. */
function foldSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
}

/** Split a query once per search. Every word must match, and an empty query matches nothing. */
export function searchMatcher(query: string): (text: string) => boolean {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return () => false
  return (text) => {
    const folded = foldSearchText(text)
    return words.every((word) => folded.includes(word))
  }
}

/** Match only the display metadata already available to the view. */
export function loginMatcher(query: string) {
  const matches = searchMatcher(query)
  return (login: LoginSummary) =>
    matches(
      [
        login.nickname,
        login.title,
        login.username,
        login.host,
        ...(login.hosts ?? []),
      ].join("\n"),
    )
}
