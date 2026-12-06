'use client'

import clsx from 'clsx'
import type { TimeRange } from '@/lib/types'

interface TimeRangeSelectorProps {
  value: TimeRange
  onChange: (range: TimeRange) => void
}

const ranges: { value: TimeRange; label: string }[] = [
  { value: '1h', label: '1H' },
  { value: '6h', label: '6H' },
  { value: '24h', label: '24H' },
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
]

export function TimeRangeSelector({ value, onChange }: TimeRangeSelectorProps) {
  return (
    <div className="inline-flex bg-navy-800 rounded-lg p-1 border border-navy-600">
      {ranges.map((range) => (
        <button
          key={range.value}
          onClick={() => onChange(range.value)}
          className={clsx(
            'px-3 py-1 text-xs font-medium rounded-md transition-all duration-200',
            value === range.value
              ? 'bg-cyber-cyan/20 text-cyber-cyan'
              : 'text-slate-400 hover:text-white hover:bg-navy-700'
          )}
        >
          {range.label}
        </button>
      ))}
    </div>
  )
}

