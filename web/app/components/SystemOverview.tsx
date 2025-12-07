'use client'

import { Server, Cpu, HardDrive, Clock, Wifi, Monitor } from 'lucide-react'
import { StatusCard } from './StatusCard'
import type { SystemStatus } from '@/lib/types'

interface SystemOverviewProps {
  system: SystemStatus | null
  wifiClientCount: number
  switchClientCount: number
}

function formatUptime(seconds: number): string {
  // If uptime is 0 or not available, show "Unknown"
  if (!seconds || seconds <= 0) return 'Unknown'
  
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  
  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function getUsageStatus(value: number): 'success' | 'warning' | 'danger' {
  if (value < 60) return 'success'
  if (value < 85) return 'warning'
  return 'danger'
}

export function SystemOverview({ system, wifiClientCount, switchClientCount }: SystemOverviewProps) {
  if (!system) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4">
        <StatusCard
          title="System Status"
          value="Offline"
          icon={Server}
          status="danger"
          subtitle="Unable to connect"
        />
      </div>
    )
  }

  const totalClients = wifiClientCount + switchClientCount

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
      <StatusCard
        title="System"
        value={system.hostname}
        subtitle={`${system.version} (${system.serial})`}
        icon={Server}
        status="success"
      />
      
      <StatusCard
        title="Uptime"
        value={formatUptime(system.uptime)}
        icon={Clock}
        status="info"
      />

      <StatusCard
        title="CPU Usage"
        value={`${system.cpu_usage}%`}
        icon={Cpu}
        status={getUsageStatus(system.cpu_usage)}
      />

      <StatusCard
        title="Memory"
        value={`${system.memory_usage}%`}
        icon={HardDrive}
        status={getUsageStatus(system.memory_usage)}
      />

      <StatusCard
        title="WiFi Clients"
        value={wifiClientCount}
        icon={Wifi}
        status="info"
      />

      <StatusCard
        title="Switch Clients"
        value={switchClientCount}
        subtitle={`${totalClients} total`}
        icon={Monitor}
        status="info"
      />
    </div>
  )
}

