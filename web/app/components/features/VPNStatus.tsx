'use client'

/**
 * MODULAR FEATURE: VPN Status
 * 
 * Shows IPsec tunnel status and SSL VPN connected users.
 * Great for monitoring remote access and site-to-site connections.
 * 
 * TO REMOVE THIS FEATURE:
 * 1. Delete this file
 * 2. Remove vpnStatus from DashboardData in types.ts
 * 3. Remove ipsecRes, sslvpnRes API calls in api/fortigate/route.ts
 * 4. Remove <VPNStatus> from page.tsx
 */

import { useState } from 'react'
import { Lock, Users, Globe, CheckCircle, XCircle, Clock, ArrowDownUp } from 'lucide-react'
import type { VPNStatus as VPNStatusType } from '@/lib/types'

interface VPNStatusProps {
  vpnStatus: VPNStatusType
}

type VPNTab = 'ipsec' | 'sslvpn'

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

function formatDuration(seconds: number): string {
  if (!seconds) return '-'
  const hours = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  if (hours > 24) {
    const days = Math.floor(hours / 24)
    return `${days}d ${hours % 24}h`
  }
  return `${hours}h ${mins}m`
}

export function VPNStatus({ vpnStatus }: VPNStatusProps) {
  const [activeTab, setActiveTab] = useState<VPNTab>('ipsec')

  const { ipsecTunnels, sslvpnUsers, sslvpnStats } = vpnStatus

  const tunnelsUp = ipsecTunnels.filter(t => t.phase1Status === 'up').length
  const tunnelsDown = ipsecTunnels.length - tunnelsUp

  const hasNoData = ipsecTunnels.length === 0 && sslvpnUsers.length === 0

  if (hasNoData) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Lock className="w-5 h-5 text-cyber-purple" />
          <h3 className="text-lg font-semibold text-white">VPN Status</h3>
        </div>
        <p className="text-slate-400 text-sm">No VPN tunnels or SSL VPN users configured</p>
      </div>
    )
  }

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <Lock className="w-5 h-5 text-cyber-purple" />
          <h3 className="text-lg font-semibold text-white">VPN Status</h3>
        </div>
        <div className="flex items-center gap-4 text-sm">
          {ipsecTunnels.length > 0 && (
            <span className={tunnelsUp > 0 ? 'text-cyber-green' : 'text-red-400'}>
              {tunnelsUp}/{ipsecTunnels.length} Tunnels
            </span>
          )}
          {sslvpnStats.activeUsers > 0 && (
            <span className="text-cyber-cyan">{sslvpnStats.activeUsers} SSL Users</span>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setActiveTab('ipsec')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeTab === 'ipsec'
              ? 'bg-cyber-purple/20 text-cyber-purple'
              : 'text-slate-400 hover:text-white hover:bg-navy-700'
          }`}
        >
          <Globe className="w-4 h-4" />
          IPsec ({ipsecTunnels.length})
        </button>
        <button
          onClick={() => setActiveTab('sslvpn')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeTab === 'sslvpn'
              ? 'bg-cyber-cyan/20 text-cyber-cyan'
              : 'text-slate-400 hover:text-white hover:bg-navy-700'
          }`}
        >
          <Users className="w-4 h-4" />
          SSL VPN ({sslvpnUsers.length})
        </button>
      </div>

      {/* IPsec Tab */}
      {activeTab === 'ipsec' && (
        <div className="space-y-2">
          {ipsecTunnels.length === 0 ? (
            <p className="text-slate-400 text-sm">No IPsec tunnels configured</p>
          ) : (
            ipsecTunnels.map((tunnel, idx) => (
              <div
                key={`${tunnel.name}-${idx}`}
                className="flex items-center justify-between p-3 rounded-lg bg-navy-800/50"
              >
                <div className="flex items-center gap-3">
                  {tunnel.phase1Status === 'up' ? (
                    <CheckCircle className="w-5 h-5 text-cyber-green" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-400" />
                  )}
                  <div>
                    <p className="text-white font-medium">{tunnel.name}</p>
                    <p className="text-xs text-slate-400">
                      {tunnel.remoteGateway || 'Unknown Gateway'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-sm">
                  <div className="text-right">
                    <div className="flex items-center gap-1 text-slate-400">
                      <ArrowDownUp className="w-3 h-3" />
                      <span className="text-xs">Traffic</span>
                    </div>
                    <p className="text-cyber-cyan text-xs">
                      ↓{formatBytes(tunnel.inboundBytes)} ↑{formatBytes(tunnel.outboundBytes)}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span className="text-xs">Uptime</span>
                    </div>
                    <p className="text-cyber-green text-xs">{formatDuration(tunnel.uptime)}</p>
                  </div>
                  <div className="flex gap-1">
                    <span className={`px-2 py-0.5 rounded text-xs ${
                      tunnel.phase1Status === 'up' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      P1
                    </span>
                    <span className={`px-2 py-0.5 rounded text-xs ${
                      tunnel.phase2Status === 'up' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      P2
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SSL VPN Tab */}
      {activeTab === 'sslvpn' && (
        <div className="space-y-2">
          {sslvpnUsers.length === 0 ? (
            <p className="text-slate-400 text-sm">No SSL VPN users connected</p>
          ) : (
            <>
              {sslvpnUsers.map((user, idx) => (
                <div
                  key={`${user.username}-${idx}`}
                  className="flex items-center justify-between p-3 rounded-lg bg-navy-800/50"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-cyber-cyan/20 flex items-center justify-center">
                      <Users className="w-4 h-4 text-cyber-cyan" />
                    </div>
                    <div>
                      <p className="text-white font-medium">{user.username}</p>
                      <p className="text-xs text-slate-400 font-mono">
                        {user.srcIp} → {user.assignedIp || 'N/A'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 text-sm">
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Traffic</p>
                      <p className="text-cyber-cyan text-xs">
                        ↓{formatBytes(user.bytesIn)} ↑{formatBytes(user.bytesOut)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Duration</p>
                      <p className="text-cyber-green text-xs">{formatDuration(user.duration)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

