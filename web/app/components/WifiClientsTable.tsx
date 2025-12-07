'use client'

import { useState, useMemo } from 'react'
import { Wifi, Signal, Clock, Search, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import clsx from 'clsx'
import type { WifiClient } from '@/lib/types'

interface WifiClientsTableProps {
  clients: WifiClient[]
}

type SortField = 'hostname' | 'ip' | 'ssid' | 'signal' | 'connected_time'
type SortDirection = 'asc' | 'desc'

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 24) {
    const days = Math.floor(hours / 24)
    return `${days}d ${hours % 24}h`
  }
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function getSignalStrength(dbm: number): { label: string; color: string; bars: number } {
  if (dbm >= -50) return { label: 'Excellent', color: 'text-cyber-green', bars: 4 }
  if (dbm >= -60) return { label: 'Good', color: 'text-cyber-green', bars: 3 }
  if (dbm >= -70) return { label: 'Fair', color: 'text-cyber-yellow', bars: 2 }
  return { label: 'Weak', color: 'text-cyber-red', bars: 1 }
}

function SignalBars({ signal }: { signal: number }) {
  const { bars, color } = getSignalStrength(signal)
  return (
    <div className="flex items-end gap-0.5 h-4">
      {[1, 2, 3, 4].map((bar) => (
        <div
          key={bar}
          className={clsx(
            'w-1 rounded-sm transition-all',
            bar <= bars ? color.replace('text-', 'bg-') : 'bg-navy-600',
            bar === 1 ? 'h-1' : bar === 2 ? 'h-2' : bar === 3 ? 'h-3' : 'h-4'
          )}
        />
      ))}
    </div>
  )
}

export function WifiClientsTable({ clients }: WifiClientsTableProps) {
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('hostname')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  const filteredAndSorted = useMemo(() => {
    let result = [...clients]

    // Filter
    if (search) {
      const lower = search.toLowerCase()
      result = result.filter(c =>
        c.hostname.toLowerCase().includes(lower) ||
        c.ip.toLowerCase().includes(lower) ||
        c.mac.toLowerCase().includes(lower) ||
        c.ssid.toLowerCase().includes(lower)
      )
    }

    // Sort
    result.sort((a, b) => {
      let aVal: string | number = a[sortField]
      let bVal: string | number = b[sortField]

      if (typeof aVal === 'string') {
        aVal = aVal.toLowerCase()
        bVal = (bVal as string).toLowerCase()
      }

      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1
      return 0
    })

    return result
  }, [clients, search, sortField, sortDirection])

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500" />
    return sortDirection === 'asc' 
      ? <ArrowUp className="w-3 h-3 text-cyber-cyan" />
      : <ArrowDown className="w-3 h-3 text-cyber-cyan" />
  }

  return (
    <div className="card-glow overflow-hidden">
      <div className="p-4 border-b border-navy-600/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wifi className="w-5 h-5 text-cyber-cyan" />
            <h2 className="text-lg font-semibold text-white">WiFi Clients</h2>
            <span className="badge badge-info">{clients.length}</span>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search clients..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-1.5 bg-navy-800 border border-navy-600 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyber-cyan/50"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr className="bg-navy-800/50">
              <th onClick={() => handleSort('hostname')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  Hostname <SortIcon field="hostname" />
                </div>
              </th>
              <th onClick={() => handleSort('ip')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  IP Address <SortIcon field="ip" />
                </div>
              </th>
              <th>MAC</th>
              <th onClick={() => handleSort('ssid')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  SSID <SortIcon field="ssid" />
                </div>
              </th>
              <th onClick={() => handleSort('signal')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  Signal <SortIcon field="signal" />
                </div>
              </th>
              <th onClick={() => handleSort('connected_time')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  Connected <SortIcon field="connected_time" />
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center text-slate-500 py-8">
                  {search ? 'No clients match your search' : 'No WiFi clients connected'}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((client) => {
                const signalInfo = getSignalStrength(client.signal)
                return (
                  <tr key={client.mac}>
                    <td className="font-medium text-white">{client.hostname || 'Unknown'}</td>
                    <td className="font-mono text-sm">{client.ip || '-'}</td>
                    <td className="font-mono text-xs text-slate-400">{client.mac}</td>
                    <td>
                      <span className="badge badge-info">{client.ssid}</span>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <SignalBars signal={client.signal} />
                        <span className={clsx('text-xs', signalInfo.color)}>
                          {client.signal} dBm
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1 text-slate-400">
                        <Clock className="w-3 h-3" />
                        <span className="text-sm">{formatDuration(client.connected_time)}</span>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

