'use client'

/**
 * MODULAR FEATURE: DHCP Leases
 * 
 * Shows all DHCP leases from the FortiGate.
 * Enables hostname resolution for IP addresses across the dashboard.
 * 
 * TO REMOVE THIS FEATURE:
 * 1. Delete this file
 * 2. Remove dhcpLeases from DashboardData in types.ts
 * 3. Remove dhcpRes API call in api/fortigate/route.ts
 * 4. Remove <DHCPLeases> from page.tsx
 */

import { useState, useEffect } from 'react'
import { Server, Clock, CheckCircle, XCircle, AlertCircle } from 'lucide-react'
import type { DHCPLease } from '@/lib/types'

interface DHCPLeasesProps {
  leases: DHCPLease[]
}

export function DHCPLeases({ leases }: DHCPLeasesProps) {
  const [currentTime, setCurrentTime] = useState<number | null>(null)
  
  // Only calculate time on client to avoid hydration mismatch
  useEffect(() => {
    setCurrentTime(Date.now())
    const interval = setInterval(() => setCurrentTime(Date.now()), 60000) // Update every minute
    return () => clearInterval(interval)
  }, [])

  if (!leases || leases.length === 0) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Server className="w-5 h-5 text-cyber-cyan" />
          <h3 className="text-lg font-semibold text-white">DHCP Leases</h3>
        </div>
        <p className="text-slate-400 text-sm">No DHCP leases found</p>
      </div>
    )
  }

  // Group by status
  const reserved = leases.filter(l => l.status === 'reserved')
  const active = leases.filter(l => l.status === 'leased')

  const getStatusIcon = (status: DHCPLease['status']) => {
    switch (status) {
      case 'reserved':
        return <CheckCircle className="w-4 h-4 text-cyber-purple" />
      case 'leased':
        return <Clock className="w-4 h-4 text-cyber-green" />
      case 'expired':
        return <XCircle className="w-4 h-4 text-slate-500" />
      default:
        return <AlertCircle className="w-4 h-4 text-yellow-500" />
    }
  }

  const formatExpiry = (expiry: number) => {
    if (!expiry) return 'Never'
    if (!currentTime) return '...' // Loading state
    const expiryMs = expiry * 1000
    const diff = expiryMs - currentTime
    if (diff < 0) return 'Expired'
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
    if (hours > 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`
    return `${hours}h ${mins}m`
  }

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <Server className="w-5 h-5 text-cyber-cyan" />
          <h3 className="text-lg font-semibold text-white">DHCP Leases</h3>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-cyber-purple">{reserved.length} Reserved</span>
          <span className="text-cyber-green">{active.length} Active</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400 border-b border-navy-600">
              <th className="text-left py-2 px-2">Status</th>
              <th className="text-left py-2 px-2">Hostname</th>
              <th className="text-left py-2 px-2">IP Address</th>
              <th className="text-left py-2 px-2">MAC Address</th>
              <th className="text-left py-2 px-2">Interface</th>
              <th className="text-left py-2 px-2">Expires</th>
            </tr>
          </thead>
          <tbody>
            {leases.slice(0, 15).map((lease, idx) => (
              <tr key={`${lease.mac}-${idx}`} className="border-b border-navy-700 hover:bg-navy-700/30">
                <td className="py-2 px-2">
                  <div className="flex items-center gap-2">
                    {getStatusIcon(lease.status)}
                    <span className="text-slate-300 capitalize">{lease.status}</span>
                  </div>
                </td>
                <td className="py-2 px-2 text-white font-medium">{lease.hostname || 'Unknown'}</td>
                <td className="py-2 px-2 text-cyber-cyan font-mono">{lease.ip}</td>
                <td className="py-2 px-2 text-slate-400 font-mono text-xs">{lease.mac}</td>
                <td className="py-2 px-2 text-slate-300">{lease.interface}</td>
                <td className="py-2 px-2 text-slate-400">{formatExpiry(lease.expiry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      
      {leases.length > 15 && (
        <p className="text-slate-500 text-xs mt-2">Showing 15 of {leases.length} leases</p>
      )}
    </div>
  )
}

