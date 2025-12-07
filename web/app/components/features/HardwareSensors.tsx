'use client'

/**
 * MODULAR FEATURE: Hardware Sensors
 * 
 * Shows CPU temperature, fan speeds, and power supply status.
 * Useful for monitoring hardware health on the FortiGate.
 * 
 * TO REMOVE THIS FEATURE:
 * 1. Delete this file
 * 2. Remove hardwareStatus from DashboardData in types.ts
 * 3. Remove sensorRes API call in api/fortigate/route.ts
 * 4. Remove <HardwareSensors> from page.tsx
 */

import { Thermometer, Fan, Zap, AlertTriangle, CheckCircle } from 'lucide-react'
import type { HardwareStatus } from '@/lib/types'

interface HardwareSensorsProps {
  hardware: HardwareStatus
}

export function HardwareSensors({ hardware }: HardwareSensorsProps) {
  const { sensors, fanSpeeds, powerSupplies } = hardware

  // Filter to show only temperature sensors
  const tempSensors = sensors.filter(s => s.unit === '°C')
  const voltageSensors = sensors.filter(s => s.unit === 'V')

  const hasData = tempSensors.length > 0 || fanSpeeds.length > 0 || powerSupplies.length > 0

  if (!hasData) {
    return (
      <div className="card-glow p-6">
        <div className="flex items-center gap-3 mb-4">
          <Thermometer className="w-5 h-5 text-orange-400" />
          <h3 className="text-lg font-semibold text-white">Hardware Status</h3>
        </div>
        <p className="text-slate-400 text-sm">No hardware sensor data available</p>
      </div>
    )
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'critical':
        return 'text-red-500'
      case 'warning':
        return 'text-yellow-500'
      case 'normal':
        return 'text-cyber-green'
      default:
        return 'text-slate-400'
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'critical':
      case 'warning':
        return <AlertTriangle className="w-4 h-4" />
      case 'normal':
        return <CheckCircle className="w-4 h-4" />
      default:
        return null
    }
  }

  const getTempColor = (temp: number, threshold?: { warning?: number; critical?: number }) => {
    if (threshold?.critical && temp >= threshold.critical) return 'text-red-500'
    if (threshold?.warning && temp >= threshold.warning) return 'text-yellow-500'
    if (temp > 70) return 'text-orange-400'
    if (temp > 50) return 'text-yellow-400'
    return 'text-cyber-green'
  }

  const getTempBar = (temp: number, max: number = 100) => {
    const percentage = Math.min((temp / max) * 100, 100)
    let bgColor = 'bg-cyber-green'
    if (temp > 70) bgColor = 'bg-red-500'
    else if (temp > 50) bgColor = 'bg-yellow-500'
    
    return (
      <div className="w-full h-2 bg-navy-700 rounded-full overflow-hidden">
        <div 
          className={`h-full ${bgColor} transition-all duration-500`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    )
  }

  return (
    <div className="card-glow p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <Thermometer className="w-5 h-5 text-orange-400" />
          <h3 className="text-lg font-semibold text-white">Hardware Status</h3>
        </div>
      </div>

      <div className="space-y-4">
        {/* Temperature Sensors */}
        {tempSensors.length > 0 && (
          <div>
            <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
              Temperature
            </h4>
            <div className="space-y-3">
              {tempSensors.map((sensor, idx) => (
                <div key={`temp-${idx}`} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">{sensor.name}</span>
                    <div className="flex items-center gap-2">
                      <span className={`text-lg font-bold ${getTempColor(sensor.value, sensor.threshold)}`}>
                        {sensor.value}°C
                      </span>
                      <span className={getStatusColor(sensor.status)}>
                        {getStatusIcon(sensor.status)}
                      </span>
                    </div>
                  </div>
                  {getTempBar(sensor.value)}
                  {sensor.threshold && (
                    <div className="flex justify-end gap-3 text-xs text-slate-500">
                      {sensor.threshold.warning && <span>Warn: {sensor.threshold.warning}°C</span>}
                      {sensor.threshold.critical && <span>Crit: {sensor.threshold.critical}°C</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Fan Speeds */}
        {fanSpeeds.length > 0 && (
          <div>
            <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
              Fan Speeds
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {fanSpeeds.map((fan, idx) => (
                <div 
                  key={`fan-${idx}`}
                  className="flex items-center gap-2 p-2 rounded bg-navy-800/50"
                >
                  <Fan className={`w-4 h-4 ${fan.status === 'normal' ? 'text-cyber-cyan animate-spin' : 'text-yellow-500'}`} 
                    style={{ animationDuration: '2s' }}
                  />
                  <div className="flex-1">
                    <p className="text-xs text-slate-400">{fan.name}</p>
                    <p className={`text-sm font-medium ${fan.status === 'normal' ? 'text-white' : 'text-yellow-500'}`}>
                      {fan.rpm} RPM
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Power Supplies */}
        {powerSupplies.length > 0 && (
          <div>
            <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
              Power Supply
            </h4>
            <div className="flex items-center gap-2">
              {powerSupplies.map((psu, idx) => (
                <div 
                  key={`psu-${idx}`}
                  className="flex items-center gap-2 p-2 rounded bg-navy-800/50 flex-1"
                >
                  <Zap className={`w-4 h-4 ${psu.status === 'normal' ? 'text-cyber-green' : 'text-yellow-500'}`} />
                  <div>
                    <p className="text-xs text-slate-400">{psu.name}</p>
                    <p className={`text-sm font-medium ${psu.status === 'normal' ? 'text-cyber-green' : 'text-yellow-500'}`}>
                      {psu.status === 'normal' ? 'OK' : psu.status}
                      {psu.watts && ` (${psu.watts}W)`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Voltage Sensors (if any) */}
        {voltageSensors.length > 0 && (
          <div>
            <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
              Voltage Rails
            </h4>
            <div className="grid grid-cols-3 gap-2">
              {voltageSensors.slice(0, 6).map((sensor, idx) => (
                <div 
                  key={`volt-${idx}`}
                  className="p-2 rounded bg-navy-800/50 text-center"
                >
                  <p className="text-xs text-slate-400">{sensor.name}</p>
                  <p className={`text-sm font-medium ${getStatusColor(sensor.status)}`}>
                    {sensor.value.toFixed(2)}V
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

