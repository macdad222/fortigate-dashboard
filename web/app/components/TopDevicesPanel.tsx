'use client'

import { Monitor, ArrowDown, ArrowUp } from 'lucide-react'
import clsx from 'clsx'

export interface TopDevice {
  ip: string
  mac?: string
  hostname?: string
  sentBytes: number
  rcvdBytes: number
  sessions: number
  txBandwidth: number
  rxBandwidth: number
}

interface TopDevicesPanelProps {
  devices: TopDevice[]
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function formatRate(bytesPerSec: number): string {
  const bitsPerSec = bytesPerSec * 8
  if (bitsPerSec === 0) return '0 bps'
  const k = 1000
  const sizes = ['bps', 'Kbps', 'Mbps', 'Gbps']
  const i = Math.floor(Math.log(bitsPerSec) / Math.log(k))
  return `${parseFloat((bitsPerSec / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

export function TopDevicesPanel({ devices }: TopDevicesPanelProps) {
  if (!devices || devices.length === 0) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Monitor className="w-5 h-5 text-cyber-purple" />
          <h3 className="text-lg font-semibold text-white">Top Devices</h3>
        </div>
        <p className="text-slate-500 text-sm">No traffic data available</p>
      </div>
    )
  }

  // Sort by total bytes and take top 10
  const sortedDevices = [...devices]
    .sort((a, b) => (b.sentBytes + b.rcvdBytes) - (a.sentBytes + a.rcvdBytes))
    .slice(0, 10)

  const maxBytes = sortedDevices[0] ? sortedDevices[0].sentBytes + sortedDevices[0].rcvdBytes : 1

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-4">
        <Monitor className="w-5 h-5 text-cyber-purple" />
        <h3 className="text-lg font-semibold text-white">Top Devices by Bandwidth</h3>
      </div>

      <div className="space-y-3">
        {sortedDevices.map((device, index) => {
          const totalBytes = device.sentBytes + device.rcvdBytes
          const percentage = (totalBytes / maxBytes) * 100

          return (
            <div key={device.ip} className="relative">
              {/* Background bar */}
              <div
                className="absolute inset-0 bg-cyber-purple/10 rounded-lg"
                style={{ width: `${percentage}%` }}
              />
              
              <div className="relative flex items-center justify-between p-3 rounded-lg border border-slate-700/50 hover:border-cyber-purple/30 transition-colors">
                <div className="flex items-center gap-3">
                  <span className={clsx(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold',
                    index === 0 ? 'bg-cyber-yellow text-navy-900' :
                    index === 1 ? 'bg-slate-400 text-navy-900' :
                    index === 2 ? 'bg-amber-600 text-navy-900' :
                    'bg-slate-700 text-slate-300'
                  )}>
                    {index + 1}
                  </span>
                  <div>
                    <p className="font-mono text-sm text-white">{device.hostname || device.ip}</p>
                    {device.hostname && (
                      <p className="text-xs text-slate-500">{device.ip}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4 text-right">
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="flex items-center gap-1 justify-end">
                        <ArrowDown className="w-3 h-3 text-cyber-green" />
                        <span className="text-xs text-cyber-green">{formatBytes(device.rcvdBytes)}</span>
                      </div>
                      <div className="flex items-center gap-1 justify-end">
                        <ArrowUp className="w-3 h-3 text-cyber-cyan" />
                        <span className="text-xs text-cyber-cyan">{formatBytes(device.sentBytes)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="min-w-[70px] text-right">
                    <p className="font-mono text-sm text-white">{formatBytes(totalBytes)}</p>
                    <p className="text-xs text-slate-500">{device.sessions} sessions</p>
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

