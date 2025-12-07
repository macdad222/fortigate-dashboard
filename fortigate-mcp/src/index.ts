#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { FortiGateClient } from './fortigate-client.js';
import {
  tools,
  GetInterfaceStatsInput,
  GetWifiClientsInput,
  GetSwitchClientsInput,
  GetTrafficStatsInput
} from './tools/index.js';

// Configuration from environment variables
const config = {
  host: process.env.FORTIGATE_HOST || 'localhost',
  apiKey: process.env.FORTIGATE_API_KEY || '',
  verifySsl: process.env.FORTIGATE_VERIFY_SSL !== 'false'
};

// Validate configuration
if (!config.apiKey) {
  console.error('Warning: FORTIGATE_API_KEY environment variable is not set');
}

// Create FortiGate client
const fortigate = new FortiGateClient(config);

// Create MCP server
const server = new Server(
  {
    name: 'fortigate-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Handle list tools request
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'get_system_status': {
        const status = await fortigate.getSystemStatus();
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(status, null, 2)
            }
          ]
        };
      }

      case 'get_interface_stats': {
        const input = GetInterfaceStatsInput.parse(args);
        let stats = await fortigate.getInterfaceStats();
        
        if (input.interface_name) {
          stats = stats.filter(s => s.name === input.interface_name);
        }
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(stats, null, 2)
            }
          ]
        };
      }

      case 'get_sdwan_health': {
        const health = await fortigate.getSDWanHealth();
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(health, null, 2)
            }
          ]
        };
      }

      case 'get_wifi_clients': {
        const input = GetWifiClientsInput.parse(args);
        let clients = await fortigate.getWifiClients();
        
        if (input.ssid) {
          clients = clients.filter(c => c.ssid === input.ssid);
        }
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(clients, null, 2)
            }
          ]
        };
      }

      case 'get_switch_clients': {
        const input = GetSwitchClientsInput.parse(args);
        let clients = await fortigate.getSwitchClients();
        
        if (input.switch_name) {
          clients = clients.filter(c => c.switch_name === input.switch_name);
        }
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(clients, null, 2)
            }
          ]
        };
      }

      case 'get_traffic_stats': {
        const input = GetTrafficStatsInput.parse(args);
        const traffic = await fortigate.getTrafficHistory(input.interface_name);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(traffic, null, 2)
            }
          ]
        };
      }

      case 'test_connection': {
        const connected = await fortigate.testConnection();
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ connected, host: config.host }, null, 2)
            }
          ]
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ error: errorMessage }, null, 2)
        }
      ],
      isError: true
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('FortiGate MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

