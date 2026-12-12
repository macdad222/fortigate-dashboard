'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Suspense, useState } from 'react'
import { usePathname } from 'next/navigation'
import { VoiceAgent } from './components/VoiceAgent'

export function Providers({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000, // 30 seconds
            refetchInterval: 60 * 1000, // Refetch every minute
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>
      {path === '/' || path === '/insights' ? (
        <Suspense fallback={<p className="p-6 text-slate-400">Loading dashboard…</p>}>
          <div className="px-6 pt-4"><VoiceAgent /></div>
          {children}
        </Suspense>
      ) : children}
    </QueryClientProvider>
  )
}

