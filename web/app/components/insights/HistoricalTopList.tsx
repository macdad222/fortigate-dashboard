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

// Volumes are FortiView's active-session bytes averaged over every poll in the range
export function HistoricalTopList({ title, icon, items, isLoading }: HistoricalTopListProps) {
  const max = Math.max(1, ...items.map(item => item.avgSentBytes + item.avgRcvdBytes))

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-1">
        {icon}
        <h3 className="text-lg font-semibold text-white">{title}</h3>
      </div>
      <p className="text-xs text-slate-500 mb-4">Average active-session traffic per poll, and how often each was seen</p>

      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No traffic history for this range yet'}</p>
      ) : (
        <div className="space-y-2">
          {items.map((item, index) => {
            const total = item.avgSentBytes + item.avgRcvdBytes
            return (
              <div key={item.key} className="relative">
                <div
                  className="absolute inset-0 bg-cyber-purple/10 rounded-lg"
                  style={{ width: `${(total / max) * 100}%` }}
                />
                <div className="relative flex items-center justify-between p-3 rounded-lg border border-slate-700/50">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold bg-slate-700 text-slate-300">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono text-sm text-white truncate">{item.label}</p>
                      {item.sublabel && <p className="text-xs text-slate-500 truncate">{item.sublabel}</p>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm text-white">{formatBytes(total)}</p>
                    <p className="text-xs text-slate-500">
                      seen {formatNumber(item.presencePct, 0)}% · {formatNumber(item.avgSessions, 1)} sessions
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
