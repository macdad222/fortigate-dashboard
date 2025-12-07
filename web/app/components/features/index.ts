/**
 * MODULAR FEATURES
 * 
 * Each feature can be independently removed by:
 * 1. Deleting its component file
 * 2. Removing its export below
 * 3. Removing its type from lib/types.ts
 * 4. Removing its API call from api/fortigate/route.ts
 * 5. Removing its usage from page.tsx
 */

// Feature 1: DHCP Leases - Hostname resolution for IPs
export { DHCPLeases } from './DHCPLeases'

// Feature 2: Security Logs - IPS/AV/WebFilter threats
export { SecurityLogs } from './SecurityLogs'

// Feature 3: VPN Status - IPsec + SSL VPN
export { VPNStatus } from './VPNStatus'

// Feature 4: Sessions Summary - Active connections
export { SessionsSummary } from './SessionsSummary'

// Feature 5: Hardware Sensors - CPU temp, fans
export { HardwareSensors } from './HardwareSensors'

