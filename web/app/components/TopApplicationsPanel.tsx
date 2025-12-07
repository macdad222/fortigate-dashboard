'use client'

import { Layers, ArrowDown, ArrowUp } from 'lucide-react'
import clsx from 'clsx'

export interface TopApplication {
  id: number
  name: string
  category?: string
  sentBytes: number
  rcvdBytes: number
  sessions: number
}

interface TopApplicationsPanelProps {
  applications: TopApplication[]
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

// App category colors
function getCategoryColor(category?: string): string {
  switch (category?.toLowerCase()) {
    case 'video/audio':
    case 'video':
    case 'audio':
      return 'from-purple-500 to-pink-500'
    case 'social':
    case 'social-media':
      return 'from-blue-500 to-cyan-500'
    case 'cloud':
    case 'cloud.it':
      return 'from-cyan-500 to-teal-500'
    case 'network-protocol':
    case 'network':
      return 'from-green-500 to-emerald-500'
    case 'business':
      return 'from-amber-500 to-orange-500'
    default:
      return 'from-slate-500 to-slate-600'
  }
}

export function TopApplicationsPanel({ applications }: TopApplicationsPanelProps) {
  if (!applications || applications.length === 0) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Layers className="w-5 h-5 text-cyber-cyan" />
          <h3 className="text-lg font-semibold text-white">Top Applications</h3>
        </div>
        <p className="text-slate-500 text-sm">No application data available</p>
      </div>
    )
  }

  // Sort by total bytes and take top 3
  const sortedApps = [...applications]
    .sort((a, b) => (b.sentBytes + b.rcvdBytes) - (a.sentBytes + a.rcvdBytes))
    .slice(0, 8)

  const maxBytes = sortedApps[0] ? sortedApps[0].sentBytes + sortedApps[0].rcvdBytes : 1

  return (
    <div className="card-glow p-6">
      <div className="flex items-center gap-3 mb-4">
        <Layers className="w-5 h-5 text-cyber-cyan" />
        <h3 className="text-lg font-semibold text-white">Top Applications</h3>
      </div>

      <div className="space-y-4">
        {sortedApps.map((app, index) => {
          const totalBytes = app.sentBytes + app.rcvdBytes
          const percentage = (totalBytes / maxBytes) * 100

          return (
            <div key={app.id || app.name} className="relative">
              {/* Background progress bar */}
              <div
                className={clsx(
                  'absolute inset-0 rounded-xl opacity-20 bg-gradient-to-r',
                  getCategoryColor(app.category)
                )}
                style={{ width: `${percentage}%` }}
              />

              <div className="relative p-4 rounded-xl border border-slate-700/50 hover:border-cyber-cyan/30 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className={clsx(
                      'w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold bg-gradient-to-br',
                      getCategoryColor(app.category)
                    )}>
                      {index + 1}
                    </span>
                    <div>
                      <p className="font-medium text-white">{app.name}</p>
                      {app.category && (
                        <p className="text-xs text-slate-500">{app.category}</p>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-lg font-bold text-white">
                      {formatBytes(totalBytes)}
                    </p>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="flex items-center gap-1 text-cyber-green">
                        <ArrowDown className="w-3 h-3" />
                        {formatBytes(app.rcvdBytes)}
                      </span>
                      <span className="flex items-center gap-1 text-cyber-cyan">
                        <ArrowUp className="w-3 h-3" />
                        {formatBytes(app.sentBytes)}
                      </span>
                    </div>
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

