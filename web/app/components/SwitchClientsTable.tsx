'use client'

import { useState, useMemo } from 'react'
import { Monitor, Search, ArrowUpDown, ArrowUp, ArrowDown, Plug } from 'lucide-react'
import type { SwitchClient } from '@/lib/types'

interface SwitchClientsTableProps {
  clients: SwitchClient[]
}

type SortField = 'switch_name' | 'port' | 'vlan'
type SortDirection = 'asc' | 'desc'

export function SwitchClientsTable({ clients }: SwitchClientsTableProps) {
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('switch_name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')

  const filteredAndSorted = useMemo(() => {
    let result = [...clients]

    // Filter
    if (search) {
      const lower = search.toLowerCase()
      result = result.filter(c =>
        String(c.vlan).toLowerCase().includes(lower) ||
        c.switch_name.toLowerCase().includes(lower) ||
        c.port.toLowerCase().includes(lower)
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
            <Monitor className="w-5 h-5 text-cyber-cyan" />
            <h2 className="text-lg font-semibold text-white">Active switch ports</h2>
            <span className="badge badge-info">{clients.length}</span>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search ports..."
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
              <th onClick={() => handleSort('switch_name')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  Switch <SortIcon field="switch_name" />
                </div>
              </th>
              <th onClick={() => handleSort('port')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  Port <SortIcon field="port" />
                </div>
              </th>
              <th onClick={() => handleSort('vlan')} className="cursor-pointer hover:text-white">
                <div className="flex items-center gap-2">
                  VLAN <SortIcon field="vlan" />
                </div>
              </th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-center text-slate-500 py-8">
                  {search ? 'No ports match your search' : 'No active ports reported'}
                </td>
              </tr>
            ) : (
              filteredAndSorted.map(client => {
                return (
                  <tr key={`${client.switch_name}:${client.port}`}>
                    <td>
                      <span className="text-sm text-slate-300">{client.switch_name}</span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <Plug className="w-3 h-3 text-cyber-green" />
                        <span className="font-mono text-sm">{client.port}</span>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-info">{client.vlan || '—'}</span>
                    </td>
                    <td>
                      <span className="badge badge-success">
                        {client.status || 'unknown'}
                      </span>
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

