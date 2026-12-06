// Friendly display names for FortiGate interfaces. Metrics are stored under the
// raw FortiGate name so renaming an alias never splits an interface's history.
export const INTERFACE_ALIASES: Record<string, string> = {
  wan1: 'FiberInternet',
  a: 'SpectrumInternet',
  port1: 'Starlink',
}

export function interfaceDisplayName(rawName: string): string {
  return INTERFACE_ALIASES[rawName] || rawName
}

export function interfaceRawName(displayName: string): string {
  const match = Object.entries(INTERFACE_ALIASES).find(([, alias]) => alias === displayName)
  return match ? match[0] : displayName
}
