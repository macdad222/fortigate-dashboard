'use client'

import { format } from 'date-fns'
import { Shield, AlertTriangle } from 'lucide-react'
import clsx from 'clsx'
import type { SecurityStats, ThreatReport } from '@/lib/types'

const LICENSES = [
  ['ipsEnabled', 'IPS'],
  ['avEnabled', 'Antivirus'],
  ['webFilterEnabled', 'Web Filter'],
  ['appControlEnabled', 'App Control'],
] as const

interface SecurityPanelProps {
  stats: SecurityStats | null
  activity?: ThreatReport
}

function getSeverityColor(severity: string) {
  switch (severity) {
    case 'critical': return 'text-red-500 bg-red-500/20'
    case 'high': return 'text-orange-500 bg-orange-500/20'
    case 'medium': return 'text-cyber-yellow bg-cyber-yellow/20'
    case 'low': return 'text-blue-400 bg-blue-400/20'
    default: return 'text-slate-400 bg-slate-400/20'
  }
}

export function ActivitySummary({ report }: { report: ThreatReport }) {
  const { counts } = report
  return (
    <>
      <p className="mb-3 text-sm text-slate-400">{report.coverage}</p>
      {report.totals.length === 0 ? (
        <p className="text-sm text-slate-400">No events in the collected logs for this period.</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {[
            ['Blocked events', counts.blocked],
            ['Detected events', counts.detected],
            ['Malware blocks', counts.malwareBlocked],
            ['Web filter blocks', counts.sitesBlocked],
          ].map(([label, value]) => (
            <div key={label} className="bg-navy-800/50 rounded-lg p-3 text-center">
              <p className="text-2xl font-mono font-bold text-white">{value}</p>
              <p className="text-xs text-slate-400">{label}</p>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export function SecurityPanel({ stats, activity }: SecurityPanelProps) {
  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-6">
        <Shield className="w-5 h-5 text-cyber-cyan" />
        <h3 className="text-lg font-semibold text-white">Security Licenses</h3>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {LICENSES.map(([key, label]) => (
          <div key={key} className="p-3 rounded-lg border border-slate-700 bg-slate-800/50">
            <p className="text-xs text-slate-400">{label}</p>
            <p className={clsx('text-sm font-medium', stats?.[key] ? 'text-cyber-green' : 'text-slate-400')}>
              {!stats ? 'Unknown' : stats[key] ? 'Licensed' : 'Not confirmed'}
            </p>
          </div>
        ))}
      </div>

      <div>
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-cyber-yellow" />
          <h4 className="text-sm font-medium text-slate-300">Recorded Security Activity</h4>
        </div>

        {activity ? (
          <ActivitySummary report={activity} />
        ) : (
          <p className="text-sm text-slate-400">Security activity unavailable.</p>
        )}
        {activity && activity.recent.length > 0 && (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {activity.recent.slice(0, 5).map((threat, index) => (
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
                    <p className="text-sm text-white">{threat.type.toUpperCase()}</p>
                    <p className="text-xs text-slate-500">
                      {threat.srcIp || '?'} → {threat.dstIp || '?'}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-300">{threat.action || 'Unknown'}</p>
                  <p className="text-xs text-slate-400">{format(new Date(threat.timestamp), 'MMM d, HH:mm:ss')}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

