import { fortigateGet, type FortiGateConfig } from './client'

export type AppCatalog = Map<number, { name: string; category: string }>

const REFRESH_MS = 24 * 60 * 60 * 1000
const RETRY_MS = 5 * 60 * 1000

// The FortiGuard application database (~3,400 entries) changes only with signature
// updates, so it is fetched once a day rather than on every poll.
let cache: { catalog: AppCatalog; fetchedAt: number } | null = null
let lastAttempt = 0
let pending: Promise<void> | null = null

async function refresh(config: FortiGateConfig): Promise<void> {
  lastAttempt = Date.now()
  const [appsRes, categoriesRes] = await Promise.all([
    fortigateGet('/api/v2/cmdb/application/name?format=id|name|category', config),
    fortigateGet('/api/v2/monitor/utm/application-categories', config),
  ])
  if (!Array.isArray(appsRes?.results)) return

  const categories = new Map<number, string>(
    (Array.isArray(categoriesRes?.results) ? categoriesRes.results : []).map(
      (category: any) => [category.id, String(category.name).replace(/\./g, ' ')]
    )
  )
  const catalog: AppCatalog = new Map()
  for (const app of appsRes.results) {
    if (typeof app.id !== 'number' || !app.name) continue
    catalog.set(app.id, {
      name: String(app.name),
      category: categories.get(app.category) || 'Unknown',
    })
  }
  cache = { catalog, fetchedAt: Date.now() }
}

/** Returns the cached catalog (possibly stale or empty) without waiting on a slow refresh. */
export async function getAppCatalog(config: FortiGateConfig): Promise<AppCatalog> {
  const stale = !cache || Date.now() - cache.fetchedAt > REFRESH_MS
  if (stale && !pending && Date.now() - lastAttempt > RETRY_MS) {
    pending = refresh(config).finally(() => { pending = null })
  }
  // First load: wait so the first snapshot already has names
  if (!cache && pending) await pending
  return cache?.catalog ?? new Map()
}
