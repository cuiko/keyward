import type { VaultView } from "@/background/api"
import { searchMatcher } from "@/lib/search-text"

/** Match the menu's own filter against the title, username and all saved hosts. */
export function vaultsMatchingFilter(
  vaults: readonly VaultView[],
  filter: string,
): VaultView[] {
  const matches = searchMatcher(filter)
  return vaults.flatMap((vault) => {
    if (vault.status !== "ready") return [vault]
    const logins = vault.logins.filter((login) =>
      matches(
        [login.title, login.username, login.host, ...(login.hosts ?? [])].join(
          "\n",
        ),
      ),
    )
    return logins.length ? [{ ...vault, logins }] : []
  })
}

/** The ready vaults' logins whose username matches `query`, leaving out vaults with none. */
export function vaultsWithUsernames(
  vaults: readonly VaultView[],
  query: string,
): VaultView[] {
  const matches = searchMatcher(query)
  return vaults.flatMap((vault) => {
    if (vault.status !== "ready" || vault.error) return []
    const logins = vault.logins.filter((login) => matches(login.username))
    return logins.length ? [{ ...vault, logins }] : []
  })
}

export function vaultOfLogin(
  vaults: readonly VaultView[],
  loginId: string,
): VaultView | undefined {
  return vaults.find((vault) =>
    vault.logins.some((login) => login.id === loginId),
  )
}
