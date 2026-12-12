import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'
import { addDays, addMonths, format, startOfMonth, startOfWeek } from 'date-fns'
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
  } else if (['this_week', 'last_week', 'this_month', 'last_month'].includes(period)) {
    const calendarDate = new Date(`${date}T12:00`)
    const week = period.endsWith('week')
    const boundary = week ? startOfWeek(calendarDate, { weekStartsOn: 1 }) : startOfMonth(calendarDate)
    const midnight = (d: Date) => local(`${format(d, 'yyyy-MM-dd')}T00:00`)
    start = midnight(boundary)
    if (period.startsWith('last')) {
      end = start
      start = midnight(week ? addDays(boundary, -7) : addMonths(boundary, -1))
    }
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

// Compare calendar periods on the home clock, even across DST. For an
// in-progress period, stop at the same local time, not at the end of yesterday.
export function precedingWindow(window: ReportWindow, period: string, zone = homeZone): ReportWindow {
  const { start, end } = window
  const month = period === 'this_month' || period === 'last_month'
  const days = ['this_week', 'last_week'].includes(period) ? 7
    : ['today', 'yesterday', 'overnight'].includes(period) ? 1 : 0
  const shift = (iso: string) => {
    const local = new Date(formatInTimeZone(iso, zone, "yyyy-MM-dd'T'HH:mm:ss.SSS"))
    return fromZonedTime(month ? addMonths(local, -1) : addDays(local, -days), zone)
  }
  const previous = month || days ? shift(start) : new Date(2 * Date.parse(start) - Date.parse(end))
  const until = month || days ? shift(end) : new Date(start)
  // A shorter previous month has no corresponding 29th/30th/31st.
  if (period === 'this_month' && formatInTimeZone(end, zone, 'dd') !== formatInTimeZone(until, zone, 'dd')) {
    until.setTime(Date.parse(start))
  }
  if (!(+previous < +until)) throw new RangeError('Invalid previous interval')
  return { range: window.range, start: previous.toISOString(), end: until.toISOString() }
}
