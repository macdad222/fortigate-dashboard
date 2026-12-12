// Track the last *covered instant*, not the time the user opened the inbox.
// For example, a 7 am overnight report opened at noon leaves five hours to cover.
const key = 'fortigate:lastBriefing'
export const briefingChanged = 'fortigate:briefingChanged'

export function lastBriefingEnd(): string | null {
  try {
    const value = localStorage.getItem(key)
    return value && Number.isFinite(Date.parse(value)) ? value : null
  } catch {
    return null
  }
}

export function rememberBriefing(end: string) {
  const last = lastBriefingEnd()
  if (!Number.isFinite(Date.parse(end)) || (last && Date.parse(end) <= Date.parse(last))) return
  try {
    localStorage.setItem(key, end)
    window.dispatchEvent(new Event(briefingChanged))
  } catch { /* Private browsing must not prevent reading a report. */ }
}
