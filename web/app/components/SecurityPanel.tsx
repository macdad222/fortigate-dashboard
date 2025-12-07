'use client'

import { Shield, AlertTriangle, CheckCircle, XCircle, Activity } from 'lucide-react'
import clsx from 'clsx'

export interface SecurityStats {
  ipsEnabled: boolean
  avEnabled: boolean
  webFilterEnabled: boolean
  appControlEnabled: boolean
  threatsBlocked: number
  intrusionsDetected: number
  malwareBlocked: number
  sitesBlocked: number
}

export interface ThreatEvent {
  timestamp: string
  type: string
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  srcIp: string
  dstIp: string
  action: string
  details?: string
}

interface SecurityPanelProps {
  stats: SecurityStats | null
  recentThreats: ThreatEvent[]
}

function getSeverityColor(severity: ThreatEvent['severity']) {
  switch (severity) {
    case 'critical': return 'text-red-500 bg-red-500/20'
    case 'high': return 'text-orange-500 bg-orange-500/20'
    case 'medium': return 'text-cyber-yellow bg-cyber-yellow/20'
    case 'low': return 'text-blue-400 bg-blue-400/20'
    default: return 'text-slate-400 bg-slate-400/20'
  }
}

export function SecurityPanel({ stats, recentThreats }: SecurityPanelProps) {
  const hasStats = stats !== null

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-6">
        <Shield className="w-5 h-5 text-cyber-green" />
        <h3 className="text-lg font-semibold text-white">Security Status</h3>
      </div>

      {/* Protection Status */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className={clsx(
          'p-3 rounded-lg border',
          hasStats && stats.ipsEnabled 
            ? 'border-cyber-green/30 bg-cyber-green/5' 
            : 'border-slate-700 bg-slate-800/50'
        )}>
          <div className="flex items-center gap-2 mb-1">
            {hasStats && stats.ipsEnabled ? (
              <CheckCircle className="w-4 h-4 text-cyber-green" />
            ) : (
              <XCircle className="w-4 h-4 text-slate-500" />
            )}
            <span className="text-xs text-slate-400">IPS</span>
          </div>
          <p className={clsx(
            'text-sm font-medium',
            hasStats && stats.ipsEnabled ? 'text-cyber-green' : 'text-slate-500'
          )}>
            {hasStats && stats.ipsEnabled ? 'Active' : 'Disabled'}
          </p>
        </div>

        <div className={clsx(
          'p-3 rounded-lg border',
          hasStats && stats.avEnabled 
            ? 'border-cyber-green/30 bg-cyber-green/5' 
            : 'border-slate-700 bg-slate-800/50'
        )}>
          <div className="flex items-center gap-2 mb-1">
            {hasStats && stats.avEnabled ? (
              <CheckCircle className="w-4 h-4 text-cyber-green" />
            ) : (
              <XCircle className="w-4 h-4 text-slate-500" />
            )}
            <span className="text-xs text-slate-400">Antivirus</span>
          </div>
          <p className={clsx(
            'text-sm font-medium',
            hasStats && stats.avEnabled ? 'text-cyber-green' : 'text-slate-500'
          )}>
            {hasStats && stats.avEnabled ? 'Active' : 'Disabled'}
          </p>
        </div>

        <div className={clsx(
          'p-3 rounded-lg border',
          hasStats && stats.webFilterEnabled 
            ? 'border-cyber-green/30 bg-cyber-green/5' 
            : 'border-slate-700 bg-slate-800/50'
        )}>
          <div className="flex items-center gap-2 mb-1">
            {hasStats && stats.webFilterEnabled ? (
              <CheckCircle className="w-4 h-4 text-cyber-green" />
            ) : (
              <XCircle className="w-4 h-4 text-slate-500" />
            )}
            <span className="text-xs text-slate-400">Web Filter</span>
          </div>
          <p className={clsx(
            'text-sm font-medium',
            hasStats && stats.webFilterEnabled ? 'text-cyber-green' : 'text-slate-500'
          )}>
            {hasStats && stats.webFilterEnabled ? 'Active' : 'Disabled'}
          </p>
        </div>

        <div className={clsx(
          'p-3 rounded-lg border',
          hasStats && stats.appControlEnabled 
            ? 'border-cyber-green/30 bg-cyber-green/5' 
            : 'border-slate-700 bg-slate-800/50'
        )}>
          <div className="flex items-center gap-2 mb-1">
            {hasStats && stats.appControlEnabled ? (
              <CheckCircle className="w-4 h-4 text-cyber-green" />
            ) : (
              <XCircle className="w-4 h-4 text-slate-500" />
            )}
            <span className="text-xs text-slate-400">App Control</span>
          </div>
          <p className={clsx(
            'text-sm font-medium',
            hasStats && stats.appControlEnabled ? 'text-cyber-green' : 'text-slate-500'
          )}>
            {hasStats && stats.appControlEnabled ? 'Active' : 'Disabled'}
          </p>
        </div>
      </div>

      {/* Threat Counters */}
      {hasStats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="bg-navy-800/50 rounded-lg p-3 text-center">
            <p className="text-2xl font-mono font-bold text-cyber-green">{stats.threatsBlocked}</p>
            <p className="text-xs text-slate-500">Threats Blocked</p>
          </div>
          <div className="bg-navy-800/50 rounded-lg p-3 text-center">
            <p className="text-2xl font-mono font-bold text-cyber-yellow">{stats.intrusionsDetected}</p>
            <p className="text-xs text-slate-500">Intrusions</p>
          </div>
          <div className="bg-navy-800/50 rounded-lg p-3 text-center">
            <p className="text-2xl font-mono font-bold text-cyber-cyan">{stats.malwareBlocked}</p>
            <p className="text-xs text-slate-500">Malware</p>
          </div>
          <div className="bg-navy-800/50 rounded-lg p-3 text-center">
            <p className="text-2xl font-mono font-bold text-cyber-purple">{stats.sitesBlocked}</p>
            <p className="text-xs text-slate-500">Sites Blocked</p>
          </div>
        </div>
      )}

      {/* Recent Threats */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-cyber-yellow" />
          <h4 className="text-sm font-medium text-slate-300">Recent Activity</h4>
        </div>

        {recentThreats.length === 0 ? (
          <div className="flex items-center gap-2 p-4 rounded-lg bg-cyber-green/5 border border-cyber-green/20">
            <CheckCircle className="w-5 h-5 text-cyber-green" />
            <p className="text-sm text-cyber-green">No recent threats detected</p>
          </div>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {recentThreats.slice(0, 5).map((threat, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-2 rounded-lg bg-navy-800/50 border border-slate-700/50"
              >
                <div className="flex items-center gap-3">
                  <span className={clsx(
                    'px-2 py-0.5 rounded text-xs font-medium uppercase',
                    getSeverityColor(threat.severity)
                  )}>
                    {threat.severity}
                  </span>
                  <div>
                    <p className="text-sm text-white">{threat.type}</p>
                    <p className="text-xs text-slate-500">
                      {threat.srcIp} → {threat.dstIp}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={clsx(
                    'text-xs font-medium',
                    threat.action === 'blocked' ? 'text-cyber-green' : 'text-cyber-yellow'
                  )}>
                    {threat.action}
                  </p>
                  <p className="text-xs text-slate-500">{threat.timestamp}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

