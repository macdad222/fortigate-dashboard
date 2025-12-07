import axios, { AxiosInstance } from 'axios';
import https from 'https';

export interface FortiGateConfig {
  host: string;
  apiKey: string;
  verifySsl: boolean;
}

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
  link: string;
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
  vlan: number;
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

export class FortiGateClient {
  private client: AxiosInstance;
  private config: FortiGateConfig;

  constructor(config: FortiGateConfig) {
    this.config = config;
    
    const httpsAgent = new https.Agent({
      rejectUnauthorized: config.verifySsl
    });

    this.client = axios.create({
      baseURL: `https://${config.host}`,
      headers: {
        'Authorization': `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json'
      },
      httpsAgent,
      timeout: 30000
    });
  }

  async getSystemStatus(): Promise<SystemStatus> {
    try {
      const response = await this.client.get('/api/v2/monitor/system/status');
      const data = response.data.results;
      
      // Also get resource usage
      const resourceResponse = await this.client.get('/api/v2/monitor/system/resource/usage');
      const resource = resourceResponse.data.results;

      return {
        hostname: data.hostname || 'Unknown',
        serial: data.serial || 'Unknown',
        version: data.version || 'Unknown',
        build: data.build || 0,
        uptime: data.uptime || 0,
        cpu_usage: resource?.cpu?.[0]?.current || 0,
        memory_usage: resource?.mem?.current || 0,
        disk_usage: resource?.disk?.[0]?.current || 0
      };
    } catch (error) {
      console.error('Error fetching system status:', error);
      throw error;
    }
  }

  async getInterfaceStats(): Promise<InterfaceStats[]> {
    try {
      const response = await this.client.get('/api/v2/monitor/system/interface');
      const interfaces = response.data.results;

      return Object.entries(interfaces).map(([name, iface]: [string, any]) => ({
        name,
        ip: iface.ip || '',
        status: iface.status || 'unknown',
        link: iface.link || 'down',
        speed: iface.speed || 0,
        duplex: iface.duplex || 'unknown',
        tx_bytes: iface.tx_bytes || 0,
        rx_bytes: iface.rx_bytes || 0,
        tx_packets: iface.tx_packets || 0,
        rx_packets: iface.rx_packets || 0,
        tx_errors: iface.tx_errors || 0,
        rx_errors: iface.rx_errors || 0
      }));
    } catch (error) {
      console.error('Error fetching interface stats:', error);
      throw error;
    }
  }

  async getSDWanHealth(): Promise<SDWanHealth[]> {
    try {
      const response = await this.client.get('/api/v2/monitor/virtual-wan/health-check');
      const results = response.data.results || [];

      const healthData: SDWanHealth[] = [];
      
      for (const healthCheck of results) {
        const members = healthCheck.members || [];
        for (const member of members) {
          healthData.push({
            name: healthCheck.name || 'Unknown',
            interface: member.interface || 'Unknown',
            status: member.status || 'unknown',
            latency: member.latency || 0,
            jitter: member.jitter || 0,
            packet_loss: member.packet_loss || 0,
            sla_targets_met: member.sla_targets_met || []
          });
        }
      }

      return healthData;
    } catch (error) {
      console.error('Error fetching SD-WAN health:', error);
      throw error;
    }
  }

  async getWifiClients(): Promise<WifiClient[]> {
    try {
      const response = await this.client.get('/api/v2/monitor/wifi/client');
      const clients = response.data.results || [];

      return clients.map((client: any) => ({
        mac: client.mac || '',
        ip: client.ip || '',
        hostname: client.hostname || client.host || 'Unknown',
        ssid: client.ssid || '',
        vap_name: client.vap_name || '',
        signal: client.signal || 0,
        noise: client.noise || 0,
        snr: client.snr || 0,
        channel: client.channel || 0,
        bandwidth_tx: client.bandwidth_tx || 0,
        bandwidth_rx: client.bandwidth_rx || 0,
        connected_time: client.connected_time || 0
      }));
    } catch (error) {
      console.error('Error fetching WiFi clients:', error);
      throw error;
    }
  }

  async getSwitchClients(): Promise<SwitchClient[]> {
    try {
      // Get managed switches first
      const switchResponse = await this.client.get('/api/v2/monitor/switch-controller/managed-switch');
      const switches = switchResponse.data.results || [];

      const clients: SwitchClient[] = [];

      for (const sw of switches) {
        const ports = sw.ports || [];
        for (const port of ports) {
          if (port.mac_table) {
            for (const mac of port.mac_table) {
              clients.push({
                mac: mac.mac || '',
                ip: mac.ip || '',
                hostname: mac.hostname || 'Unknown',
                switch_name: sw.name || 'Unknown',
                port: port.port_name || port.name || '',
                vlan: mac.vlan || 0,
                status: port.link || 'unknown'
              });
            }
          }
        }
      }

      return clients;
    } catch (error) {
      console.error('Error fetching switch clients:', error);
      throw error;
    }
  }

  async getTrafficHistory(interfaceName?: string): Promise<TrafficHistory[]> {
    try {
      let url = '/api/v2/monitor/system/traffic-history/interface';
      if (interfaceName) {
        url += `?interface=${interfaceName}`;
      }
      
      const response = await this.client.get(url);
      const results = response.data.results || [];

      return results.map((entry: any) => ({
        interface: entry.interface || interfaceName || 'Unknown',
        timestamp: entry.timestamp || Date.now(),
        tx_bytes: entry.tx_bytes || 0,
        rx_bytes: entry.rx_bytes || 0,
        tx_rate: entry.tx_throughput || 0,
        rx_rate: entry.rx_throughput || 0
      }));
    } catch (error) {
      console.error('Error fetching traffic history:', error);
      throw error;
    }
  }

  // Test connection to FortiGate
  async testConnection(): Promise<boolean> {
    try {
      await this.client.get('/api/v2/monitor/system/status');
      return true;
    } catch (error) {
      return false;
    }
  }
}

