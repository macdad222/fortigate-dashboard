// FortiGate data types

export interface SystemStatus {
  hostname: string;
  serial: string;
  version: string;
  build: number;
  uptime: number;
  cpu_usage: number;
  memory_usage: number;
  disk_usage: number;
}

export interface InterfaceStats {
  name: string;
  ip: string;
  status: string;
  link: string | boolean;
  speed: number;
  duplex: string;
  tx_bytes: number;
  rx_bytes: number;
  tx_packets: number;
  rx_packets: number;
  tx_errors: number;
  rx_errors: number;
}

export interface SDWanHealth {
  name: string;
  interface: string;
  status: string;
  latency: number;
  jitter: number;
  packet_loss: number;
  sla_targets_met: string[];
}

export interface WifiClient {
  mac: string;
  ip: string;
  hostname: string;
  ssid: string;
  vap_name: string;
  signal: number;
  noise: number;
  snr: number;
  channel: number;
  bandwidth_tx: number;
  bandwidth_rx: number;
  connected_time: number;
}

export interface SwitchClient {
  mac: string;
  ip: string;
  hostname: string;
  switch_name: string;
  port: string;
  vlan: string | number;
  status: string;
}

export interface TrafficHistory {
  interface: string;
  timestamp: number;
  tx_bytes: number;
  rx_bytes: number;
  tx_rate: number;
  rx_rate: number;
}

// Database record types
export interface BandwidthRecord {
  id: number;
  timestamp: string;
  interface: string;
  rx_bytes: number;
  tx_bytes: number;
  rx_rate: number;
  tx_rate: number;
}

export interface SDWanRecord {
  id: number;
  timestamp: string;
  interface: string;
  latency: number;
  jitter: number;
  packet_loss: number;
  status: string;
}

export interface ClientCountRecord {
  id: number;
  timestamp: string;
  wifi_clients: number;
  switch_clients: number;
}

// Top device by bandwidth
export interface TopDevice {
  ip: string;
  mac?: string;
  hostname?: string;
  sentBytes: number;
  rcvdBytes: number;
  sessions: number;
  txBandwidth: number;
  rxBandwidth: number;
}

// Security statistics
export interface SecurityStats {
  ipsEnabled: boolean;
  avEnabled: boolean;
  webFilterEnabled: boolean;
  appControlEnabled: boolean;
  threatsBlocked: number;
  intrusionsDetected: number;
  malwareBlocked: number;
  sitesBlocked: number;
}

// Threat event
export interface ThreatEvent {
  timestamp: string;
  type: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  srcIp: string;
  dstIp: string;
  action: string;
  details?: string;
}

// Top application by bandwidth
export interface TopApplication {
  id: number;
  name: string;
  category?: string;
  sentBytes: number;
  rcvdBytes: number;
  sessions: number;
}

// ============================================
// MODULAR FEATURES - Can be removed individually
// ============================================

// Feature 1: DHCP Leases (for hostname resolution)
export interface DHCPLease {
  ip: string;
  mac: string;
  hostname: string;
  interface: string;
  expiry: number;
  status: 'reserved' | 'leased' | 'expired';
}

// Feature 2: Security Logs (IPS/AV/WebFilter threats)
export interface SecurityLogEntry {
  timestamp: string;
  type: 'ips' | 'virus' | 'webfilter' | 'appctrl';
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  srcIp: string;
  dstIp: string;
  srcPort?: number;
  dstPort?: number;
  action: string;
  message: string;
  user?: string;
  hostname?: string;
  url?: string;
  category?: string;
  attack?: string;
  virus?: string;
}

// Feature 3: VPN Status (IPsec + SSL VPN)
export interface IPSecTunnel {
  name: string;
  phase1Status: 'up' | 'down';
  phase2Status: 'up' | 'down';
  remoteGateway: string;
  inboundBytes: number;
  outboundBytes: number;
  uptime: number;
}

export interface SSLVPNUser {
  username: string;
  srcIp: string;
  assignedIp: string;
  loginTime: number;
  duration: number;
  bytesIn: number;
  bytesOut: number;
}

export interface VPNStatus {
  ipsecTunnels: IPSecTunnel[];
  sslvpnUsers: SSLVPNUser[];
  sslvpnStats: {
    activeUsers: number;
    maxUsers: number;
    activeTunnels: number;
  };
}

// Feature 4: Active Sessions Summary
export interface SessionsSummary {
  totalSessions: number;
  activeConnections: number;
  tcpSessions: number;
  udpSessions: number;
  icmpSessions: number;
  topPolicies: {
    policyId: number;
    policyName: string;
    hitCount: number;
    bytes: number;
  }[];
}

// Feature 5: Hardware Sensors
export interface HardwareSensor {
  name: string;
  value: number;
  unit: string;
  status: 'normal' | 'warning' | 'critical' | 'unknown';
  threshold?: {
    warning?: number;
    critical?: number;
  };
}

export interface HardwareStatus {
  sensors: HardwareSensor[];
  fanSpeeds: { name: string; rpm: number; status: string }[];
  powerSupplies: { name: string; status: string; watts?: number }[];
}

// ============================================
// END MODULAR FEATURES
// ============================================

// Dashboard data types
export interface DashboardData {
  system: SystemStatus | null;
  interfaces: InterfaceStats[];
  sdwan: SDWanHealth[];
  wifiClients: WifiClient[];
  switchClients: SwitchClient[];
  topDevices: TopDevice[];
  topApplications: TopApplication[];
  security: SecurityStats | null;
  recentThreats: ThreatEvent[];
  // MODULAR FEATURES - Remove these lines to disable features
  dhcpLeases?: DHCPLease[];
  securityLogs?: SecurityLogEntry[];
  vpnStatus?: VPNStatus;
  sessionsSummary?: SessionsSummary;
  hardwareStatus?: HardwareStatus;
}

export interface TrendData {
  bandwidth: BandwidthRecord[];
  sdwan: SDWanRecord[];
  clients: ClientCountRecord[];
}

// Time range options
export type TimeRange = '1h' | '6h' | '24h' | '7d' | '30d';

