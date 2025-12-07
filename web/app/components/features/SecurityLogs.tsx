'use client'

/**
 * MODULAR FEATURE: Security Logs
 * 
 * Shows recent security events from IPS, Antivirus, and WebFilter.
 * Populates the threat data section of the dashboard.
 * 
 * TO REMOVE THIS FEATURE:
 * 1. Delete this file
 * 2. Remove securityLogs from DashboardData in types.ts
 * 3. Remove ipsLogRes, virusLogRes, webfilterLogRes API calls in api/fortigate/route.ts
 * 4. Remove <SecurityLogs> from page.tsx
 */

import { useState } from 'react'
import { Shield, Bug, Globe, Fingerprint, AlertTriangle, XCircle, CheckCircle, Info } from 'lucide-react'
import { format } from 'date-fns'
import type { SecurityLogEntry } from '@/lib/types'

interface SecurityLogsProps {
  logs: SecurityLogEntry[]
}

type LogFilter = 'all' | 'ips' | 'virus' | 'webfilter'

export function SecurityLogs({ logs }: SecurityLogsProps) {
  const [filter, setFilter] = useState<LogFilter>('all')

  if (!logs || logs.length === 0) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Shield className="w-5 h-5 text-cyber-green" />
          <h3 className="text-lg font-semibold text-white">Security Events</h3>
        </div>
        <div className="flex items-center gap-2 text-cyber-green">
          <CheckCircle className="w-5 h-5" />
          <p className="text-sm">No security threats detected</p>
        </div>
      </div>
    )
  }

  const filteredLogs = filter === 'all' ? logs : logs.filter(l => l.type === filter)

  const getTypeIcon = (type: SecurityLogEntry['type']) => {
    switch (type) {
      case 'ips':
        return <Fingerprint className="w-4 h-4 text-cyber-purple" />
      case 'virus':
        return <Bug className="w-4 h-4 text-red-500" />
      case 'webfilter':
        return <Globe className="w-4 h-4 text-yellow-500" />
      default:
        return <Shield className="w-4 h-4 text-slate-400" />
    }
  }

  const getSeverityBadge = (severity: SecurityLogEntry['severity']) => {
    const colors = {
      critical: 'bg-red-500/20 text-red-400 border-red-500/30',
      high: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
      medium: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
      low: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
      info: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
    }
    return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium border ${colors[severity]}`}>
        {severity.toUpperCase()}
      </span>
    )
  }

  const getActionIcon = (action: string) => {
    const lowerAction = action.toLowerCase()
    if (lowerAction.includes('block') || lowerAction.includes('drop')) {
      return <XCircle className="w-4 h-4 text-red-400" />
    }
    if (lowerAction.includes('allow') || lowerAction.includes('pass')) {
      return <CheckCircle className="w-4 h-4 text-green-400" />
    }
    return <AlertTriangle className="w-4 h-4 text-yellow-400" />
  }

  const typeCounts = {
    ips: logs.filter(l => l.type === 'ips').length,
    virus: logs.filter(l => l.type === 'virus').length,
    webfilter: logs.filter(l => l.type === 'webfilter').length,
  }

  const formatTimestamp = (ts: string) => {
    try {
      return format(new Date(ts), 'MMM d, HH:mm:ss')
    } catch {
      return ts
    }
  }

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-cyber-green" />
          <h3 className="text-lg font-semibold text-white">Security Events</h3>
        </div>
        <div className="text-sm text-slate-400">
          {logs.length} events
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            filter === 'all' ? 'bg-cyber-cyan/20 text-cyber-cyan' : 'text-slate-400 hover:text-white'
          }`}
        >
          All ({logs.length})
        </button>
        <button
          onClick={() => setFilter('ips')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            filter === 'ips' ? 'bg-cyber-purple/20 text-cyber-purple' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Fingerprint className="w-3 h-3" />
          IPS ({typeCounts.ips})
        </button>
        <button
          onClick={() => setFilter('virus')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            filter === 'virus' ? 'bg-red-500/20 text-red-400' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Bug className="w-3 h-3" />
          Virus ({typeCounts.virus})
        </button>
        <button
          onClick={() => setFilter('webfilter')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            filter === 'webfilter' ? 'bg-yellow-500/20 text-yellow-400' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Globe className="w-3 h-3" />
          Web ({typeCounts.webfilter})
        </button>
      </div>

      {/* Logs list */}
      <div className="space-y-2 max-h-80 overflow-y-auto">
        {filteredLogs.slice(0, 15).map((log, idx) => (
          <div
            key={`${log.timestamp}-${idx}`}
            className="flex items-start gap-3 p-3 rounded-lg bg-navy-800/50 hover:bg-navy-700/50 transition-colors"
          >
            <div className="mt-0.5">{getTypeIcon(log.type)}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {getSeverityBadge(log.severity)}
                <span className="text-xs text-slate-500">{formatTimestamp(log.timestamp)}</span>
              </div>
              <p className="text-sm text-white mt-1 truncate">{log.message}</p>
              <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                <span className="font-mono">{log.srcIp}</span>
                <span>→</span>
                <span className="font-mono">{log.dstIp}</span>
                {log.user && <span className="text-cyber-cyan">@{log.user}</span>}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {getActionIcon(log.action)}
              <span className="text-xs text-slate-400 capitalize">{log.action}</span>
            </div>
          </div>
        ))}
      </div>
      
      {filteredLogs.length > 15 && (
        <p className="text-slate-500 text-xs mt-2">Showing 15 of {filteredLogs.length} events</p>
      )}
    </div>
  )
}

