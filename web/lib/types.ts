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
  rx_bytes: number | null;
  tx_bytes: number | null;
  rx_rate: number | null;
  tx_rate: number | null;
}

export interface SDWanRecord {
  id: number;
  timestamp: string;
  interface: string;
  latency: number | null;
  jitter: number | null;
  packet_loss: number | null;
  status: string;
}

export interface ClientCountRecord {
  id: number;
  timestamp: string;
  wifi_clients: number | null;
  switch_clients: number | null;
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
export type SourceStatus = { ok: boolean; lastSuccess: string | null }
export interface Throughput {
  timestamp: string;
  links: { name: string; seconds: number; downloadBps: number; uploadBps: number }[];
  missing: string[];
  downloadBps: number;
  uploadBps: number;
}

export interface DashboardData {
  collectedAt?: string;
  sources?: Record<string, SourceStatus>;
  demo?: boolean;
  throughput?: Throughput | null;
  activity?: ThreatReport;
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
  window?: { start: string; end: string; range: TimeRange };
  bandwidthChart?: ReturnType<typeof import('./metrics/bandwidth').bandwidthChart>;
  bandwidth: BandwidthRecord[];
  sdwan: SDWanRecord[];
  clients: ClientCountRecord[];
}

// Time range options
export type TimeRange = '1h' | '6h' | '24h' | '7d' | '30d' | '90d';

export const TIME_RANGES: TimeRange[] = ['1h', '6h', '24h', '7d', '30d', '90d'];

// ============================================
// Historical analytics (DuckDB-backed /api/analytics)
// ============================================

export type AnalyticsReportName = 'wan-sla' | 'top-devices' | 'top-apps' | 'new-devices' | 'threats' | 'system';

export const ANALYTICS_REPORTS: AnalyticsReportName[] = ['wan-sla', 'top-devices', 'top-apps', 'new-devices', 'threats', 'system'];

export interface WanSlaRow {
  interface: string;
  healthCheck: string;
  healthyMinutes: number;
  degradedMinutes: number;
  downMinutes: number;
  unknownMinutes: number;
  coveragePct: number;
  samples: number;
  uptimePct: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  avgJitterMs: number | null;
  avgPacketLossPct: number | null;
  maxPacketLossPct: number | null;
  outOfSlaPct: number | null;
  outOfSlaMinutes: number;
  downloadBytes: number | null;
  uploadBytes: number | null;
}

// FortiView reports bytes of the sessions active at each poll, so volumes are
// averages per poll rather than totals transferred
export interface HistoricalDeviceRow {
  ip: string;
  hostname: string | null;
  mac: string | null;
  presencePct: number;
  avgSentBytes: number;
  avgRcvdBytes: number;
  peakBytes: number;
  avgSessions: number;
  lastSeen: string;
}

export interface HistoricalAppRow {
  id: number;
  name: string;
  category: string | null;
  presencePct: number;
  avgSentBytes: number;
  avgRcvdBytes: number;
  peakBytes: number;
  avgSessions: number;
}

export interface NewDeviceRow {
  deviceKey: string;
  mac: string | null;
  source: string;
  ip: string | null;
  hostname: string | null;
  ssid: string | null;
  switchName: string | null;
  port: string | null;
  firstSeen: string;
  lastSeen: string;
}

export interface SecurityEventRow {
  timestamp: string;
  type: string;
  severity: string;
  srcIp: string | null;
  dstIp: string | null;
  action: string | null;
  message: string | null;
  url: string | null;
  category: string | null;
}

export interface ThreatReport {
  start?: string;
  end?: string;
  counts: { blocked: number; detected: number; malwareBlocked: number; sitesBlocked: number };
  coverage: string;
  totals: { type: string; severity: string; count: number }[];
  timeline: { timestamp: string; critical: number; high: number; medium: number; low: number; info: number }[];
  recent: SecurityEventRow[];
}

export interface SystemReport {
  summary: {
    avgCpu: number | null;
    maxCpu: number | null;
    avgMemory: number | null;
    maxMemory: number | null;
    avgSessions: number | null;
    maxSessions: number | null;
  };
  temperatures: { sensor: string; avg: number; max: number }[];
  timeline: { timestamp: string; cpu: number | null; memory: number | null; sessions: number | null }[];
}

export interface AnalyticsReportData {
  'wan-sla': WanSlaRow[];
  'top-devices': HistoricalDeviceRow[];
  'top-apps': HistoricalAppRow[];
  'new-devices': NewDeviceRow[];
  threats: ThreatReport;
  system: SystemReport;
}

export interface AnalyticsResponse<R extends AnalyticsReportName = AnalyticsReportName> {
  report: R;
  range: TimeRange;
  start: string;
  end: string;
  coverage: string;
  generatedAt: string;
  data: AnalyticsReportData[R];
}

