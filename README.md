# FortiGate Dashboard

A monitoring dashboard for FortiGate firewalls with historical reporting and optional voice control through Google Gemini, xAI Grok or OpenAI.

## Features

- **System Overview**: CPU, memory, disk usage, and uptime at a glance
- **SD-WAN Monitoring**: Real-time health metrics including latency, jitter, and packet loss
- **Bandwidth Charts**: Live and historical bandwidth visualization for all interfaces
- **Client Management**: View all WiFi and switch-connected clients with details
- **Historical Trends**: Track bandwidth, SD-WAN health, and client counts over time (90 days of raw samples by default, hourly rollups kept indefinitely)
- **Insights**: WAN SLA report, historical top devices and applications, newly seen devices, threat timeline, system trends, and CSV export
- **Voice AI Agent**: Talk to your dashboard using a configured provider
- **Collector & Storage**: Check poll freshness, FortiGate reachability, database sizes and maintenance in Settings
- **Security Monitoring**: DHCP leases, VPN status, security logs, active sessions
- **Beautiful Dark Theme**: Cyber-inspired dark mode UI designed for always-on displays
- **HTTPS Support**: Self-signed certificate support for secure LAN access
- **Authentication**: Built-in user authentication with setup wizard

## Voice AI Agent

Choose a provider and voice in Settings. Sign in and click the microphone button (or press `V`) to start. Voice requires a configured provider key, microphone permission and a secure browser context. Audio and tool results are sent to the selected provider. Dashboard monitoring and history work without voice or MCP.

### Capabilities

The Voice AI Agent can:
- Report on system health, CPU, memory, and uptime
- Check SD-WAN status across all WAN interfaces
- Report observed download/upload throughput, not ISP capacity or a speed test
- Explain the displayed bandwidth chart, compare periods and check for unusual traffic per WAN
- List observed WiFi clients and active switch ports separately
- Rank devices and applications by sampled activity, not cumulative byte totals
- Report security status and recent threats
- Change dashboard time ranges on command
- Answer historical questions about WAN reliability, busiest devices and newly observed devices

### Example Voice Commands

- *"What's my current download speed?"*
- *"How much did we download yesterday across all WANs?"*
- *"Compare Starlink usage this week with last week so far."*
- *"Explain this bandwidth chart."* followed by *"Show me the download peak."*
- *"At the download peak on this graph, how much was each WAN carrying?"*
- *"Were there any unusual uploads overnight?"* followed by *"Which apps were active then?"*
- *"How many devices are connected to the network?"*
- *"What's the latency on my Starlink connection?"*
- *"Show me the last 7 days of data"*
- *"Which device is using the most bandwidth?"*
- *"What's the CPU usage on the firewall?"*
- *"Are there any security threats?"*
- *"How reliable was Starlink this week?"*
- *"Did any new devices join the network today?"*
- *"What changed overnight?"* followed by *"Show me the longer one."*
- *"Why was my call choppy yesterday between 3 and 4 PM?"*

The **Peaks** line and voice answers about the displayed chart use the same snapshot, rate labels and browser clock as the graph. The upper chart adds measured WAN rates at the same time. The lower chart shows each WAN's download line; those lines can peak at different times. Peaks are averages over the displayed bucket size, not instantaneous speeds or necessarily unusual traffic.

Bandwidth answers use the chart's time window and WAN selection unless you specify another. Totals count observed counter changes. Comparisons require equal durations and at least 90% coverage in each period. Spike detection needs at least three comparable days from the preceding week on the same WAN. Device and app rankings show network-wide activity during that interval, not what caused a spike.

### WAN inbox and briefings

The WAN inbox works without a microphone. Its daily briefing covers 10 PM to 7 AM on the home clock (up to the current time if earlier). **Since last briefing** starts at the end of the last report viewed in that browser. Set `HOME_TIMEZONE` before starting web. Configure friendly WAN names in `web/lib/fortigate/aliases.ts` before building.

Spoken alerts are off by default. Review the inbox silently for a week before enabling **WAN inbox → Links & spoken alerts**. Set each link to primary, backup (inbox only), or ignored. Quiet hours default to 10 PM–7 AM; snooze pauses speech for an hour. Only one connected, unmuted tab in a browser profile can announce a new primary-link transition, and only while idle. Missed announcements remain in the inbox for 24 hours. No microphone or provider connection is opened automatically.

Expand the source below an answer to check measurements, coverage and chart links. A call-quality comparison aligns probe data with traffic and the reported physical port speed. It cannot establish the call path, ISP capacity or cause of a poor call.

### Interpreting the data

An up SD-WAN probe is degraded above 150 ms latency, 50 ms jitter or 3% packet loss. An explicit down status counts as down. Missing measurements are unknown, not evidence of a healthy link. Three consecutive degraded/down samples open an incident; two consecutive healthy samples indicate recovery.

Security activity is sampled from rolling memory logs. A gap or an empty result does not prove there were no events. Device first-seen time means first observation by this installation, not proof of when a device joined.

## Architecture

The browser calls the Next.js `web` service. **Web calls the FortiGate REST API directly** and shares snapshots between dashboard requests and collection. The `collector` container only schedules authenticated HTTP requests to web; it has no database mount. The optional MCP service is a separate FortiGate client for external integrations.

Run one web process per data directory. DuckDB has one read-write owner; opening it from a second process while web is running can fail. Compose mounts `fortigate-data` at `/app/data` for `fortigate.db` (SQLite settings and users), `metrics.duckdb` (telemetry and reporting) and `secrets.json` (per-install secrets and encryption salt). Back up all three together.

## Prerequisites

1. A FortiGate with REST API access and a read-only API token for live data.
2. Docker with Compose v2, or Node.js 20/22 with npm for local development. Install and run with the same Node major version for native SQLite compatibility.
3. Optional: a key for your chosen voice provider.

### Creating a FortiGate API Token

1. Log into your FortiGate admin console
2. Navigate to **System > Administrators**
3. Click **Create New > REST API Admin**
4. Configure the admin:
   - **Username**: `dashboard-api` (or your choice)
   - **Administrator Profile**: A dedicated read-only profile for the monitored features
   - **PKI Group**: Leave empty for token-based auth
   - **CORS Allow Origin**: No browser access required; web makes server-side requests
   - **Trusted Hosts**: Restrict access to the dashboard server's source address
5. Click **OK** and **copy the API token** shown (you won't see it again!)

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
# Clone the repository
git clone https://github.com/macdad222/fortigate-dashboard.git
cd fortigate-dashboard

# First install only. Keep an existing collector secret if upgrading.
umask 077
test -e .env || echo "COLLECTOR_SECRET_KEY=$(openssl rand -hex 32)" > .env

docker compose up -d --build
docker compose logs -f collector
```

Ensure `.env` contains a nonempty `COLLECTOR_SECRET_KEY`. Open `http://localhost:3002` and complete setup. For remote access, use HTTPS: mount `certs/server-key.pem` and `certs/server-cert.pem` before startup for port `3443`, or terminate TLS at a reverse proxy. Production login cookies are Secure. Keep setup and the HTTP port on a trusted network.

### Option 2: Local Development

```bash
cd web
npm ci
npm run dev
```

Open `http://localhost:3000` and configure the FortiGate during setup. `npm run dev` does not schedule collection. For history, configure `COLLECTOR_SECRET_KEY` in `web/.env.local`, restart dev and schedule the [manual trigger](#manual-collection-trigger) against port `3000`.

### Demo data for local development

The demo flag substitutes dashboard data; it does not bypass authentication or first-run setup. The setup wizard still requires a successful FortiGate connection test. To verify without a firewall or a configured installation, use the [offline tests](#offline-verification).

```bash
cd web
npm ci
NEXT_PUBLIC_USE_DEMO_DATA=true npm run dev
# Access at http://localhost:3000
```

## Deployment

### Local Deployment

The optional `deploy.sh` helpers use the `docker-compose` compatibility command. If only the Compose v2 plugin is installed, use the `docker compose` commands above instead.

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
| `FORTIGATE_API_KEY` | REST API token; web uses saved settings first, MCP uses the environment only | (required for live data) |
| `FORTIGATE_VERIFY_SSL` | FortiGate certificate verification in the optional MCP client | `false` in Compose |
| `GEMINI_API_KEY`, `GROK_API_KEY`, `OPENAI_API_KEY` | Server-side fallback for the selected voice provider | (optional) |
| `DATABASE_PATH` | SQLite database path (users, settings) | `./data/fortigate.db` |
| `METRICS_DB_PATH` | DuckDB metrics database path | `./data/metrics.duckdb` |
| `METRICS_RETENTION_DAYS` | Days of raw 30-second samples to keep | `90` |
| `HOME_TIMEZONE` | IANA time zone for calendar report windows | `America/Chicago` |
| `COLLECTOR_SECRET_KEY` | Bearer token required by `/api/collect` | (required) |
| `JWT_SECRET` | Session signing secret | generated into `data/secrets.json` |
| `ENCRYPTION_SECRET` | Secret for encrypting stored API keys | generated into `data/secrets.json` |
| `NEXT_PUBLIC_USE_DEMO_DATA` | Demo mode; set before starting development or building the browser bundle | `false` |

## Data Collection

The `collector` service waits 30 seconds after startup and between completed `POST /api/collect` requests. Each run:
- Polls the FortiGate once and writes the snapshot to DuckDB: interface counters, SD-WAN health, system resources, client counts and client lists, the device inventory, per-device and per-application traffic, security events (deduplicated), VPN tunnels and hardware sensors
- Records the attempt, reachability and source availability in `collection_attempts` even if the FortiGate is unreachable. Missing samples remain gaps, not zeros
- Once an hour, rolls completed hours up into hourly tables and deletes raw samples older than `METRICS_RETENTION_DAYS`. Hourly rollups are kept indefinitely, so long ranges stay fast

On first use, legacy SQLite bandwidth, SD-WAN and client count history is imported into DuckDB once. The original tables are left in place.

**Settings → Collector & Storage** refreshes every 30 seconds. A poll older than 90 seconds is marked stale. A fresh but unreachable poll means collection ran but the system status request failed. Last reachable time does not imply every data source responded. File sizes include separate write-ahead log (WAL) sizes where present. Readability probes are not integrity checks. Maintenance and rollup timestamps can be pending until the first completed hour.

### Manual Collection Trigger

```bash
# Trigger a collection manually
curl -X POST -H "Authorization: Bearer $COLLECTOR_SECRET_KEY" http://localhost:3002/api/collect
```

## Offline backup and restore

**Stop every writer first** and keep it stopped throughout the operation. The helper copies files; it cannot make a consistent live snapshot. Use one trusted backup set for `fortigate.db`, `metrics.duckdb` and `secrets.json`. Never mix generations: encrypted settings depend on the original encryption key **and** the salt in `secrets.json`. Save any external `JWT_SECRET` and `ENCRYPTION_SECRET` overrides and other deployment configuration separately in secure storage.

For the default local layout, run these commands from the repository root with the app stopped. Use different, private directories for each snapshot. The destination must be new or empty, outside the source.

```bash
node web/scripts/offline-data.mjs backup web/data /secure/backups/dashboard-001
node web/scripts/offline-data.mjs restore /secure/backups/dashboard-001 /secure/recovery/dashboard-001
```

The helper requires all three files, includes SQLite `-wal`/`-journal` and DuckDB `.wal` sidecars when present, and writes a SHA-256 manifest. SQLite rebuilds its `-shm` index. Restore checks the file set and hashes and refuses a nonempty destination. Checksums detect accidental damage, **not** malicious replacement. Protect and encrypt the backup separately; it contains both settings and their decryption material. The helper assumes default filenames in one directory; adapt the offline layout before using it with custom database paths.

For Compose, stop the scheduler and web, retaining their containers. Use a private, empty host backup directory writable by the web image's UID `1001`. This example runs only the helper with networking disabled, reading the stopped web container's mounts:

```bash
docker compose stop collector web
IMAGE=$(docker compose images -q web)
SNAPSHOT=/secure/backups/dashboard-001
docker run --rm --network none --volumes-from fortigate-dashboard:ro \
  -v "$PWD/web/scripts/offline-data.mjs:/offline-data.mjs:ro" \
  -v "$SNAPSHOT:/snapshot" --entrypoint node "$IMAGE" \
  /offline-data.mjs backup /app/data /snapshot
```

For recovery, mount the snapshot read-only and use a **new, unused** volume. With the same `IMAGE` and `SNAPSHOT` variables:

```bash
docker run --rm --network none -v dashboard-recovery-001:/app/data \
  -v "$PWD/web/scripts/offline-data.mjs:/offline-data.mjs:ro" \
  -v "$SNAPSHOT:/snapshot:ro" --entrypoint node "$IMAGE" \
  /offline-data.mjs restore /snapshot /app/data
```

Only after a successful restore, switch the local data directory or set the top-level Compose volume `fortigate-data` to `external: true` with `name: dashboard-recovery-001` (replace its `driver` entry). Ensure the app user owns the restored files. Preserve the original data for rollback. Start web first, verify sign-in, saved settings, history and Settings → Collector & Storage, then start the collector and confirm the poll age advances. For backup only, restart the original services with `docker compose start web collector`. If a transfer fails or is interrupted, do not start against the incomplete target; retry in a fresh directory.

### Offline verification

After `npm ci` in `web/`, run:

```bash
node --import tsx --test tests/fortios.test.ts tests/storage-health.test.ts tests/offline-data.test.ts
```

These tests use synthetic FortiOS responses shared by both parsers and temporary directories for native SQLite and DuckDB. They exercise missing, stale and unreachable polls, reopen both restored databases, compare synthetic install material, and reject incomplete or altered backups. No appliance, live volume, provider key or running container is needed.

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/fortigate` | GET | Fetch current dashboard data |
| `/api/history` | GET | Fetch historical trend data |
| `/api/analytics` | GET | Historical reports for the Insights page and voice agent |
| `/api/monitor` | GET | Collector heartbeat, WAN notices, incident intervals, briefings and call-quality comparisons |
| `/api/export` | GET | Download a metrics table as CSV |
| `/api/collect` | POST | Trigger data collection (requires `COLLECTOR_SECRET_KEY`) |
| `/api/health/storage` | GET | Signed-in storage status, collector age, reachability, retention, schema and maintenance metadata |
| `/api/devices` | GET/PATCH | Search inventory or edit a device nickname |
| `/api/voice/session` | POST | Obtain a short-lived session for the configured voice provider |
| `/api/settings` | GET/POST | Application settings |
| `/api/auth/login` | POST | User authentication |

The dashboard normally requires a signed-in session after setup. Setup and authentication have separate routes; collection uses a bearer token. The storage status endpoint always requires a session and does not return paths, settings, raw source payloads or database errors.

### Query Parameters

**`/api/history`**:
- `range`: Time range (`1h`, `6h`, `24h`, `7d`, `30d`, `90d`)
- `interface`: Filter by interface name
- `period`: `today`, `yesterday`, `overnight`, `this_week`, `last_week`, `this_month` or `last_month` in the home time zone (weeks start Monday). Alternatively supply ISO `start` and exclusive `end` timestamps, up to 90 days apart.
- `mode`: Omit for chart points. `history`, `compare`, `anomalies` and `chart` return bandwidth summaries for configured WANs.

**`/api/analytics`**:
- `report`: `wan-sla`, `top-devices`, `top-apps`, `new-devices`, `threats` or `system`
- `range`: Same values as `/api/history`
- `period`: Calendar windows include `today`, `yesterday` and `overnight`; alternatively supply ISO `start` and `end` timestamps (maximum 90 days)
- `limit`: Rows for top-N reports (1–50)

**`/api/export`**:
- `table`: DuckDB table name, e.g. `interface_metrics`, `sdwan_metrics`, `device_traffic`, `security_events`
- `range`: Same values as `/api/history`

## Optional MCP Server

Set `FORTIGATE_HOST` and `FORTIGATE_API_KEY` in the Compose environment; this service does not read dashboard settings. Run `docker compose --profile mcp up -d --build` to include the HTTP wrapper. Stop it with `docker compose --profile mcp stop fortigate-mcp` if previously enabled. The wrapper publishes `127.0.0.1:3001` (`/health`, `/api/tool/<name>`); it has no dashboard authentication. Do not expose it publicly.

For a native MCP client using stdio, install and build in `fortigate-mcp/` with `npm install` and `npm run build`, then launch `node dist/index.js` with the FortiGate environment. Both transports expose these tools:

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

Prefer a trusted FortiGate certificate. `FORTIGATE_VERIFY_SSL` controls the MCP client, not web's native fetch calls. The supplied Compose web service disables Node TLS verification process-wide for compatibility with self-signed devices; this also affects other outbound requests. For verified connections remove that override and supply a trusted CA (for example, `NODE_EXTRA_CA_CERTS` pointing at a mounted CA file).

### Voice Agent Not Working

1. Check that voice is enabled and the selected provider has a configured key
2. Check browser microphone permissions
3. Use HTTPS for microphone access on non-localhost
4. Check browser console for errors

### No Historical Data

Ensure the data collector is running:
```bash
docker compose logs collector
```

### Change Password

Use Settings → Security while signed in. Do not remove the data volume to reset authentication; it also contains history and the install encryption material.

## Tech Stack

- **Frontend**: Next.js 14, React, Tailwind CSS, Recharts
- **Backend**: Next.js API Routes, DuckDB (`@duckdb/node-api`) for metrics, better-sqlite3 for users and settings
- **Voice AI**: Gemini Live, Grok or OpenAI Realtime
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
