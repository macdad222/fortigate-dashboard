// Demo data for development/testing when FortiGate is not available
import type {
  SystemStatus,
  InterfaceStats,
  SDWanHealth,
  WifiClient,
  SwitchClient,
  BandwidthRecord,
  SDWanRecord,
  ClientCountRecord,
} from './types'

export const demoSystemStatus: SystemStatus = {
  hostname: 'FortiGate-Home',
  serial: 'FGT60F0000000000',
  version: '7.4.1',
  build: 2463,
  uptime: 1234567,
  cpu_usage: 23,
  memory_usage: 45,
  disk_usage: 32,
}

export const demoInterfaces: InterfaceStats[] = [
  {
    name: 'wan1',
    ip: '203.0.113.100',
    status: 'up',
    link: 'up',
    speed: 1000,
    duplex: 'full',
    tx_bytes: 1234567890,
    rx_bytes: 9876543210,
    tx_packets: 1234567,
    rx_packets: 9876543,
    tx_errors: 0,
    rx_errors: 0,
  },
  {
    name: 'wan2',
    ip: '198.51.100.50',
    status: 'up',
    link: 'up',
    speed: 500,
    duplex: 'full',
    tx_bytes: 567890123,
    rx_bytes: 3456789012,
    tx_packets: 567890,
    rx_packets: 3456789,
    tx_errors: 0,
    rx_errors: 0,
  },
  {
    name: 'internal',
    ip: '192.168.1.1',
    status: 'up',
    link: 'up',
    speed: 1000,
    duplex: 'full',
    tx_bytes: 5678901234,
    rx_bytes: 12345678901,
    tx_packets: 5678901,
    rx_packets: 12345678,
    tx_errors: 0,
    rx_errors: 0,
  },
  {
    name: 'dmz',
    ip: '10.10.10.1',
    status: 'up',
    link: 'up',
    speed: 1000,
    duplex: 'full',
    tx_bytes: 123456789,
    rx_bytes: 987654321,
    tx_packets: 123456,
    rx_packets: 987654,
    tx_errors: 0,
    rx_errors: 0,
  },
]

export const demoSDWanHealth: SDWanHealth[] = [
  {
    name: 'Default_Health_Check',
    interface: 'wan1',
    status: 'alive',
    latency: 12.5,
    jitter: 2.3,
    packet_loss: 0.0,
    sla_targets_met: ['latency', 'jitter', 'packet_loss'],
  },
  {
    name: 'Default_Health_Check',
    interface: 'wan2',
    status: 'alive',
    latency: 28.7,
    jitter: 5.1,
    packet_loss: 0.1,
    sla_targets_met: ['latency', 'jitter'],
  },
  {
    name: 'Google_DNS_Check',
    interface: 'wan1',
    status: 'alive',
    latency: 8.2,
    jitter: 1.5,
    packet_loss: 0.0,
    sla_targets_met: ['latency', 'jitter', 'packet_loss'],
  },
  {
    name: 'Google_DNS_Check',
    interface: 'wan2',
    status: 'alive',
    latency: 22.4,
    jitter: 4.2,
    packet_loss: 0.0,
    sla_targets_met: ['latency', 'jitter', 'packet_loss'],
  },
]

export const demoWifiClients: WifiClient[] = [
  {
    mac: 'AA:BB:CC:DD:EE:01',
    ip: '192.168.1.101',
    hostname: 'iPhone-John',
    ssid: 'HomeNetwork',
    vap_name: 'vap1',
    signal: -45,
    noise: -95,
    snr: 50,
    channel: 36,
    bandwidth_tx: 150000,
    bandwidth_rx: 450000,
    connected_time: 7200,
  },
  {
    mac: 'AA:BB:CC:DD:EE:02',
    ip: '192.168.1.102',
    hostname: 'MacBook-Pro',
    ssid: 'HomeNetwork',
    vap_name: 'vap1',
    signal: -52,
    noise: -95,
    snr: 43,
    channel: 36,
    bandwidth_tx: 250000,
    bandwidth_rx: 850000,
    connected_time: 14400,
  },
  {
    mac: 'AA:BB:CC:DD:EE:03',
    ip: '192.168.1.103',
    hostname: 'iPad-Kids',
    ssid: 'HomeNetwork',
    vap_name: 'vap1',
    signal: -61,
    noise: -95,
    snr: 34,
    channel: 36,
    bandwidth_tx: 100000,
    bandwidth_rx: 200000,
    connected_time: 3600,
  },
  {
    mac: 'AA:BB:CC:DD:EE:04',
    ip: '192.168.1.104',
    hostname: 'Samsung-TV',
    ssid: 'HomeNetwork',
    vap_name: 'vap1',
    signal: -58,
    noise: -95,
    snr: 37,
    channel: 36,
    bandwidth_tx: 50000,
    bandwidth_rx: 1500000,
    connected_time: 86400,
  },
  {
    mac: 'AA:BB:CC:DD:EE:05',
    ip: '192.168.1.105',
    hostname: 'Ring-Doorbell',
    ssid: 'IoT-Network',
    vap_name: 'vap2',
    signal: -72,
    noise: -95,
    snr: 23,
    channel: 6,
    bandwidth_tx: 10000,
    bandwidth_rx: 50000,
    connected_time: 259200,
  },
  {
    mac: 'AA:BB:CC:DD:EE:06',
    ip: '192.168.1.106',
    hostname: 'Nest-Thermostat',
    ssid: 'IoT-Network',
    vap_name: 'vap2',
    signal: -68,
    noise: -95,
    snr: 27,
    channel: 6,
    bandwidth_tx: 5000,
    bandwidth_rx: 8000,
    connected_time: 604800,
  },
]

export const demoSwitchClients: SwitchClient[] = [
  {
    mac: 'BB:CC:DD:EE:FF:01',
    ip: '192.168.1.201',
    hostname: 'Desktop-Office',
    switch_name: 'FortiSwitch-124E',
    port: 'port1',
    vlan: 10,
    status: 'up',
  },
  {
    mac: 'BB:CC:DD:EE:FF:02',
    ip: '192.168.1.202',
    hostname: 'NAS-Synology',
    switch_name: 'FortiSwitch-124E',
    port: 'port2',
    vlan: 10,
    status: 'up',
  },
  {
    mac: 'BB:CC:DD:EE:FF:03',
    ip: '192.168.1.203',
    hostname: 'Gaming-PC',
    switch_name: 'FortiSwitch-124E',
    port: 'port3',
    vlan: 10,
    status: 'up',
  },
  {
    mac: 'BB:CC:DD:EE:FF:04',
    ip: '192.168.1.204',
    hostname: 'Printer-HP',
    switch_name: 'FortiSwitch-124E',
    port: 'port4',
    vlan: 20,
    status: 'up',
  },
  {
    mac: 'BB:CC:DD:EE:FF:05',
    ip: '192.168.1.205',
    hostname: 'Security-Camera-1',
    switch_name: 'FortiSwitch-124E',
    port: 'port5',
    vlan: 30,
    status: 'up',
  },
]

// Generate historical data for charts
function generateTimestamps(hours: number, intervalMinutes: number): string[] {
  const timestamps: string[] = []
  const now = new Date()
  const totalPoints = (hours * 60) / intervalMinutes
  
  for (let i = totalPoints; i >= 0; i--) {
    const time = new Date(now.getTime() - i * intervalMinutes * 60 * 1000)
    timestamps.push(time.toISOString())
  }
  
  return timestamps
}

export function generateDemoBandwidthHistory(): BandwidthRecord[] {
  const timestamps = generateTimestamps(24, 5) // 24 hours, 5-minute intervals
  const records: BandwidthRecord[] = []
  
  const interfaces = ['wan1', 'wan2']
  
  for (const iface of interfaces) {
    const baseRx = iface === 'wan1' ? 50000000 : 20000000 // Base rates in bytes/sec
    const baseTx = iface === 'wan1' ? 10000000 : 5000000
    
    timestamps.forEach((ts, i) => {
      // Add some variation based on time of day
      const hour = new Date(ts).getHours()
      const activityMultiplier = hour >= 18 && hour <= 23 ? 1.5 : hour >= 8 && hour <= 17 ? 1.2 : 0.3
      const randomVariation = 0.8 + Math.random() * 0.4
      
      records.push({
        id: i,
        timestamp: ts,
        interface: iface,
        rx_bytes: Math.floor(baseRx * activityMultiplier * randomVariation * 300), // 5 min worth
        tx_bytes: Math.floor(baseTx * activityMultiplier * randomVariation * 300),
        rx_rate: Math.floor(baseRx * activityMultiplier * randomVariation),
        tx_rate: Math.floor(baseTx * activityMultiplier * randomVariation),
      })
    })
  }
  
  return records
}

export function generateDemoSDWanHistory(): SDWanRecord[] {
  const timestamps = generateTimestamps(24, 5)
  const records: SDWanRecord[] = []
  
  const interfaces = ['wan1', 'wan2']
  
  for (const iface of interfaces) {
    const baseLatency = iface === 'wan1' ? 12 : 25
    const baseJitter = iface === 'wan1' ? 2 : 5
    
    timestamps.forEach((ts, i) => {
      const variation = 0.9 + Math.random() * 0.2
      
      records.push({
        id: i,
        timestamp: ts,
        interface: iface,
        latency: baseLatency * variation,
        jitter: baseJitter * variation,
        packet_loss: Math.random() < 0.05 ? Math.random() * 0.5 : 0,
        status: 'alive',
      })
    })
  }
  
  return records
}

export function generateDemoClientHistory(): ClientCountRecord[] {
  const timestamps = generateTimestamps(24, 5)
  
  return timestamps.map((ts, i) => {
    const hour = new Date(ts).getHours()
    const baseWifi = hour >= 18 && hour <= 23 ? 8 : hour >= 8 && hour <= 17 ? 4 : 2
    const baseSwitch = 5 // More stable
    
    return {
      id: i,
      timestamp: ts,
      wifi_clients: baseWifi + Math.floor(Math.random() * 3),
      switch_clients: baseSwitch + Math.floor(Math.random() * 2),
    }
  })
}

