'use client'

import type { ReactNode } from 'react'
import { formatBytes, formatNumber } from '@/lib/format'

export interface TopListItem {
  key: string
  label: string
  sublabel?: string | null
  avgSentBytes: number
  avgRcvdBytes: number
  presencePct: number
  avgSessions: number
}

interface HistoricalTopListProps {
  title: string
  icon: ReactNode
  items: TopListItem[]
  isLoading: boolean
}

// Only nonempty FortiView rankings are stored. An omitted item contributes
// zero sampled bytes, not evidence of zero traffic or an offline device.
export function HistoricalTopList({ title, icon, items, isLoading }: HistoricalTopListProps) {
  const max = Math.max(1, ...items.map(item => item.avgSentBytes + item.avgRcvdBytes))

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-1">
        {icon}
        <h3 className="text-lg font-semibold text-white">{title}</h3>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Sampled FortiView rankings. Active-session bytes averaged across recorded lists, counting omissions as zero.
        These are not transfer totals or bandwidth rates.
      </p>

      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No traffic history for this range yet'}</p>
      ) : (
        <div className="space-y-2">
          {items.map((item, index) => {
            const total = item.avgSentBytes + item.avgRcvdBytes
            return (
              <div key={`${item.key}:${item.sublabel ?? ''}:${index}`} className="relative">
                <div
                  className="absolute inset-0 bg-cyber-purple/10 rounded-lg"
                  style={{ width: `${(total / max) * 100}%` }}
                />
                <div className="relative flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-700/50">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold bg-slate-700 text-slate-300">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono text-sm text-white truncate">{item.label}</p>
                      {item.sublabel && <p className="text-xs text-slate-500 truncate">{item.sublabel}</p>}
                    </div>
                  </div>
                  <div className="text-right ml-auto">
                    <p className="font-mono text-sm text-white">
                      {total > 0 && total < 1 ? '<1 B' : formatBytes(total)} avg
                    </p>
                    <p className="text-xs text-slate-500">
                      in {formatNumber(item.presencePct, 0)}% of lists · {formatNumber(item.avgSessions, 1)} avg sessions when listed
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
