'use client'

import { Activity, Wifi, AlertTriangle, CheckCircle, XCircle } from 'lucide-react'
import clsx from 'clsx'
import type { SDWanHealth } from '@/lib/types'

interface SDWanPanelProps {
  data: SDWanHealth[]
}

function getStatusIcon(status: string) {
  switch (status.toLowerCase()) {
    case 'alive':
    case 'up':
    case 'active':
      return <CheckCircle className="w-4 h-4 text-cyber-green" />
    case 'dead':
    case 'down':
      return <XCircle className="w-4 h-4 text-cyber-red" />
    default:
      return <AlertTriangle className="w-4 h-4 text-cyber-yellow" />
  }
}

function getHealthColor(value: number, type: 'latency' | 'jitter' | 'loss'): string {
  if (type === 'latency') {
    if (value < 50) return 'text-cyber-green'
    if (value < 100) return 'text-cyber-yellow'
    return 'text-cyber-red'
  }
  if (type === 'jitter') {
    if (value < 10) return 'text-cyber-green'
    if (value < 30) return 'text-cyber-yellow'
    return 'text-cyber-red'
  }
  // packet loss
  if (value < 1) return 'text-cyber-green'
  if (value < 5) return 'text-cyber-yellow'
  return 'text-cyber-red'
}

function getHealthBar(value: number, max: number): number {
  return Math.min((value / max) * 100, 100)
}

export function SDWanPanel({ data }: SDWanPanelProps) {
  if (data.length === 0) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Activity className="w-5 h-5 text-cyber-cyan" />
          <h2 className="text-lg font-semibold text-white">SD-WAN Health</h2>
        </div>
        <p className="text-slate-400 text-sm">No SD-WAN data available</p>
      </div>
    )
  }

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-6">
        <Activity className="w-5 h-5 text-cyber-cyan" />
        <h2 className="text-lg font-semibold text-white">SD-WAN Health</h2>
      </div>

      <div className="space-y-4">
        {data.map((member, index) => (
          <div
            key={`${member.name}-${member.interface}-${index}`}
            className="p-4 rounded-lg bg-navy-800/50 border border-navy-600/50 hover:border-cyber-cyan/30 transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <Wifi className="w-4 h-4 text-cyber-cyan" />
                <span className="font-mono text-sm text-white">{member.interface}</span>
                <span className="text-xs text-slate-500">({member.name})</span>
              </div>
              <div className="flex items-center gap-2">
                {getStatusIcon(member.status)}
                <span className={clsx(
                  'text-xs font-medium uppercase',
                  member.status.toLowerCase() === 'alive' || member.status.toLowerCase() === 'up' 
                    ? 'text-cyber-green' 
                    : member.status.toLowerCase() === 'dead' || member.status.toLowerCase() === 'down'
                    ? 'text-cyber-red'
                    : 'text-cyber-yellow'
                )}>
                  {member.status}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              {/* Latency */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-400">Latency</span>
                  <span className={clsx('text-xs font-mono', getHealthColor(member.latency, 'latency'))}>
                    {member.latency.toFixed(1)}ms
                  </span>
                </div>
                <div className="h-1.5 bg-navy-700 rounded-full overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all duration-500',
                      member.latency < 50 ? 'bg-cyber-green' : member.latency < 100 ? 'bg-cyber-yellow' : 'bg-cyber-red'
                    )}
                    style={{ width: `${getHealthBar(member.latency, 200)}%` }}
                  />
                </div>
              </div>

              {/* Jitter */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-400">Jitter</span>
                  <span className={clsx('text-xs font-mono', getHealthColor(member.jitter, 'jitter'))}>
                    {member.jitter.toFixed(1)}ms
                  </span>
                </div>
                <div className="h-1.5 bg-navy-700 rounded-full overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all duration-500',
                      member.jitter < 10 ? 'bg-cyber-green' : member.jitter < 30 ? 'bg-cyber-yellow' : 'bg-cyber-red'
                    )}
                    style={{ width: `${getHealthBar(member.jitter, 50)}%` }}
                  />
                </div>
              </div>

              {/* Packet Loss */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-400">Loss</span>
                  <span className={clsx('text-xs font-mono', getHealthColor(member.packet_loss, 'loss'))}>
                    {member.packet_loss.toFixed(2)}%
                  </span>
                </div>
                <div className="h-1.5 bg-navy-700 rounded-full overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all duration-500',
                      member.packet_loss < 1 ? 'bg-cyber-green' : member.packet_loss < 5 ? 'bg-cyber-yellow' : 'bg-cyber-red'
                    )}
                    style={{ width: `${getHealthBar(member.packet_loss, 10)}%` }}
                  />
                </div>
              </div>
            </div>

            {member.sla_targets_met && member.sla_targets_met.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {member.sla_targets_met.map((sla) => (
                  <span key={sla} className="badge badge-success text-xs">
                    {sla}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

