# FortiGate Dashboard

A real-time monitoring dashboard for FortiGate firewalls with an integrated **Voice AI Agent** powered by Google Gemini. Designed for power home users to monitor SD-WAN health, bandwidth usage, WiFi and switch clients, and view historical trends—all controllable by natural voice conversation.

![Dashboard Preview](docs/preview.png)

## Features

- **System Overview**: CPU, memory, disk usage, and uptime at a glance
- **SD-WAN Monitoring**: Real-time health metrics including latency, jitter, and packet loss
- **Bandwidth Charts**: Live and historical bandwidth visualization for all interfaces
- **Client Management**: View all WiFi and switch-connected clients with details
- **Historical Trends**: Track bandwidth, SD-WAN health, and client counts over time (up to 90 days of detail, hourly rollups kept indefinitely)
- **Insights**: WAN SLA report, historical top devices and applications, newly seen devices, threat timeline, system trends, and CSV export
- **Voice AI Agent**: Talk to your dashboard using natural language (powered by Google Gemini)
- **Security Monitoring**: DHCP leases, VPN status, security logs, active sessions
- **Beautiful Dark Theme**: Cyber-inspired dark mode UI designed for always-on displays
- **HTTPS Support**: Self-signed certificate support for secure LAN access
- **Authentication**: Built-in user authentication with setup wizard

## Voice AI Agent

The dashboard includes a **real-time voice assistant** powered by Google's Gemini Live API (`gemini-4-live`, falling back to `gemini-3.1-flash-live-preview`). Click the microphone button (or press `V`) to start a conversation about your network.

### Capabilities

The Voice AI Agent can:
- Report on system health, CPU, memory, and uptime
- Check SD-WAN status across all WAN interfaces
- Tell you current download/upload speeds
- List connected WiFi and ethernet devices
- Identify top bandwidth-consuming devices and applications
- Report security status and recent threats
- Change dashboard time ranges on command
- Answer historical questions (WAN reliability, busiest devices, new devices) while it keeps talking
- Provide smart interpretations with built-in threshold knowledge

### Voice Agent Tools

| Tool | Description |
|------|-------------|
| `get_system_status` | System info including CPU, memory, disk usage, uptime, hostname, firmware version |
| `get_sdwan_health` | SD-WAN metrics: latency, jitter, packet loss, status per interface |
| `get_bandwidth_stats` | Network interface throughput statistics |
| `get_current_speeds` | Current combined download/upload speeds (matches the bandwidth chart) |
| `get_client_count` | Count of connected WiFi and switch clients |
| `get_wifi_clients` | Detailed WiFi client info: IP, hostname, signal strength, SSID |
| `get_switch_clients` | Ethernet-connected devices via FortiSwitch |
| `get_security_stats` | Security feature status and threat counters |
| `get_recent_threats` | Recent security events with severity and action taken |
| `get_top_devices` | Top bandwidth-consuming devices on the network |
| `get_top_applications` | Top applications by bandwidth usage |
| `change_time_range` | Change historical chart time range (1h, 6h, 24h, 7d, 30d, 90d) |
| `refresh_dashboard` | Force refresh all dashboard data |
| `get_wan_sla_report` | Historical WAN uptime, latency percentiles, packet loss and time out of SLA |
| `get_historical_top_devices` | Busiest devices over a past time range |
| `get_new_devices` | Devices first seen on the network within a time range |

### Example Voice Commands

- *"What's my current download speed?"*
- *"How many devices are connected to the network?"*
- *"What's the latency on my Starlink connection?"*
- *"Show me the last 7 days of data"*
- *"Which device is using the most bandwidth?"*
- *"What's the CPU usage on the firewall?"*
- *"Are there any security threats?"*
- *"How reliable was Starlink this week?"*
- *"Did any new devices join the network today?"*

### Smart Thresholds

The agent understands FortiGate metric thresholds and provides contextual health assessments:

| Metric | Normal | Warning | Critical |
|--------|--------|---------|----------|
| CPU Usage | < 70% | 70-85% | > 85% |
| Memory Usage | < 80% | 80-90% | > 90% |
| SD-WAN Latency | < 50ms | 50-150ms | > 150ms |
| Packet Loss | < 1% | 1-3% | > 3% |
| Jitter | < 20ms | 20-50ms | > 50ms |

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Next.js App   │────▶│   MCP Server    │────▶│   FortiGate     │
│   (Dashboard)   │◀────│  (fortigate-mcp)│◀────│   REST API      │
└────────┬────────┘     └─────────────────┘     └─────────────────┘
         │
    ┌────┴──────────────┬───────────────────┐
    ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌─────────────────┐
│ SQLite           │ │ DuckDB           │ │  Gemini Voice   │
│ (users,settings) │ │ (metrics,        │ │  AI Agent       │
└──────────────────┘ │  analytics)      │ └─────────────────┘
                     └──────────────────┘
```

Both database files live in `/app/data` on the `fortigate-data` volume: `fortigate.db` (SQLite: users, settings, sessions), `metrics.duckdb` (DuckDB: all collected telemetry) and `secrets.json` (generated signing/encryption secrets).

## Prerequisites

1. **FortiGate with REST API access enabled**
2. **API Token**: Generate in FortiGate admin (System > Administrators > Create New > REST API Admin)
3. **Google Gemini API Key**: Get from [Google AI Studio](https://makersuite.google.com/app/apikey)
4. **Docker & Docker Compose** (for containerized deployment)
5. **Node.js 20+** (for local development)

### Creating a FortiGate API Token

1. Log into your FortiGate admin console
2. Navigate to **System > Administrators**
3. Click **Create New > REST API Admin**
4. Configure the admin:
   - **Username**: `dashboard-api` (or your choice)
   - **Administrator Profile**: `super_admin` or a custom profile with read access
   - **PKI Group**: Leave empty for token-based auth
   - **CORS Allow Origin**: `*` or your dashboard URL
   - **Trusted Hosts**: Your dashboard server IP (optional but recommended)
5. Click **OK** and **copy the API token** shown (you won't see it again!)

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
# Clone the repository
git clone https://github.com/macdad222/fortigate-dashboard.git
cd fortigate-dashboard

# Create environment file
cp .env.example .env

# Edit .env with your FortiGate and Gemini API details
nano .env

# Generate the collector secret (required; ./deploy.sh local does this for you)
echo "COLLECTOR_SECRET_KEY=$(openssl rand -hex 32)" >> .env

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Access dashboard at http://localhost:3002 or https://localhost:3443
```

### Option 2: Local Development

```bash
# Install MCP server dependencies
cd fortigate-mcp
npm install
npm run build

# In a new terminal, start the MCP HTTP server
FORTIGATE_HOST=192.168.1.1 \
FORTIGATE_API_KEY=your-token \
FORTIGATE_VERIFY_SSL=false \
npm run dev

# In another terminal, install and start the dashboard
cd ../web
npm install

# Create .env.local
echo "FORTIGATE_HOST=192.168.1.1" >> .env.local
echo "FORTIGATE_API_KEY=your-token" >> .env.local
echo "FORTIGATE_VERIFY_SSL=false" >> .env.local
echo "MCP_SERVER_URL=http://localhost:3001" >> .env.local
echo "GEMINI_API_KEY=your-gemini-key" >> .env.local
echo "COLLECTOR_SECRET_KEY=$(openssl rand -hex 32)" >> .env.local

# Start the dashboard
npm run dev

# Access at http://localhost:3000
```

### Option 3: Demo Mode (No FortiGate Required)

```bash
cd web
npm install

# Enable demo mode
echo "NEXT_PUBLIC_USE_DEMO_DATA=true" >> .env.local

npm run dev
# Access at http://localhost:3000
```

## Deployment

### Local Deployment

```bash
./deploy.sh local        # Build and run locally
./deploy.sh local-stop   # Stop local containers
./deploy.sh local-logs   # View logs
```

### Google Cloud Deployment

```bash
./deploy.sh gcp-setup    # Create GCP VM (one-time)
./deploy.sh gcp-deploy   # Deploy to GCP
./deploy.sh gcp-ssh      # SSH into VM
./deploy.sh gcp-logs     # View logs
./deploy.sh gcp-stop     # Stop VM (save money)
./deploy.sh gcp-destroy  # Delete VM
```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `FORTIGATE_HOST` | FortiGate IP/hostname | `localhost` |
| `FORTIGATE_API_KEY` | REST API token | (required) |
| `FORTIGATE_VERIFY_SSL` | Verify SSL certificate | `false` |
| `GEMINI_API_KEY` | Google Gemini API key | (required for voice) |
| `MCP_SERVER_URL` | MCP server URL | `http://localhost:3001` |
| `DATABASE_PATH` | SQLite database path (users, settings) | `./data/fortigate.db` |
| `METRICS_DB_PATH` | DuckDB metrics database path | `./data/metrics.duckdb` |
| `METRICS_RETENTION_DAYS` | Days of raw 30-second samples to keep | `90` |
| `COLLECTOR_SECRET_KEY` | Bearer token required by `/api/collect` | (required) |
| `JWT_SECRET` | Session signing secret | generated into `data/secrets.json` |
| `ENCRYPTION_SECRET` | Secret for encrypting stored API keys | generated into `data/secrets.json` |
| `NEXT_PUBLIC_USE_DEMO_DATA` | Enable demo mode | `false` |

## Data Collection

The `collector` service calls `POST /api/collect` every 30 seconds. Each run:
- Polls the FortiGate once and writes the snapshot to DuckDB: interface counters, SD-WAN health, system resources, client counts and client lists, the device inventory, per-device and per-application traffic, security events (deduplicated), VPN tunnels and hardware sensors
- Skips writing when the FortiGate is unreachable, so outages show as gaps instead of zeros
- Once an hour, rolls completed hours up into hourly tables and deletes raw samples older than `METRICS_RETENTION_DAYS`. Hourly rollups are kept indefinitely, so long ranges stay fast

On first start, history from the previous SQLite metrics tables in `fortigate.db` is imported into DuckDB once.

### Manual Collection Trigger

```bash
# Trigger a collection manually
curl -X POST -H "Authorization: Bearer $COLLECTOR_SECRET_KEY" http://localhost:3002/api/collect
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/fortigate` | GET | Fetch current dashboard data |
| `/api/history` | GET | Fetch historical trend data |
| `/api/analytics` | GET | Historical reports for the Insights page and voice agent |
| `/api/export` | GET | Download a metrics table as CSV |
| `/api/collect` | POST | Trigger data collection (requires `COLLECTOR_SECRET_KEY`) |
| `/api/settings` | GET/POST | Application settings |
| `/api/auth/login` | POST | User authentication |

All endpoints except `/api/auth/*`, `/api/setup` and `/api/collect` require a logged-in session.

### Query Parameters

**`/api/history`**:
- `range`: Time range (`1h`, `6h`, `24h`, `7d`, `30d`, `90d`)
- `interface`: Filter by interface name

**`/api/analytics`**:
- `report`: `wan-sla`, `top-devices`, `top-apps`, `new-devices`, `threats` or `system`
- `range`: Same values as `/api/history`
- `limit`: Rows for top-N reports (1–50)

**`/api/export`**:
- `table`: DuckDB table name, e.g. `interface_metrics`, `sdwan_metrics`, `device_traffic`, `security_events`
- `range`: Same values as `/api/history`

## MCP Server Tools

The MCP server exposes these tools for external integrations:

| Tool | Description |
|------|-------------|
| `get_system_status` | System info, CPU, memory, disk |
| `get_interface_stats` | Network interface statistics |
| `get_sdwan_health` | SD-WAN health check results |
| `get_wifi_clients` | Connected WiFi clients |
| `get_switch_clients` | FortiSwitch connected devices |
| `get_traffic_stats` | Traffic throughput history |
| `test_connection` | Test FortiGate connectivity |

## Troubleshooting

### "Connection Error" on Dashboard

1. Verify FortiGate is reachable: `ping <FORTIGATE_HOST>`
2. Check API token is valid
3. Ensure API access is enabled on the management interface
4. Check firewall rules allow HTTPS to FortiGate

### SSL Certificate Errors

Set `FORTIGATE_VERIFY_SSL=false` for self-signed certificates.

### Voice Agent Not Working

1. Ensure `GEMINI_API_KEY` is set correctly
2. Check browser microphone permissions
3. Use HTTPS for microphone access on non-localhost
4. Check browser console for errors

### No Historical Data

Ensure the data collector is running:
```bash
docker-compose logs collector
```

### Reset Password

```bash
# Full reset (loses all data)
docker-compose down
docker volume rm fortigate-dashboard_fortigate-data
docker-compose up -d

# Reset just authentication (keeps data)
docker exec fortigate-dashboard sqlite3 /app/data/fortigate.db "DELETE FROM users;"
docker exec fortigate-dashboard sqlite3 /app/data/fortigate.db "UPDATE settings SET value='false' WHERE key='setupComplete';"
docker-compose restart
```

## Tech Stack

- **Frontend**: Next.js 14, React, Tailwind CSS, Recharts
- **Backend**: Next.js API Routes, DuckDB (`@duckdb/node-api`) for metrics, better-sqlite3 for users and settings
- **Voice AI**: Google Gemini Live API (Gemini 4 Live)
- **MCP Server**: Node.js, TypeScript, MCP SDK
- **Deployment**: Docker, Docker Compose
- **Cloud**: Google Cloud Platform (optional)

## License

MIT License - feel free to use and modify for your home network monitoring needs.

## Contributing

Contributions welcome! Please open an issue first to discuss proposed changes.

---

## Developer

**Chris MacFarland**

GitHub: [@macdad222](https://github.com/macdad222)
