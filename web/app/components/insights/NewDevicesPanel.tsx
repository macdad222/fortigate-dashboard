'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { MonitorSmartphone } from 'lucide-react'
import type { NewDeviceRow } from '@/lib/types'

interface InventoryDevice {
  deviceKey: string
  hostname: string | null
  ip: string | null
  nickname: string | null
}

async function deviceRequest(url: string, options?: RequestInit) {
  const response = await fetch(url, options)
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || 'Device request failed.')
  return body
}

function NicknameEditor() {
  const cache = useQueryClient()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState('')
  const inventory = useQuery<InventoryDevice[]>({
    queryKey: ['devices', 'inventory', search],
    queryFn: async ({ signal }) => (await deviceRequest(`/api/devices?q=${encodeURIComponent(search)}`, { signal })).devices,
    retry: false,
  })
  const save = useMutation({
    mutationFn: (update: { deviceKey: string; nickname: string }) => deviceRequest('/api/devices', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(update),
    }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['devices'] }),
        cache.invalidateQueries({ queryKey: ['analytics', 'new-devices'] }),
        cache.invalidateQueries({ queryKey: ['analytics', 'top-devices'] }),
      ])
    },
  })
  const current = inventory.data?.find(row => row.deviceKey === selected)
  const field = 'rounded border border-slate-600 bg-navy-800 px-2 py-1.5 text-sm text-white'
  return (
    <div className="mb-4 space-y-2 rounded-lg bg-navy-800 p-3">
      <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault()
        setSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim())
        setSelected('')
        save.reset()
      }}>
        <input className={`${field} min-w-0 flex-1`} type="search" name="search" maxLength={128}
          aria-label="Search device inventory" placeholder="Search by hostname, nickname, MAC or IP" />
        <button className={field} disabled={save.isPending}>Search</button>
      </form>
      {inventory.error ? <p role="alert" className="text-sm text-cyber-red">{inventory.error.message}</p> : (
        <select className={`${field} w-full`} value={selected} aria-label="Device to rename"
          disabled={save.isPending || !inventory.data?.length}
          onChange={event => { setSelected(event.target.value); save.reset() }}>
          <option value="">{inventory.isLoading ? 'Loading…' : inventory.data?.length
            ? 'Select a device (up to 100 most recent matches)' : 'No matching devices'}</option>
          {inventory.data?.map(row => (
            <option key={row.deviceKey} value={row.deviceKey}>
              {[row.nickname, row.hostname, row.ip, row.deviceKey].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      )}
      {current && (
        <form className="flex flex-wrap gap-2" onSubmit={event => {
          event.preventDefault()
          const nickname = String(new FormData(event.currentTarget).get('nickname') ?? '')
          save.mutate({ deviceKey: current.deviceKey, nickname })
        }}>
          <input key={`${current.deviceKey}:${current.nickname}`} className={`${field} min-w-0 flex-1`}
            name="nickname" defaultValue={current.nickname ?? ''} maxLength={64} disabled={save.isPending}
            aria-label="Device nickname" placeholder="Nickname (leave blank to clear)" onChange={() => save.reset()} />
          <button disabled={save.isPending} className={field}>{save.isPending ? 'Saving…' : 'Save nickname'}</button>
        </form>
      )}
      {save.error && <p role="alert" className="text-sm text-cyber-red">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="text-sm text-cyber-green">Nickname saved.</p>}
    </div>
  )
}

export function NewDevicesPanel({ devices, isLoading }: { devices: NewDeviceRow[]; isLoading: boolean }) {
  const [editing, setEditing] = useState(false)
  return (
    <div className="card-glow p-6">
      <div className="flex flex-wrap items-center gap-3 mb-1">
        <MonitorSmartphone className="w-5 h-5 text-cyber-yellow" />
        <h3 className="text-lg font-semibold text-white">New Devices</h3>
        {devices.length > 0 && <span className="badge badge-warning">{devices.length}</span>}
        <button className="ml-auto text-sm text-cyber-cyan" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          {editing ? 'Close editor' : 'Manage nicknames'}
        </button>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        MACs first seen in this range and confirmed by a second poll before it ended.
        Excludes initial Wi-Fi and DHCP inventories and active switch ports.
      </p>
      {editing && <NicknameEditor />}

      {devices.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No confirmed new devices in this range'}</p>
      ) : (
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Latest IP</th>
                <th>Last source</th>
                <th>First seen</th>
                <th>Last seen overall</th>
              </tr>
            </thead>
            <tbody>
              {devices.map(device => (
                <tr key={device.deviceKey}>
                  <td>
                    <p className="text-white">{device.hostname || 'Unknown'}</p>
                    <p className="text-xs font-mono text-slate-500">{device.mac || device.deviceKey}</p>
                  </td>
                  <td className="font-mono text-slate-300">{device.ip || '—'}</td>
                  <td className="text-slate-300">
                    {device.source === 'wifi' ? (device.ssid ? `Wi-Fi · ${device.ssid}` : 'Wi-Fi') : 'DHCP'}
                  </td>
                  <td className="text-slate-300">{format(new Date(device.firstSeen), 'MMM d, HH:mm')}</td>
                  <td className="text-slate-400">{format(new Date(device.lastSeen), 'MMM d, HH:mm')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
