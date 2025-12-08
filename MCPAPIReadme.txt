================================================================================
                  FORTIGATE DASHBOARD - MCP SERVER & API
                         Technical Documentation
================================================================================

OVERVIEW
--------
The FortiGate Dashboard uses a multi-layered API architecture to communicate
with the FortiGate firewall and serve data to the frontend. This document
covers the MCP (Model Context Protocol) Server, REST API endpoints, and the
FortiGate API integration.


================================================================================
                           ARCHITECTURE OVERVIEW
================================================================================

┌──────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT (Browser)                                │
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────────┐ │
│  │                      Next.js React Dashboard                           │ │
│  │  - Real-time data display                                              │ │
│  │  - Historical trend charts                                             │ │
│  │  - Voice AI Agent                                                      │ │
│  └───────────────────────────────────┬────────────────────────────────────┘ │
└──────────────────────────────────────┼──────────────────────────────────────┘
                                       │
                                       │ HTTP/HTTPS
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                         NEXT.JS API LAYER (Port 3002)                        │
│                                                                              │
│  ┌─────────────────┐  ┌─────────────────┐  ┌──────────────────────────────┐ │
│  │ /api/fortigate  │  │  /api/collect   │  │     /api/history             │ │
│  │ (Real-time)     │  │  (Background)   │  │     (SQLite Query)           │ │
│  └────────┬────────┘  └────────┬────────┘  └────────────┬─────────────────┘ │
│           │                    │                         │                   │
│           └────────────┬───────┘                         │                   │
│                        │                                 │                   │
│                        ▼                                 ▼                   │
│  ┌─────────────────────────────────────┐  ┌──────────────────────────────┐  │
│  │      FortiGate API Client           │  │       SQLite Database        │  │
│  │      (HTTPS to FortiGate)           │  │       (Trend Storage)        │  │
│  └──────────────────┬──────────────────┘  └──────────────────────────────┘  │
└─────────────────────┼───────────────────────────────────────────────────────┘
                      │
                      │ HTTPS (API Token Auth)
                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        MCP SERVER (Port 3001)                                │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────────┐│
│  │                        HTTP REST Wrapper                                 ││
│  │  Endpoints: /api/tool/get_system_status, /api/tool/get_sdwan_health    ││
│  └──────────────────────────────────┬──────────────────────────────────────┘│
│                                     │                                        │
│  ┌──────────────────────────────────┴──────────────────────────────────────┐│
│  │                       FortiGateClient Class                              ││
│  │  - Axios HTTP client with Bearer token auth                              ││
│  │  - SSL certificate handling                                              ││
│  │  - 30-second request timeout                                             ││
│  └─────────────────────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────────────────────┘
                                       │
                                       │ HTTPS (REST API)
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                          FORTIGATE FIREWALL                                  │
│                                                                              │
│  Model: FortiGate 90G                                                        │
│  Firmware: FortiOS 7.4.x                                                     │
│  API Version: v2                                                             │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘


================================================================================
                        MCP SERVER DETAILS
================================================================================

WHAT IS MCP?
------------
MCP (Model Context Protocol) is an open protocol for connecting AI systems to
external data sources and tools. While this server was originally designed for
MCP, it also exposes a simple HTTP REST API that the dashboard uses directly.

LOCATION
--------
Directory: fortigate-mcp/
Entry Point: src/http-server.ts (HTTP wrapper)
Port: 3001 (configurable via MCP_HTTP_PORT)

DEPENDENCIES
------------
- @modelcontextprotocol/sdk: ^1.0.0 (MCP SDK)
- axios: ^1.6.0 (HTTP client)
- zod: ^3.22.0 (Schema validation)
- typescript: ^5.3.0

CONFIGURATION
-------------
Environment Variables:
  FORTIGATE_HOST       - FortiGate IP or hostname (required)
  FORTIGATE_API_KEY    - REST API token (required)
  FORTIGATE_VERIFY_SSL - Enable SSL verification (default: false)
  MCP_HTTP_PORT        - Server port (default: 3001)


================================================================================
                     MCP SERVER HTTP ENDPOINTS
================================================================================

BASE URL: http://localhost:3001

┌──────────────────────────────────────────────────────────────────────────────┐
│ ENDPOINT                         │ METHOD │ DESCRIPTION                      │
├──────────────────────────────────┼────────┼──────────────────────────────────┤
│ /health                          │ GET    │ Health check endpoint            │
│ /api/tool/get_system_status      │ GET    │ System info, CPU, memory, disk   │
│ /api/tool/get_interface_stats    │ GET    │ Network interface statistics     │
│ /api/tool/get_sdwan_health       │ GET    │ SD-WAN health metrics            │
│ /api/tool/get_wifi_clients       │ GET    │ Connected WiFi clients           │
│ /api/tool/get_switch_clients     │ GET    │ FortiSwitch connected devices    │
│ /api/tool/get_traffic_stats      │ GET    │ Traffic throughput history       │
│ /api/tool/test_connection        │ GET    │ Test FortiGate connectivity      │
└──────────────────────────────────┴────────┴──────────────────────────────────┘

EXAMPLE REQUESTS
----------------

Health Check:
  curl http://localhost:3001/health
  Response: {"status":"ok","timestamp":"2025-12-08T12:00:00.000Z"}

System Status:
  curl http://localhost:3001/api/tool/get_system_status
  Response: {
    "hostname": "FortiGate-90G",
    "serial": "FGT90GP1234567890",
    "version": "v7.4.5",
    "build": 2575,
    "uptime": 1234567,
    "cpu_usage": 12,
    "memory_usage": 45,
    "disk_usage": 23
  }

SD-WAN Health:
  curl http://localhost:3001/api/tool/get_sdwan_health
  Response: [{
    "name": "FIND_BEST_PATH",
    "interface": "wan1",
    "status": "alive",
    "latency": 12.5,
    "jitter": 2.1,
    "packet_loss": 0.0,
    "sla_targets_met": ["latency", "jitter"]
  }]


================================================================================
                      FORTIGATE CLIENT CLASS
================================================================================

FILE: fortigate-mcp/src/fortigate-client.ts

The FortiGateClient class handles all communication with the FortiGate REST API.

CLASS STRUCTURE
---------------
class FortiGateClient {
  constructor(config: FortiGateConfig)

  // Methods
  getSystemStatus(): Promise<SystemStatus>
  getInterfaceStats(): Promise<InterfaceStats[]>
  getSDWanHealth(): Promise<SDWanHealth[]>
  getWifiClients(): Promise<WifiClient[]>
  getSwitchClients(): Promise<SwitchClient[]>
  getTrafficHistory(interfaceName?: string): Promise<TrafficHistory[]>
  testConnection(): Promise<boolean>
}

AXIOS CONFIGURATION
-------------------
{
  baseURL: 'https://{FORTIGATE_HOST}',
  headers: {
    'Authorization': 'Bearer {API_KEY}',
    'Content-Type': 'application/json'
  },
  httpsAgent: {
    rejectUnauthorized: {VERIFY_SSL}
  },
  timeout: 30000  // 30 seconds
}


================================================================================
                    NEXT.JS DASHBOARD API ROUTES
================================================================================

The Next.js app has its own API routes that either call the MCP server or
directly query the FortiGate API.

BASE URL: http://localhost:3002/api

┌──────────────────────────────────────────────────────────────────────────────┐
│ ROUTE                      │ METHOD │ DESCRIPTION                           │
├────────────────────────────┼────────┼───────────────────────────────────────┤
│ /api/fortigate             │ GET    │ Fetch all live dashboard data         │
│ /api/collect               │ POST   │ Trigger background data collection    │
│ /api/history               │ GET    │ Query historical trend data           │
│ /api/settings              │ GET    │ Get application settings              │
│ /api/settings              │ POST   │ Update application settings           │
│ /api/settings/test-connection │ POST │ Test FortiGate connection           │
│ /api/settings/client       │ GET    │ Get client-safe settings              │
│ /api/auth/login            │ POST   │ User authentication                   │
│ /api/auth/logout           │ POST   │ End user session                      │
│ /api/auth/session          │ GET    │ Check session status                  │
│ /api/auth/change-password  │ POST   │ Change user password                  │
│ /api/setup                 │ POST   │ Initial setup wizard                  │
└────────────────────────────┴────────┴───────────────────────────────────────┘


================================================================================
                   /api/fortigate - LIVE DATA ENDPOINT
================================================================================

This is the main endpoint that fetches real-time data from the FortiGate.

FILE: web/app/api/fortigate/route.ts

FORTIGATE API CALLS MADE (in parallel):
---------------------------------------
1.  /api/v2/monitor/system/status          - System hostname, version, serial
2.  /api/v2/monitor/system/resource/usage  - CPU, memory, disk usage
3.  /api/v2/monitor/system/csf             - Uptime calculation
4.  /api/v2/monitor/system/interface       - Network interface stats
5.  /api/v2/monitor/virtual-wan/health-check - SD-WAN health metrics
6.  /api/v2/monitor/wifi/client            - WiFi clients
7.  /api/v2/monitor/switch-controller/managed-switch/status - Switch ports
8.  /api/v2/monitor/fortiview/statistics?report_by=source - Top devices
9.  /api/v2/monitor/license/status         - Security feature status
10. /api/v2/monitor/fortiview/statistics?report_by=application - Top apps

MODULAR FEATURE API CALLS:
--------------------------
11. /api/v2/monitor/system/dhcp            - DHCP leases
12. /api/v2/log/memory/utm/ips?rows=20     - IPS logs
13. /api/v2/log/memory/utm/virus?rows=20   - Virus logs
14. /api/v2/log/memory/utm/webfilter?rows=20 - Web filter logs
15. /api/v2/monitor/vpn/ipsec              - IPsec VPN tunnels
16. /api/v2/monitor/vpn/ssl                - SSL VPN users
17. /api/v2/monitor/system/resource/usage?resource=session - Sessions
18. /api/v2/monitor/firewall/policy        - Policy hit counts
19. /api/v2/monitor/system/sensor-info     - Hardware sensors

RESPONSE STRUCTURE:
-------------------
{
  "system": { hostname, version, serial, uptime, cpu_usage, memory_usage, disk_usage },
  "interfaces": [{ name, ip, status, link, tx_bytes, rx_bytes, ... }],
  "sdwan": [{ name, interface, status, latency, jitter, packet_loss }],
  "wifiClients": [{ mac, ip, hostname, ssid, signal, ... }],
  "switchClients": [{ mac, ip, hostname, switch_name, port, vlan }],
  "topDevices": [{ ip, hostname, sentBytes, rcvdBytes, sessions }],
  "topApplications": [{ id, name, category, sentBytes, rcvdBytes }],
  "security": { ipsEnabled, avEnabled, webFilterEnabled, threatsBlocked, ... },
  "recentThreats": [{ timestamp, type, severity, srcIp, action }],
  "dhcpLeases": [{ ip, mac, hostname, interface, expiry, status }],
  "securityLogs": [{ timestamp, type, severity, srcIp, action, message }],
  "vpnStatus": { ipsecTunnels: [], sslvpnUsers: [], sslvpnStats: {} },
  "sessionsSummary": { totalSessions, topPolicies: [] },
  "hardwareStatus": { sensors: [], fanSpeeds: [], powerSupplies: [] }
}


================================================================================
                  /api/collect - BACKGROUND COLLECTOR
================================================================================

This endpoint is called by the collector Docker container every 30 seconds
to store historical trend data in SQLite.

FILE: web/app/api/collect/route.ts

DATA COLLECTED:
---------------
1. Bandwidth Records (per interface)
   - Interface name
   - RX/TX bytes (cumulative)
   - RX/TX rate (bytes/sec, calculated from delta)

2. SD-WAN Records (per interface)
   - Interface name
   - Latency (ms)
   - Jitter (ms)
   - Packet Loss (%)
   - Status

3. Client Counts
   - WiFi client count
   - Switch client count

RATE CALCULATION:
-----------------
The collector calculates bytes-per-second rates by comparing current byte
counters to the previous sample:

  rate = (current_bytes - previous_bytes) / time_difference_seconds

This is stored alongside cumulative counters for accurate trend display.


================================================================================
                    /api/history - HISTORICAL DATA
================================================================================

Queries SQLite database for historical trend data.

FILE: web/app/api/history/route.ts (via lib/db.ts)

QUERY PARAMETERS:
-----------------
  range: "1h" | "6h" | "24h" | "7d" | "30d" (default: "24h")
  interface: Optional interface name filter

RESPONSE STRUCTURE:
-------------------
{
  "bandwidth": [{ timestamp, interface, rx_bytes, tx_bytes, rx_rate, tx_rate }],
  "sdwan": [{ timestamp, interface, latency, jitter, packet_loss, status }],
  "clients": [{ timestamp, wifi_count, switch_count, total }]
}

DATA RETENTION:
---------------
- Data older than 30 days is automatically cleaned up
- Cleanup runs periodically (1% chance on each /api/collect call)


================================================================================
                    FORTIGATE REST API REFERENCE
================================================================================

The FortiGate REST API uses FortiOS API v2 format.

AUTHENTICATION
--------------
Method: Bearer Token
Header: Authorization: Bearer {API_TOKEN}

Creating an API Token:
1. FortiGate Admin → System → Administrators
2. Create New → REST API Admin
3. Set Administrator Profile (super_admin or read-only profile)
4. Copy the generated token (shown only once)

BASE URL FORMAT
---------------
https://{FORTIGATE_IP}/api/v2/{type}/{path}

Types:
  - monitor: Read-only status endpoints
  - cmdb: Configuration database (read/write)

COMMON ENDPOINTS USED
---------------------

System:
  GET /api/v2/monitor/system/status
  GET /api/v2/monitor/system/resource/usage
  GET /api/v2/monitor/system/interface
  GET /api/v2/monitor/system/csf

SD-WAN:
  GET /api/v2/monitor/virtual-wan/health-check

Clients:
  GET /api/v2/monitor/wifi/client
  GET /api/v2/monitor/switch-controller/managed-switch/status

Traffic:
  GET /api/v2/monitor/fortiview/statistics?realtime=true&report_by=source
  GET /api/v2/monitor/fortiview/statistics?realtime=true&report_by=application

Security:
  GET /api/v2/monitor/license/status
  GET /api/v2/log/memory/utm/ips
  GET /api/v2/log/memory/utm/virus
  GET /api/v2/log/memory/utm/webfilter

VPN:
  GET /api/v2/monitor/vpn/ipsec
  GET /api/v2/monitor/vpn/ssl

Sessions:
  GET /api/v2/monitor/system/resource/usage?resource=session
  GET /api/v2/monitor/firewall/policy

RESPONSE FORMAT
---------------
All FortiGate API responses follow this structure:
{
  "http_method": "GET",
  "results": { ... },  // or [] for array responses
  "vdom": "root",
  "path": "...",
  "name": "...",
  "status": "success",
  "serial": "FGT...",
  "version": "v7.4.5",
  "build": 2575
}


================================================================================
                     SQLITE DATABASE SCHEMA
================================================================================

FILE: web/lib/db.ts

TABLES
------

bandwidth_history:
  - id: INTEGER PRIMARY KEY
  - timestamp: DATETIME (default: CURRENT_TIMESTAMP)
  - interface: TEXT
  - rx_bytes: INTEGER
  - tx_bytes: INTEGER
  - rx_rate: REAL (bytes/sec)
  - tx_rate: REAL (bytes/sec)

sdwan_history:
  - id: INTEGER PRIMARY KEY
  - timestamp: DATETIME
  - interface: TEXT
  - latency: REAL (ms)
  - jitter: REAL (ms)
  - packet_loss: REAL (%)
  - status: TEXT

client_history:
  - id: INTEGER PRIMARY KEY
  - timestamp: DATETIME
  - wifi_count: INTEGER
  - switch_count: INTEGER
  - total: INTEGER

settings:
  - key: TEXT PRIMARY KEY
  - value: TEXT
  - encrypted: INTEGER
  - updated_at: DATETIME

users:
  - id: INTEGER PRIMARY KEY
  - username: TEXT UNIQUE
  - password_hash: TEXT
  - role: TEXT
  - created_at: DATETIME
  - last_login: DATETIME


================================================================================
                     DATA FLOW DIAGRAM
================================================================================

REAL-TIME DATA FLOW (Every 30 seconds when dashboard is open):
--------------------------------------------------------------

Browser                    Next.js                    FortiGate
   │                          │                           │
   │  GET /api/fortigate      │                           │
   ├─────────────────────────>│                           │
   │                          │  19 parallel API calls    │
   │                          ├──────────────────────────>│
   │                          │                           │
   │                          │  JSON responses           │
   │                          │<──────────────────────────┤
   │                          │                           │
   │  Combined JSON response  │                           │
   │<─────────────────────────┤                           │
   │                          │                           │

BACKGROUND COLLECTION (Every 30 seconds):
-----------------------------------------

Collector                  Next.js                    FortiGate
Container                     │                           │
   │                          │                           │
   │  POST /api/collect       │                           │
   ├─────────────────────────>│                           │
   │                          │  4 API calls              │
   │                          ├──────────────────────────>│
   │                          │                           │
   │                          │  JSON responses           │
   │                          │<──────────────────────────┤
   │                          │                           │
   │                          │  INSERT INTO SQLite       │
   │                          ├───────────┐               │
   │                          │           │               │
   │                          │<──────────┘               │
   │  Success response        │                           │
   │<─────────────────────────┤                           │


================================================================================
                         ERROR HANDLING
================================================================================

API TIMEOUTS
------------
All FortiGate API calls have a 30-second timeout. If a request times out:
- The specific data source returns null
- Other API calls continue normally
- Dashboard shows partial data with "Offline" indicators

SSL CERTIFICATE ERRORS
----------------------
FortiGate uses self-signed certificates by default. The application:
- Sets NODE_TLS_REJECT_UNAUTHORIZED=0 in Docker environment
- Uses rejectUnauthorized: false in HTTPS agent
- Provides FORTIGATE_VERIFY_SSL environment variable for strict mode

AUTHENTICATION FAILURES
-----------------------
If the FortiGate API key is invalid or expired:
- API returns 401 status
- Dashboard shows connection error
- Settings page allows re-configuration

RATE LIMITING
-------------
FortiGate has built-in rate limiting. The dashboard:
- Polls every 30 seconds (conservative)
- Uses parallel requests efficiently
- Caches responses client-side (TanStack Query)


================================================================================
                              DEVELOPER
================================================================================

Chris MacFarland
GitHub: @macdad222

================================================================================

