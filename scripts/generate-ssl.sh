#!/bin/bash

#######################################################################
# Self-Signed CA + Server Certificate Generator
# For FortiGate Dashboard HTTPS
#######################################################################

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
CERTS_DIR="$PROJECT_DIR/certs"

# Certificate settings
CA_DAYS=3650        # CA valid for 10 years
SERVER_DAYS=730     # Server cert valid for 2 years
CA_NAME="FortiGate Dashboard Home CA"
SERVER_NAME="FortiGate Dashboard"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}"
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║     FortiGate Dashboard - SSL Certificate Generator           ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

# Create certs directory
mkdir -p "$CERTS_DIR"
cd "$CERTS_DIR"

# Check if CA already exists
if [ -f "rootCA.pem" ] && [ -f "rootCA-key.pem" ]; then
    echo -e "${YELLOW}⚠️  CA certificate already exists.${NC}"
    read -p "Do you want to regenerate it? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "Keeping existing CA..."
        SKIP_CA=true
    else
        SKIP_CA=false
    fi
else
    SKIP_CA=false
fi

#######################################################################
# Step 1: Create Certificate Authority
#######################################################################

if [ "$SKIP_CA" = false ]; then
    echo -e "\n${GREEN}📜 Step 1: Creating Certificate Authority...${NC}\n"

    # Generate CA private key
    openssl genrsa -out rootCA-key.pem 4096 2>/dev/null
    echo "   ✓ Generated CA private key (rootCA-key.pem)"

    # Generate CA certificate
    openssl req -x509 -new -nodes -key rootCA-key.pem \
        -sha256 -days $CA_DAYS -out rootCA.pem \
        -subj "/C=US/ST=Home/L=Home/O=Home Lab/CN=$CA_NAME" 2>/dev/null
    echo "   ✓ Generated CA certificate (rootCA.pem)"
    echo -e "   ${YELLOW}⚡ Valid for $CA_DAYS days ($(echo "$CA_DAYS / 365" | bc) years)${NC}"
fi

#######################################################################
# Step 2: Get IP addresses for the certificate
#######################################################################

echo -e "\n${GREEN}🌐 Step 2: Configuring Server Certificate...${NC}\n"

# Get local IP addresses
echo "   Detecting local IP addresses..."
LOCAL_IPS=$(ifconfig 2>/dev/null | grep "inet " | grep -v 127.0.0.1 | awk '{print $2}' | head -5)

echo ""
echo "   The server certificate will be valid for:"
echo "   - localhost"
echo "   - 127.0.0.1"
for ip in $LOCAL_IPS; do
    echo "   - $ip"
done

# Ask for additional IPs
echo ""
read -p "   Add additional IPs/hostnames? (comma-separated, or press Enter to skip): " EXTRA_HOSTS

#######################################################################
# Step 3: Create Server Certificate
#######################################################################

echo -e "\n${GREEN}🔐 Step 3: Creating Server Certificate...${NC}\n"

# Build SAN (Subject Alternative Names) list
SAN_CONFIG="[req]
distinguished_name = req_distinguished_name
req_extensions = v3_req
prompt = no

[req_distinguished_name]
CN = $SERVER_NAME

[v3_req]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = fortigate-dashboard
DNS.3 = fortigate-dashboard.local
IP.1 = 127.0.0.1"

# Add detected IPs
IP_NUM=2
for ip in $LOCAL_IPS; do
    SAN_CONFIG="$SAN_CONFIG
IP.$IP_NUM = $ip"
    ((IP_NUM++))
done

# Add extra hosts
DNS_NUM=4
if [ -n "$EXTRA_HOSTS" ]; then
    IFS=',' read -ra HOSTS <<< "$EXTRA_HOSTS"
    for host in "${HOSTS[@]}"; do
        host=$(echo "$host" | xargs)  # trim whitespace
        if [[ $host =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
            SAN_CONFIG="$SAN_CONFIG
IP.$IP_NUM = $host"
            ((IP_NUM++))
        else
            SAN_CONFIG="$SAN_CONFIG
DNS.$DNS_NUM = $host"
            ((DNS_NUM++))
        fi
    done
fi

# Write config file
echo "$SAN_CONFIG" > server.cnf
echo "   ✓ Created certificate config (server.cnf)"

# Generate server private key
openssl genrsa -out server-key.pem 2048 2>/dev/null
echo "   ✓ Generated server private key (server-key.pem)"

# Generate CSR
openssl req -new -key server-key.pem -out server.csr -config server.cnf 2>/dev/null
echo "   ✓ Generated certificate signing request (server.csr)"

# Sign with CA
openssl x509 -req -in server.csr -CA rootCA.pem -CAkey rootCA-key.pem \
    -CAcreateserial -out server-cert.pem -days $SERVER_DAYS \
    -extfile server.cnf -extensions v3_req 2>/dev/null
echo "   ✓ Generated server certificate (server-cert.pem)"
echo -e "   ${YELLOW}⚡ Valid for $SERVER_DAYS days ($(echo "$SERVER_DAYS / 365" | bc) years)${NC}"

# Clean up temporary files
rm -f server.csr server.cnf rootCA.srl

#######################################################################
# Summary and Instructions
#######################################################################

echo -e "\n${GREEN}════════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ SSL Certificates Generated Successfully!${NC}"
echo -e "${GREEN}════════════════════════════════════════════════════════════════${NC}"

echo -e "\n${BLUE}📁 Certificate Files:${NC}"
echo "   $CERTS_DIR/"
echo "   ├── rootCA.pem         (CA certificate - distribute to devices)"
echo "   ├── rootCA-key.pem     (CA private key - KEEP SECRET!)"
echo "   ├── server-cert.pem    (Server certificate)"
echo "   └── server-key.pem     (Server private key)"

echo -e "\n${BLUE}🖥️  Trust on macOS:${NC}"
echo "   1. Double-click: $CERTS_DIR/rootCA.pem"
echo "   2. Add to 'System' keychain"
echo "   3. Open Keychain Access → System → Find '$CA_NAME'"
echo "   4. Double-click → Trust → 'Always Trust'"
echo ""
echo "   Or run this command:"
echo -e "   ${YELLOW}sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain $CERTS_DIR/rootCA.pem${NC}"

echo -e "\n${BLUE}📱 Trust on iPhone:${NC}"
echo "   1. Transfer rootCA.pem to your iPhone (AirDrop, email, etc.)"
echo "   2. Settings → General → VPN & Device Management"
echo "   3. Tap the profile → Install"
echo "   4. Settings → General → About → Certificate Trust Settings"
echo "   5. Enable full trust for '$CA_NAME'"

echo -e "\n${BLUE}🪟  Trust on Windows:${NC}"
echo "   1. Double-click rootCA.pem"
echo "   2. Install Certificate → Local Machine → Next"
echo "   3. 'Place all certificates in the following store'"
echo "   4. Browse → 'Trusted Root Certification Authorities' → OK"

echo -e "\n${BLUE}🐧 Trust on Linux:${NC}"
echo "   sudo cp $CERTS_DIR/rootCA.pem /usr/local/share/ca-certificates/fortigate-dashboard-ca.crt"
echo "   sudo update-ca-certificates"

echo -e "\n${BLUE}🐳 Next Steps for Docker:${NC}"
echo "   1. Rebuild Docker: docker-compose build web"
echo "   2. Restart: docker-compose up -d"
echo "   3. Access HTTPS: https://localhost:3443 or https://<your-ip>:3443"

echo ""

