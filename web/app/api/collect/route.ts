import { NextResponse } from 'next/server'
import {
  insertBandwidthRecord,
  insertSDWanRecord,
  insertClientCount,
  cleanupOldData,
  getPreviousBandwidthRecord,
} from '@/lib/db'
import { getAllSettings } from '@/lib/settings'

// Get FortiGate credentials from settings (with fallback to env vars)
function getFortiGateConfig() {
  try {
    const settings = getAllSettings()
    return {
      host: settings.fortigateHost || process.env.FORTIGATE_HOST || 'localhost',
      apiKey: settings.fortigateApiKey || process.env.FORTIGATE_API_KEY || '',
    }
  } catch {
    return {
      host: process.env.FORTIGATE_HOST || 'localhost',
      apiKey: process.env.FORTIGATE_API_KEY || '',
    }
  }
}

// Friendly names for SD-WAN interfaces
const INTERFACE_NAMES: Record<string, string> = {
  'wan1': 'FiberInternet',
  'a': 'SpectrumInternet',
  'port1': 'Starlink',
}

async function fortigateAPI(endpoint: string) {
  const { host, apiKey } = getFortiGateConfig()
  const url = `https://${host}${endpoint}`
  
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 30000) // 30 second timeout
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    })
    
    clearTimeout(timeoutId)

    if (!response.ok) {
      console.log(`FortiGate API ${endpoint} returned ${response.status}`)
      return null
    }

    return await response.json()
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.error(`FortiGate API ${endpoint} timed out`)
    } else {
      console.error(`Error calling FortiGate API ${endpoint}:`, error.message || error)
    }
    return null
  }
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('Authorization')
  const expectedKey = process.env.COLLECTOR_SECRET_KEY
  
  if (expectedKey && authHeader !== `Bearer ${expectedKey}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const results = {
      bandwidth: 0,
      sdwan: 0,
      clients: 0,
      errors: [] as string[],
    }

    // Collect interface/bandwidth data
    const interfacesRes = await fortigateAPI('/api/v2/monitor/system/interface')
    const ifaceData = interfacesRes?.results || interfacesRes
    
    if (ifaceData && typeof ifaceData === 'object') {
      const entries = Array.isArray(ifaceData) 
        ? ifaceData.map((i: any) => [i.name || i.interface, i])
        : Object.entries(ifaceData)
      
      for (const [name, iface] of entries as [string, any][]) {
        // Handle link as boolean (true) or string ('up')
        const link = iface.link
        const isUp = link === true || link === 'up' || link === 1
        const txBytes = iface.tx_bytes || 0
        const rxBytes = iface.rx_bytes || 0
        
        if (isUp && (txBytes > 0 || rxBytes > 0)) {
          // Use friendly name if available
          const displayName = INTERFACE_NAMES[name] || name
          
          // Calculate rate based on difference from previous sample
          let rxRate = 0
          let txRate = 0
          
          try {
            const prevRecord = getPreviousBandwidthRecord(displayName)
            if (prevRecord) {
              const prevTime = new Date(prevRecord.timestamp).getTime()
              const nowTime = Date.now()
              const timeDiffSeconds = (nowTime - prevTime) / 1000
              
              // Only calculate rate if time difference is reasonable (1-300 seconds)
              if (timeDiffSeconds > 1 && timeDiffSeconds < 300) {
                const rxDiff = rxBytes - prevRecord.rx_bytes
                const txDiff = txBytes - prevRecord.tx_bytes
                
                // Only use positive diffs (counters can reset)
                if (rxDiff >= 0) {
                  rxRate = rxDiff / timeDiffSeconds
                }
                if (txDiff >= 0) {
                  txRate = txDiff / timeDiffSeconds
                }
              }
            }
          } catch (e) {
            // Ignore errors getting previous record, just use 0 rate
          }
          
          try {
            insertBandwidthRecord(
              displayName,
              rxBytes,
              txBytes,
              rxRate,
              txRate
            )
            results.bandwidth++
          } catch (e) {
            results.errors.push(`Bandwidth insert error for ${displayName}: ${e}`)
          }
        }
      }
    }

    // Collect SD-WAN health data - FortiOS 7.x format
    // Response: { results: { "HEALTH_CHECK_NAME": { "interface1": {...}, "interface2": {...} } } }
    const sdwanRes = await fortigateAPI('/api/v2/monitor/virtual-wan/health-check')
    const sdwanData = sdwanRes?.results
    
    if (sdwanData && typeof sdwanData === 'object') {
      // Iterate over health check names (e.g., "FIND_BEST_PATH")
      for (const [healthCheckName, interfaces] of Object.entries(sdwanData)) {
        if (interfaces && typeof interfaces === 'object') {
          // Iterate over interfaces within this health check
          for (const [ifaceName, metrics] of Object.entries(interfaces as Record<string, any>)) {
            // Use friendly name if available
            const displayName = INTERFACE_NAMES[ifaceName] || ifaceName
            try {
              insertSDWanRecord(
                displayName,
                metrics.latency || 0,
                metrics.jitter || 0,
                metrics.packet_loss || 0,
                metrics.status || 'unknown'
              )
              results.sdwan++
            } catch (e) {
              results.errors.push(`SD-WAN insert error: ${e}`)
            }
          }
        }
      }
    }

    // Collect client counts
    let wifiCount = 0
    let switchCount = 0

    const wifiRes = await fortigateAPI('/api/v2/monitor/wifi/client')
    const wifiData = wifiRes?.results || wifiRes
    if (wifiData && Array.isArray(wifiData)) {
      wifiCount = wifiData.length
    }

    // FortiSwitch - correct endpoint with /status suffix
    const switchRes = await fortigateAPI('/api/v2/monitor/switch-controller/managed-switch/status')
    const switchData = switchRes?.results
    
    if (switchData && Array.isArray(switchData)) {
      for (const sw of switchData) {
        const ports = sw.ports || []
        if (Array.isArray(ports)) {
          for (const port of ports) {
            // Count active ports that aren't FortiLink/ISL connections
            const isUp = port.status === 'up'
            const isFortilink = port.fortilink_port === true
            const isISL = port.isl_peer_device_name && port.isl_peer_device_name !== ''
            
            if (isUp && !isFortilink && !isISL) {
              switchCount++
            }
          }
        }
      }
    }

    try {
      insertClientCount(wifiCount, switchCount)
      results.clients = 1
    } catch (e) {
      results.errors.push(`Client count insert error: ${e}`)
    }

    // Cleanup old data occasionally
    if (Math.random() < 0.01) {
      try {
        cleanupOldData()
      } catch (e) {
        results.errors.push(`Cleanup error: ${e}`)
      }
    }

    return NextResponse.json({
      success: true,
      collected: {
        bandwidth_records: results.bandwidth,
        sdwan_records: results.sdwan,
        client_records: results.clients,
      },
      errors: results.errors.length > 0 ? results.errors : undefined,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Collection error:', error)
    return NextResponse.json(
      { error: 'Collection failed', details: String(error) },
      { status: 500 }
    )
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    message: 'Data collector endpoint. POST to collect metrics.',
  })
}
