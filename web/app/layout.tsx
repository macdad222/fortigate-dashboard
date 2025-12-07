import type { Metadata } from 'next'
import './globals.css'
import { Providers } from './providers'

export const metadata: Metadata = {
  title: 'FortiGate Dashboard',
  description: 'Real-time monitoring dashboard for FortiGate firewall',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <Providers>
          <div className="min-h-screen grid-pattern">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  )
}

