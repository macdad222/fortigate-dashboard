# FortiGate Dashboard

A real-time monitoring dashboard for FortiGate firewalls, designed for power home users. Monitor SD-WAN health, bandwidth usage, WiFi and switch clients, and view historical trends.

![Dashboard Preview](docs/preview.png)

## Features

- **System Overview**: CPU, memory, disk usage, and uptime at a glance
- **SD-WAN Monitoring**: Real-time health metrics including latency, jitter, and packet loss
- **Bandwidth Charts**: Live and historical bandwidth visualization for all interfaces
- **Client Management**: View all WiFi and switch-connected clients with details
- **Historical Trends**: Track bandwidth, SD-WAN health, and client counts over time
- **Beautiful Dark Theme**: Cyber-inspired dark mode UI designed for always-on displays

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Next.js App   │────▶│   MCP Server    │────▶│   FortiGate     │
│   (Dashboard)   │◀────│  (fortigate-mcp)│◀────│   REST API      │
└────────┬────────┘     └─────────────────┘     └─────────────────┘
         │
         ▼
┌─────────────────┐
│     SQLite      │
│  (Trend Data)   │
└─────────────────┘
```

## Prerequisites

1. **FortiGate with REST API access enabled**
2. **API Token**: Generate in FortiGate admin (System > Administrators > Create New > REST API Admin)
3. **Docker & Docker Compose** (for containerized deployment)
4. **Node.js 20+** (for local development)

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
cd fortigate-dashboard

# Create environment file
cp .env.example .env

# Edit .env with your FortiGate details
nano .env

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Access dashboard at http://localhost:3000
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

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `FORTIGATE_HOST` | FortiGate IP/hostname | `localhost` |
| `FORTIGATE_API_KEY` | REST API token | (required) |
| `FORTIGATE_VERIFY_SSL` | Verify SSL certificate | `false` |
| `MCP_SERVER_URL` | MCP server URL | `http://localhost:3001` |
| `DATABASE_PATH` | SQLite database path | `./data/fortigate.db` |
| `COLLECTOR_SECRET_KEY` | Optional auth for collector | (none) |
| `NEXT_PUBLIC_USE_DEMO_DATA` | Enable demo mode | `false` |

## Data Collection

The dashboard includes a background data collector that:
- Polls FortiGate every 60 seconds
- Stores metrics in SQLite for historical trends
- Automatically cleans up data older than 30 days

### Manual Collection Trigger

```bash
# Trigger a collection manually
curl -X POST http://localhost:3000/api/collect
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/fortigate` | GET | Fetch current dashboard data |
| `/api/history` | GET | Fetch historical trend data |
| `/api/collect` | POST | Trigger data collection |

### Query Parameters

**`/api/history`**:
- `range`: Time range (`1h`, `6h`, `24h`, `7d`, `30d`)
- `interface`: Filter by interface name

## MCP Server Tools

The MCP server exposes these tools:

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

### No Historical Data

Ensure the data collector is running:
```bash
docker-compose logs collector
```

### Demo Mode Shows Instead of Real Data

Check that `NEXT_PUBLIC_USE_DEMO_DATA` is set to `false` or not set.

## Development

```bash
# Run MCP server in development
cd fortigate-mcp
npm run dev

# Run dashboard in development
cd web
npm run dev
```

## Tech Stack

- **Frontend**: Next.js 14, React, Tailwind CSS, Recharts
- **Backend**: Next.js API Routes, better-sqlite3
- **MCP Server**: Node.js, TypeScript, MCP SDK
- **Deployment**: Docker, Docker Compose

## License

MIT License - feel free to use and modify for your home network monitoring needs.

## Contributing

Contributions welcome! Please open an issue first to discuss proposed changes.

