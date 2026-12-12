export interface SDWanHealth {
  name: string;
  interface: string;
  status: string;
  latency: number;
  jitter: number;
  packet_loss: number;
  sla_targets_met: string[];
}

function member(name: string, iface: string, metrics: Partial<SDWanHealth>): SDWanHealth {
  const complete = [metrics.latency, metrics.jitter, metrics.packet_loss].every(Number.isFinite);
  return {
    name,
    interface: iface,
    status: metrics.status === 'down' ? 'down' : complete ? metrics.status || 'unknown' : 'unknown',
    latency: metrics.latency || 0,
    jitter: metrics.jitter || 0,
    packet_loss: metrics.packet_loss || 0,
    sla_targets_met: metrics.sla_targets_met || [],
  };
}

// This package builds independently of web. Shared fixtures in web/tests pin
// the FortiOS 7.x health-check -> interface -> metrics contract to both parsers.
export function normalizeSDWan(response: { results?: unknown } | null): SDWanHealth[] {
  const results = response?.results;
  if (!results || typeof results !== 'object') return [];

  // Retain support for the older MCP array representation.
  if (Array.isArray(results)) {
    return results.flatMap(check => Array.isArray(check?.members)
      ? check.members.map((item: Partial<SDWanHealth>) =>
          member(check.name || 'Unknown', item.interface || 'Unknown', item))
      : []);
  }

  const health: SDWanHealth[] = [];
  for (const [name, interfaces] of Object.entries(results)) {
    if (!interfaces || typeof interfaces !== 'object') continue;
    for (const [iface, metrics] of Object.entries(interfaces)) {
      if (metrics && typeof metrics === 'object') health.push(member(name, iface, metrics));
    }
  }
  return health;
}
