'use client'

import { Network, ArrowDown, ArrowUp, Activity } from 'lucide-react'
import clsx from 'clsx'
import type { InterfaceStats } from '@/lib/types'

interface InterfaceCardProps {
  data: InterfaceStats
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

function formatSpeed(mbps: number): string {
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(0)} Gbps`
  return `${mbps} Mbps`
}

export function InterfaceCard({ data }: InterfaceCardProps) {
  // Handle both boolean (true) and string ('up') link status
  const isUp = data.link === true || data.link === 'up' || data.status === 'up'

  return (
    <div className={clsx(
      'card-glow p-4 transition-all duration-300',
      'hover:border-cyber-cyan/40'
    )}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Network className={clsx(
            'w-4 h-4',
            isUp ? 'text-cyber-green' : 'text-cyber-red'
          )} />
          <span className="font-mono text-sm text-white">{data.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className={clsx(
            'w-2 h-2 rounded-full',
            isUp ? 'bg-cyber-green status-online' : 'bg-cyber-red status-offline'
          )} />
          <span className={clsx(
            'text-xs font-medium',
            isUp ? 'text-cyber-green' : 'text-cyber-red'
          )}>
            {isUp ? 'UP' : 'DOWN'}
          </span>
        </div>
      </div>

      {data.ip && (
        <p className="text-xs text-slate-500 mb-3 font-mono">{data.ip}</p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-navy-800/50 rounded-lg p-2">
          <div className="flex items-center gap-1 mb-1">
            <ArrowDown className="w-3 h-3 text-cyber-green" />
            <span className="text-xs text-slate-400">RX</span>
          </div>
          <p className="font-mono text-sm text-cyber-green">{formatBytes(data.rx_bytes)}</p>
        </div>
        <div className="bg-navy-800/50 rounded-lg p-2">
          <div className="flex items-center gap-1 mb-1">
            <ArrowUp className="w-3 h-3 text-cyber-cyan" />
            <span className="text-xs text-slate-400">TX</span>
          </div>
          <p className="font-mono text-sm text-cyber-cyan">{formatBytes(data.tx_bytes)}</p>
        </div>
      </div>

      {data.speed > 0 && (
        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
          <Activity className="w-3 h-3" />
          <span>{formatSpeed(data.speed)} {data.duplex}</span>
        </div>
      )}

      {(data.tx_errors > 0 || data.rx_errors > 0) && (
        <div className="mt-2 text-xs text-cyber-yellow">
          Errors: RX {data.rx_errors} / TX {data.tx_errors}
        </div>
      )}
    </div>
  )
}

