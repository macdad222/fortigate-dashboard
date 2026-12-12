'use client'

import { useQuery } from '@tanstack/react-query'

function macKey(mac: string) {
  return mac.trim().toLowerCase().replace(/[:-]/g, '')
}

export function useDeviceNames(enabled: boolean) {
  const { data } = useQuery({
    queryKey: ['devices', 'nicknames'],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/devices?nicknames=1', { signal })
      if (!response.ok) return null
      const { devices }: { devices: { mac: string; nickname: string }[] } = await response.json()
      return new Map(devices.map(device => [macKey(device.mac), device.nickname]))
    },
  })
  return <T extends { mac?: string; hostname?: string }>(device: T): T => {
    const nickname = device.mac && data?.get(macKey(device.mac))
    return nickname ? { ...device, hostname: nickname } : device
  }
}
