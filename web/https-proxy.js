#!/usr/bin/env node

/**
 * HTTPS Proxy for FortiGate Dashboard
 * 
 * This runs alongside the Next.js standalone server and provides HTTPS access.
 * The standalone Next.js server runs on HTTP (port 3000), and this proxy
 * forwards HTTPS requests (port 3443) to it.
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const httpsPort = parseInt(process.env.HTTPS_PORT || '3443', 10);
const httpTarget = `http://127.0.0.1:${process.env.PORT || 3000}`;

// Certificate paths
const CERT_DIR = path.join(process.cwd(), 'certs');
const KEY_FILE = path.join(CERT_DIR, 'server-key.pem');
const CERT_FILE = path.join(CERT_DIR, 'server-cert.pem');

// Check if certificates exist
if (!fs.existsSync(KEY_FILE) || !fs.existsSync(CERT_FILE)) {
  console.log('⚠️  SSL certificates not found in /app/certs/');
  console.log('   HTTPS server not started.');
  console.log('   To enable HTTPS:');
  console.log('   1. Run ./scripts/generate-ssl.sh on your host');
  console.log('   2. Mount the certs folder: -v ./certs:/app/certs:ro');
  process.exit(0);
}

// Load certificates
const httpsOptions = {
  key: fs.readFileSync(KEY_FILE),
  cert: fs.readFileSync(CERT_FILE),
};

console.log('🔐 SSL certificates loaded');

// Create HTTPS proxy server
const server = https.createServer(httpsOptions, (clientReq, clientRes) => {
  const options = {
    hostname: '127.0.0.1',
    port: process.env.PORT || 3000,
    path: clientReq.url,
    method: clientReq.method,
    headers: {
      ...clientReq.headers,
      // Preserve original host for Next.js
      'x-forwarded-host': clientReq.headers.host,
      'x-forwarded-proto': 'https',
    },
  };

  const proxy = http.request(options, (res) => {
    clientRes.writeHead(res.statusCode, res.headers);
    res.pipe(clientRes, { end: true });
  });

  proxy.on('error', (err) => {
    console.error('Proxy error:', err.message);
    clientRes.writeHead(502);
    clientRes.end('Bad Gateway');
  });

  clientReq.pipe(proxy, { end: true });
});

server.listen(httpsPort, '0.0.0.0', () => {
  console.log(`🔒 HTTPS proxy running on port ${httpsPort}`);
  console.log(`   Forwarding to ${httpTarget}`);
});

