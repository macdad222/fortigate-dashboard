// HTTP wrapper for the MCP server
// This allows the Next.js app to communicate with the MCP tools via REST API

import http from 'http';
import { FortiGateClient } from './fortigate-client.js';

const config = {
  host: process.env.FORTIGATE_HOST || 'localhost',
  apiKey: process.env.FORTIGATE_API_KEY || '',
  verifySsl: process.env.FORTIGATE_VERIFY_SSL !== 'false'
};

const fortigate = new FortiGateClient(config);

const PORT = process.env.MCP_HTTP_PORT || 3001;

const server = http.createServer(async (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // Parse URL
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathParts = url.pathname.split('/').filter(Boolean);

  // Health check
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }));
    return;
  }

  // Tool endpoints: /api/tool/:toolName
  if (pathParts[0] === 'api' && pathParts[1] === 'tool' && pathParts[2]) {
    const toolName = pathParts[2];
    
    try {
      let result: unknown;
      
      switch (toolName) {
        case 'get_system_status':
          result = await fortigate.getSystemStatus();
          break;
        case 'get_interface_stats':
          result = await fortigate.getInterfaceStats();
          break;
        case 'get_sdwan_health':
          result = await fortigate.getSDWanHealth();
          break;
        case 'get_wifi_clients':
          result = await fortigate.getWifiClients();
          break;
        case 'get_switch_clients':
          result = await fortigate.getSwitchClients();
          break;
        case 'get_traffic_stats':
          result = await fortigate.getTrafficHistory();
          break;
        case 'test_connection':
          const connected = await fortigate.testConnection();
          result = { connected, host: config.host };
          break;
        default:
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Unknown tool: ${toolName}` }));
          return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: message }));
    }
    return;
  }

  // 404 for unknown routes
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`FortiGate MCP HTTP server running on port ${PORT}`);
  console.log(`FortiGate host: ${config.host}`);
  console.log(`SSL verification: ${config.verifySsl}`);
});

