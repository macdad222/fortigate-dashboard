// MCP Client helper for communicating with the FortiGate MCP server
// In production, this would use the MCP SDK. For the dashboard,
// we'll create a REST wrapper that the Next.js API routes can use.

import type {
  SystemStatus,
  InterfaceStats,
  SDWanHealth,
  WifiClient,
  SwitchClient,
  TrafficHistory
} from './types';

const MCP_SERVER_URL = process.env.MCP_SERVER_URL || 'http://localhost:3001';

interface MCPResponse<T> {
  data: T;
  error?: string;
}

async function callMCPTool<T>(toolName: string, args: Record<string, unknown> = {}): Promise<MCPResponse<T>> {
  try {
    const response = await fetch(`${MCP_SERVER_URL}/api/tool/${toolName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });

    if (!response.ok) {
      throw new Error(`MCP request failed: ${response.statusText}`);
    }

    const data = await response.json();
    return { data };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { data: null as unknown as T, error: message };
  }
}

export async function getSystemStatus(): Promise<MCPResponse<SystemStatus>> {
  return callMCPTool<SystemStatus>('get_system_status');
}

export async function getInterfaceStats(interfaceName?: string): Promise<MCPResponse<InterfaceStats[]>> {
  return callMCPTool<InterfaceStats[]>('get_interface_stats', 
    interfaceName ? { interface_name: interfaceName } : {}
  );
}

export async function getSDWanHealth(): Promise<MCPResponse<SDWanHealth[]>> {
  return callMCPTool<SDWanHealth[]>('get_sdwan_health');
}

export async function getWifiClients(ssid?: string): Promise<MCPResponse<WifiClient[]>> {
  return callMCPTool<WifiClient[]>('get_wifi_clients',
    ssid ? { ssid } : {}
  );
}

export async function getSwitchClients(switchName?: string): Promise<MCPResponse<SwitchClient[]>> {
  return callMCPTool<SwitchClient[]>('get_switch_clients',
    switchName ? { switch_name: switchName } : {}
  );
}

export async function getTrafficStats(interfaceName?: string): Promise<MCPResponse<TrafficHistory[]>> {
  return callMCPTool<TrafficHistory[]>('get_traffic_stats',
    interfaceName ? { interface_name: interfaceName } : {}
  );
}

export async function testConnection(): Promise<MCPResponse<{ connected: boolean; host: string }>> {
  return callMCPTool<{ connected: boolean; host: string }>('test_connection');
}

// Fetch all dashboard data in parallel
export async function fetchAllDashboardData() {
  const [system, interfaces, sdwan, wifiClients, switchClients] = await Promise.all([
    getSystemStatus(),
    getInterfaceStats(),
    getSDWanHealth(),
    getWifiClients(),
    getSwitchClients(),
  ]);

  return {
    system: system.error ? null : system.data,
    interfaces: interfaces.error ? [] : interfaces.data,
    sdwan: sdwan.error ? [] : sdwan.data,
    wifiClients: wifiClients.error ? [] : wifiClients.data,
    switchClients: switchClients.error ? [] : switchClients.data,
    errors: [system.error, interfaces.error, sdwan.error, wifiClients.error, switchClients.error].filter(Boolean),
  };
}

