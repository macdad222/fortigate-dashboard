#!/bin/sh

# Start FortiGate Dashboard with optional HTTPS

echo "🚀 Starting FortiGate Dashboard..."

# Start the HTTPS proxy in the background if certs exist
if [ -f "/app/certs/server-key.pem" ] && [ -f "/app/certs/server-cert.pem" ]; then
  echo "🔐 SSL certificates found, starting HTTPS proxy..."
  node /app/https-proxy.js &
  HTTPS_PID=$!
else
  echo "💡 No SSL certificates found. HTTPS disabled."
  echo "   To enable HTTPS, mount certificates to /app/certs/"
fi

# Start the main Next.js server (blocking)
exec node /app/server.js

