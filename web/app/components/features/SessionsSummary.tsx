'use client'

/**
 * MODULAR FEATURE: Sessions Summary
 * 
 * Shows active firewall sessions and top policy hit counts.
 * Provides insight into current network activity.
 * 
 * TO REMOVE THIS FEATURE:
 * 1. Delete this file
 * 2. Remove sessionsSummary from DashboardData in types.ts
 * 3. Remove sessionRes, policyRes API calls in api/fortigate/route.ts
 * 4. Remove <SessionsSummary> from page.tsx
 */

import { Activity, Layers, TrendingUp } from 'lucide-react'
import type { SessionsSummary as SessionsSummaryType } from '@/lib/types'

interface SessionsSummaryProps {
  sessions: SessionsSummaryType
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
  return num.toString()
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

export function SessionsSummary({ sessions }: SessionsSummaryProps) {
  const { totalSessions, topPolicies } = sessions

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <Activity className="w-5 h-5 text-cyber-green" />
          <h3 className="text-lg font-semibold text-white">Active Sessions</h3>
        </div>
      </div>

      {/* Session Counter */}
      <div className="flex items-center justify-center py-6 mb-4 rounded-lg bg-gradient-to-br from-cyber-green/10 to-cyber-cyan/10 border border-cyber-green/20">
        <div className="text-center">
          <p className="text-4xl font-bold text-cyber-green">{formatNumber(totalSessions)}</p>
          <p className="text-sm text-slate-400 mt-1">Active Connections</p>
        </div>
      </div>

      {/* Top Policies */}
      {topPolicies && topPolicies.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Layers className="w-4 h-4 text-slate-400" />
            <h4 className="text-sm font-medium text-slate-300">Top Policies by Hits</h4>
          </div>
          <div className="space-y-2">
            {topPolicies.slice(0, 5).map((policy, idx) => {
              const maxHits = topPolicies[0]?.hitCount || 1
              const percentage = (policy.hitCount / maxHits) * 100
              
              return (
                <div key={`policy-${policy.policyId}-${idx}`} className="relative">
                  <div 
                    className="absolute inset-0 rounded bg-cyber-cyan/10"
                    style={{ width: `${percentage}%` }}
                  />
                  <div className="relative flex items-center justify-between p-2 rounded">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-slate-500 w-8">#{policy.policyId}</span>
                      <span className="text-sm text-white truncate max-w-[150px]">
                        {policy.policyName}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-cyber-cyan font-medium">
                        {formatNumber(policy.hitCount)} hits
                      </span>
                      {policy.bytes > 0 && (
                        <span className="text-slate-400">
                          {formatBytes(policy.bytes)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {(!topPolicies || topPolicies.length === 0) && (
        <p className="text-slate-400 text-sm text-center py-4">
          No policy data available
        </p>
      )}
    </div>
  )
}

