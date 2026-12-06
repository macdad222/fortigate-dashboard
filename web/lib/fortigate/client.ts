import { getAllSettings } from '@/lib/settings'

export interface FortiGateConfig {
  host: string
  apiKey: string
}

const REQUEST_TIMEOUT_MS = 30000

// Settings saved through the UI take priority over environment variables
export function getFortiGateConfig(): FortiGateConfig {
  try {
    const settings = getAllSettings()
    return {
      host: settings.fortigateHost || process.env.FORTIGATE_HOST || 'localhost',
      apiKey: settings.fortigateApiKey || process.env.FORTIGATE_API_KEY || '',
    }
  } catch {
    return {
      host: process.env.FORTIGATE_HOST || 'localhost',
      apiKey: process.env.FORTIGATE_API_KEY || '',
    }
  }
}

// Returns the parsed JSON body, or null on any HTTP, network or timeout error
export async function fortigateGet(endpoint: string, config: FortiGateConfig = getFortiGateConfig()): Promise<any> {
  const url = `https://${config.host}${endpoint}`
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    })

    if (!response.ok) {
      console.log(`FortiGate API ${endpoint} returned ${response.status}`)
      return null
    }

    return await response.json()
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      console.error(`FortiGate API ${endpoint} timed out`)
    } else {
      console.error(`Error calling FortiGate API ${endpoint}:`, error?.message || error)
    }
    return null
  } finally {
    clearTimeout(timeoutId)
  }
}
