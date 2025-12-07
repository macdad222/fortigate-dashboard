#!/usr/bin/env node

/**
 * Self-signed SSL Certificate Generator
 * Generates a self-signed certificate for local HTTPS development/deployment
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CERT_DIR = path.join(process.cwd(), 'certs');
const KEY_FILE = path.join(CERT_DIR, 'key.pem');
const CERT_FILE = path.join(CERT_DIR, 'cert.pem');

// Certificate validity in days
const VALIDITY_DAYS = 365;

// Get local IP addresses for SAN
function getLocalIPs() {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  const ips = ['127.0.0.1'];
  
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      // Skip internal and non-IPv4 addresses
      if (!net.internal && net.family === 'IPv4') {
        ips.push(net.address);
      }
    }
  }
  
  return ips;
}

function generateCertificate() {
  console.log('🔐 Generating self-signed SSL certificate...\n');

  // Create certs directory if it doesn't exist
  if (!fs.existsSync(CERT_DIR)) {
    fs.mkdirSync(CERT_DIR, { recursive: true });
    console.log(`📁 Created directory: ${CERT_DIR}`);
  }

  // Check if certificates already exist
  if (fs.existsSync(KEY_FILE) && fs.existsSync(CERT_FILE)) {
    console.log('⚠️  Certificates already exist. Use --force to regenerate.\n');
    
    if (!process.argv.includes('--force')) {
      console.log(`   Key:  ${KEY_FILE}`);
      console.log(`   Cert: ${CERT_FILE}`);
      return;
    }
    
    console.log('🔄 Regenerating certificates...\n');
  }

  const localIPs = getLocalIPs();
  const hostname = require('os').hostname();

  // Build SAN (Subject Alternative Names) for the certificate
  const sanEntries = [
    'DNS:localhost',
    `DNS:${hostname}`,
    'DNS:fortigate-dashboard',
    ...localIPs.map(ip => `IP:${ip}`)
  ];

  console.log('📋 Certificate will be valid for:');
  console.log(`   - localhost`);
  console.log(`   - ${hostname}`);
  localIPs.forEach(ip => console.log(`   - ${ip}`));
  console.log('');

  // Create OpenSSL config for SAN support
  const opensslConfig = `
[req]
default_bits = 2048
prompt = no
default_md = sha256
x509_extensions = v3_req
distinguished_name = dn

[dn]
C = US
ST = State
L = City
O = FortiGate Dashboard
OU = Self-Signed
CN = FortiGate Dashboard

[v3_req]
subjectAltName = @alt_names
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
${sanEntries.map((san, i) => {
  const [type, value] = san.split(':');
  const prefix = type === 'DNS' ? 'DNS' : 'IP';
  return `${prefix}.${i + 1} = ${value}`;
}).join('\n')}
`;

  const configPath = path.join(CERT_DIR, 'openssl.cnf');
  fs.writeFileSync(configPath, opensslConfig);

  try {
    // Generate private key and certificate
    execSync(
      `openssl req -x509 -nodes -days ${VALIDITY_DAYS} -newkey rsa:2048 ` +
      `-keyout "${KEY_FILE}" -out "${CERT_FILE}" ` +
      `-config "${configPath}"`,
      { stdio: 'pipe' }
    );

    // Clean up config file
    fs.unlinkSync(configPath);

    console.log('✅ Certificate generated successfully!\n');
    console.log(`   Key:  ${KEY_FILE}`);
    console.log(`   Cert: ${CERT_FILE}`);
    console.log(`   Valid for: ${VALIDITY_DAYS} days\n`);

    console.log('📝 To trust this certificate on your devices:');
    console.log('');
    console.log('   macOS:');
    console.log(`   1. Double-click ${CERT_FILE}`);
    console.log('   2. Add to "System" keychain');
    console.log('   3. Find "FortiGate Dashboard" in Keychain Access');
    console.log('   4. Double-click → Trust → "Always Trust"');
    console.log('');
    console.log('   Windows:');
    console.log(`   1. Double-click ${CERT_FILE}`);
    console.log('   2. Install Certificate → Local Machine');
    console.log('   3. Place in "Trusted Root Certification Authorities"');
    console.log('');
    console.log('   iOS:');
    console.log(`   1. Email or AirDrop ${CERT_FILE} to your device`);
    console.log('   2. Settings → General → VPN & Device Management → Install');
    console.log('   3. Settings → General → About → Certificate Trust Settings → Enable');
    console.log('');

  } catch (error) {
    console.error('❌ Failed to generate certificate:', error.message);
    console.error('');
    console.error('Make sure OpenSSL is installed:');
    console.error('   macOS: brew install openssl');
    console.error('   Ubuntu: sudo apt-get install openssl');
    console.error('   Windows: Download from https://slproweb.com/products/Win32OpenSSL.html');
    process.exit(1);
  }
}

generateCertificate();

