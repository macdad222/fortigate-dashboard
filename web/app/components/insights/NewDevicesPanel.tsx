'use client'

import { format } from 'date-fns'
import { MonitorSmartphone } from 'lucide-react'
import type { NewDeviceRow } from '@/lib/types'

export function NewDevicesPanel({ devices, isLoading }: { devices: NewDeviceRow[]; isLoading: boolean }) {
  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-1">
        <MonitorSmartphone className="w-5 h-5 text-cyber-yellow" />
        <h3 className="text-lg font-semibold text-white">New Devices</h3>
        {devices.length > 0 && <span className="badge badge-warning">{devices.length}</span>}
      </div>
      <p className="text-xs text-slate-500 mb-4">Devices first seen in this range, excluding those present when tracking started</p>

      {devices.length === 0 ? (
        <p className="text-sm text-slate-500">{isLoading ? 'Loading…' : 'No new devices in this range'}</p>
      ) : (
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Address</th>
                <th>Seen via</th>
                <th>First seen</th>
                <th>Last seen</th>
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
                    {device.source === 'switch'
                      ? `${device.switchName} ${device.port}`
                      : device.ssid ? `WiFi · ${device.ssid}` : device.source.toUpperCase()}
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
