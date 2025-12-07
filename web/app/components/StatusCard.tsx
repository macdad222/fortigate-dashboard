'use client'

import { LucideIcon } from 'lucide-react'
import clsx from 'clsx'

interface StatusCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  status?: 'success' | 'warning' | 'danger' | 'info'
  trend?: {
    value: number
    label: string
  }
}

export function StatusCard({ title, value, subtitle, icon: Icon, status = 'info', trend }: StatusCardProps) {
  const statusColors = {
    success: 'text-cyber-green border-cyber-green/30',
    warning: 'text-cyber-yellow border-cyber-yellow/30',
    danger: 'text-cyber-red border-cyber-red/30',
    info: 'text-cyber-cyan border-cyber-cyan/30',
  }

  const iconBgColors = {
    success: 'bg-cyber-green/10',
    warning: 'bg-cyber-yellow/10',
    danger: 'bg-cyber-red/10',
    info: 'bg-cyber-cyan/10',
  }

  return (
    <div className={clsx(
      'card-glow p-5 transition-all duration-300',
      'hover:scale-[1.02] hover:border-opacity-50'
    )}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm text-slate-400 font-medium uppercase tracking-wide">{title}</p>
          <p className={clsx(
            'text-3xl font-mono font-bold mt-2',
            statusColors[status].split(' ')[0]
          )}>
            {value}
          </p>
          {subtitle && (
            <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
          )}
          {trend && (
            <div className={clsx(
              'flex items-center gap-1 mt-2 text-xs font-medium',
              trend.value >= 0 ? 'text-cyber-green' : 'text-cyber-red'
            )}>
              <span>{trend.value >= 0 ? '↑' : '↓'}</span>
              <span>{Math.abs(trend.value)}%</span>
              <span className="text-slate-500">{trend.label}</span>
            </div>
          )}
        </div>
        <div className={clsx(
          'p-3 rounded-lg',
          iconBgColors[status]
        )}>
          <Icon className={clsx('w-6 h-6', statusColors[status].split(' ')[0])} />
        </div>
      </div>
    </div>
  )
}

