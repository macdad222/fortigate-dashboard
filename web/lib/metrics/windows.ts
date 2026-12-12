import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'
import { TIME_RANGES, type TimeRange } from '../types'

export const homeZone = process.env.HOME_TIMEZONE || 'America/Chicago'
const day = 86_400_000
export interface ReportWindow { start: string; end: string; range: TimeRange }

// Calendar arithmetic happens on the home clock. Only then convert to instants
// so that a spring-forward "yesterday" has 23 hours, not 24.
export function reportWindow(params: URLSearchParams, now = new Date(), zone = homeZone): ReportWindow {
  const period = params.get('period') || params.get('range') || '24h'
  const date = formatInTimeZone(now, zone, 'yyyy-MM-dd')
  const previous = new Date(Date.parse(date) - day).toISOString().slice(0, 10)
  const local = (value: string) => fromZonedTime(value, zone).getTime()
  const instant = (value: string | null) => {
    if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) return NaN
    return /(Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : local(value)
  }
  let end = now.getTime()
  let start: number
  if (params.has('start') || params.has('end')) {
    start = instant(params.get('start'))
    end = instant(params.get('end'))
  } else if (period === 'yesterday') {
    start = local(`${previous}T00:00`)
    end = local(`${date}T00:00`)
  } else if (period === 'today') {
    start = local(`${date}T00:00`)
  } else if (period === 'overnight') {
    start = local(`${previous}T22:00`)
    end = Math.min(end, local(`${date}T07:00`))
  } else if (period === 'since') {
    start = params.has('since') ? instant(params.get('since')) : end - day
  } else if (TIME_RANGES.includes(period as TimeRange)) {
    start = end - parseInt(period) * (period.endsWith('d') ? day : day / 24)
  } else throw new RangeError('Unknown period')
  const span = end - start
  if (!(span > 0 && span <= 90 * day && end <= now.getTime() + 1000)) throw new RangeError('Invalid report window')
  const range = TIME_RANGES.find(r => span <= parseInt(r) * (r.endsWith('d') ? day : day / 24)) || '90d'
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), range }
}
