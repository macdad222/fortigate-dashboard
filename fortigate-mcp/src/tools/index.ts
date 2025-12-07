import { z } from 'zod';

// Tool schemas for MCP
export const tools = [
  {
    name: 'get_system_status',
    description: 'Get FortiGate system status including hostname, version, uptime, CPU, memory, and disk usage',
    inputSchema: {
      type: 'object' as const,
      properties: {},
      required: []
    }
  },
  {
    name: 'get_interface_stats',
    description: 'Get statistics for all network interfaces including bandwidth, packets, and errors',
    inputSchema: {
      type: 'object' as const,
      properties: {
        interface_name: {
          type: 'string',
          description: 'Optional: Filter by specific interface name'
        }
      },
      required: []
    }
  },
  {
    name: 'get_sdwan_health',
    description: 'Get SD-WAN health check results including latency, jitter, and packet loss for each WAN interface',
    inputSchema: {
      type: 'object' as const,
      properties: {},
      required: []
    }
  },
  {
    name: 'get_wifi_clients',
    description: 'Get list of connected WiFi clients with details like IP, MAC, SSID, signal strength',
    inputSchema: {
      type: 'object' as const,
      properties: {
        ssid: {
          type: 'string',
          description: 'Optional: Filter by specific SSID'
        }
      },
      required: []
    }
  },
  {
    name: 'get_switch_clients',
    description: 'Get list of devices connected to FortiSwitch ports',
    inputSchema: {
      type: 'object' as const,
      properties: {
        switch_name: {
          type: 'string',
          description: 'Optional: Filter by specific switch name'
        }
      },
      required: []
    }
  },
  {
    name: 'get_traffic_stats',
    description: 'Get traffic history and throughput statistics for interfaces',
    inputSchema: {
      type: 'object' as const,
      properties: {
        interface_name: {
          type: 'string',
          description: 'Optional: Filter by specific interface name'
        }
      },
      required: []
    }
  },
  {
    name: 'test_connection',
    description: 'Test the connection to the FortiGate device',
    inputSchema: {
      type: 'object' as const,
      properties: {},
      required: []
    }
  }
];

// Input validation schemas using Zod
export const GetInterfaceStatsInput = z.object({
  interface_name: z.string().optional()
});

export const GetWifiClientsInput = z.object({
  ssid: z.string().optional()
});

export const GetSwitchClientsInput = z.object({
  switch_name: z.string().optional()
});

export const GetTrafficStatsInput = z.object({
  interface_name: z.string().optional()
});

