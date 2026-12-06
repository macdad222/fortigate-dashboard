#!/bin/bash
# deploy.sh - Build locally or deploy to Google Cloud
# Usage: ./deploy.sh [command]

set -e

# ============================================
# CONFIGURATION - Update these values
# ============================================
PROJECT_ID="${GCP_PROJECT_ID:-myfortidashboard}"
ZONE="${GCP_ZONE:-us-central1-a}"
VM_NAME="${GCP_VM_NAME:-fortigate-dashboard}"
GITHUB_REPO="https://github.com/macdad222/fortigate-dashboard.git"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${BLUE}==>${NC} $1"
}

print_success() {
    echo -e "${GREEN}✅${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠️${NC} $1"
}

print_error() {
    echo -e "${RED}❌${NC} $1"
}

# Generates COLLECTOR_SECRET_KEY in .env if it is missing or empty.
# The same snippet runs on the GCP VM in cmd_gcp_deploy.
ENSURE_COLLECTOR_SECRET='
    touch .env
    if ! grep -qE "^COLLECTOR_SECRET_KEY=.+" .env; then
        sed -i.bak "/^COLLECTOR_SECRET_KEY=/d" .env && rm -f .env.bak
        [ -n "$(tail -c1 .env)" ] && echo >> .env
        echo "COLLECTOR_SECRET_KEY=$(openssl rand -hex 32)" >> .env
        echo "Generated COLLECTOR_SECRET_KEY in .env"
    fi
'

# ============================================
# COMMANDS
# ============================================

cmd_local() {
    print_status "Building and running locally..."
    eval "$ENSURE_COLLECTOR_SECRET"
    docker-compose up --build -d
    print_success "Running at http://localhost:3002"
    print_success "HTTPS at https://localhost:3443"
    echo ""
    echo "Commands:"
    echo "  docker-compose logs -f     # View logs"
    echo "  docker-compose down        # Stop"
    echo "  docker-compose restart     # Restart"
}

cmd_local_stop() {
    print_status "Stopping local containers..."
    docker-compose down
    print_success "Stopped"
}

cmd_local_logs() {
    docker-compose logs -f
}

cmd_gcp_setup() {
    print_status "Setting up Google Cloud VM..."
    
    # Check if gcloud is installed
    if ! command -v gcloud &> /dev/null; then
        print_error "gcloud CLI not installed. Install from: https://cloud.google.com/sdk/docs/install"
        exit 1
    fi
    
    # Check if logged in
    if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" | head -1 &> /dev/null; then
        print_warning "Not logged in to gcloud. Running 'gcloud auth login'..."
        gcloud auth login
    fi
    
    print_status "Creating VM: $VM_NAME in $ZONE..."
    gcloud compute instances create "$VM_NAME" \
        --project="$PROJECT_ID" \
        --zone="$ZONE" \
        --machine-type=e2-small \
        --image-family=ubuntu-2204-lts \
        --image-project=ubuntu-os-cloud \
        --boot-disk-size=20GB \
        --tags=http-server,https-server \
        --metadata=startup-script='#!/bin/bash
            apt-get update
            apt-get install -y docker.io docker-compose git
            systemctl enable docker
            systemctl start docker
            usermod -aG docker $USER
        '
    
    print_status "Creating firewall rules..."
    gcloud compute firewall-rules create allow-fortigate-dashboard \
        --project="$PROJECT_ID" \
        --allow tcp:3002,tcp:3443 \
        --target-tags=http-server \
        --description="Allow FortiGate Dashboard ports" 2>/dev/null || \
        print_warning "Firewall rule already exists (OK)"
    
    print_success "VM created! Wait ~2 minutes for startup script to complete."
    echo ""
    echo "Next steps:"
    echo "  1. Create .env file on the VM with your API keys"
    echo "  2. Run: ./deploy.sh gcp-deploy"
}

cmd_gcp_deploy() {
    print_status "Deploying to Google Cloud VM..."
    
    # Get VM IP
    IP=$(gcloud compute instances describe "$VM_NAME" \
        --zone="$ZONE" \
        --project="$PROJECT_ID" \
        --format='get(networkInterfaces[0].accessConfigs[0].natIP)' 2>/dev/null)
    
    if [ -z "$IP" ]; then
        print_error "VM not found. Run './deploy.sh gcp-setup' first."
        exit 1
    fi
    
    print_status "Connecting to $VM_NAME ($IP)..."
    
    gcloud compute ssh "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID" --command="
        set -e
        
        # Clone or update repo
        if [ -d fortigate-dashboard ]; then
            echo 'Updating existing repo...'
            cd fortigate-dashboard
            git pull
        else
            echo 'Cloning repo...'
            git clone $GITHUB_REPO
            cd fortigate-dashboard
        fi
        
        # Check for .env file
        if [ ! -f .env ]; then
            echo ''
            echo '⚠️  No .env file found!'
            echo 'Create one with: nano .env'
            echo 'Required variables:'
            echo '  FORTIGATE_HOST=your.fortigate.ip'
            echo '  FORTIGATE_API_KEY=your_api_key'
            echo '  GEMINI_API_KEY=your_gemini_key'
            echo ''
            exit 1
        fi

        $ENSURE_COLLECTOR_SECRET
        
        # Build and run
        echo 'Building and starting containers...'
        sudo docker-compose up --build -d
        
        echo ''
        echo '✅ Deployment complete!'
    "
    
    print_success "Deployed to http://$IP:3002"
    print_success "HTTPS: https://$IP:3443"
}

cmd_gcp_ssh() {
    print_status "Connecting to GCP VM..."
    gcloud compute ssh "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID"
}

cmd_gcp_logs() {
    print_status "Fetching logs from GCP..."
    gcloud compute ssh "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID" --command="
        cd fortigate-dashboard 2>/dev/null && sudo docker-compose logs -f || echo 'Project not deployed yet'
    "
}

cmd_gcp_status() {
    print_status "Checking GCP VM status..."
    
    # Get VM info
    VM_INFO=$(gcloud compute instances describe "$VM_NAME" \
        --zone="$ZONE" \
        --project="$PROJECT_ID" \
        --format='value(status,networkInterfaces[0].accessConfigs[0].natIP)' 2>/dev/null)
    
    if [ -z "$VM_INFO" ]; then
        print_warning "VM '$VM_NAME' not found"
        return
    fi
    
    STATUS=$(echo "$VM_INFO" | cut -f1)
    IP=$(echo "$VM_INFO" | cut -f2)
    
    echo "VM Name:  $VM_NAME"
    echo "Status:   $STATUS"
    echo "IP:       $IP"
    echo "URL:      http://$IP:3002"
    echo "HTTPS:    https://$IP:3443"
}

cmd_gcp_stop() {
    print_status "Stopping GCP VM (saves money, keeps data)..."
    gcloud compute instances stop "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID"
    print_success "VM stopped. Run './deploy.sh gcp-start' to restart."
}

cmd_gcp_start() {
    print_status "Starting GCP VM..."
    gcloud compute instances start "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID"
    
    # Wait for IP
    sleep 5
    IP=$(gcloud compute instances describe "$VM_NAME" \
        --zone="$ZONE" \
        --project="$PROJECT_ID" \
        --format='get(networkInterfaces[0].accessConfigs[0].natIP)')
    
    print_success "VM started at http://$IP:3002"
    print_warning "Containers may need ~30 seconds to start"
}

cmd_gcp_destroy() {
    print_warning "This will permanently delete the VM and all data!"
    read -p "Are you sure? (yes/no): " confirm
    
    if [ "$confirm" = "yes" ]; then
        print_status "Deleting GCP VM..."
        gcloud compute instances delete "$VM_NAME" --zone="$ZONE" --project="$PROJECT_ID" --quiet
        print_success "VM deleted"
    else
        echo "Cancelled"
    fi
}

cmd_help() {
    echo "FortiGate Dashboard - Deployment Script"
    echo ""
    echo "Usage: ./deploy.sh [command]"
    echo ""
    echo "Local Commands:"
    echo "  local          Build and run locally with Docker"
    echo "  local-stop     Stop local containers"
    echo "  local-logs     View local container logs"
    echo ""
    echo "Google Cloud Commands:"
    echo "  gcp-setup      Create a new GCP VM (one-time)"
    echo "  gcp-deploy     Deploy/update to GCP VM"
    echo "  gcp-ssh        SSH into GCP VM"
    echo "  gcp-logs       View logs on GCP VM"
    echo "  gcp-status     Check GCP VM status and IP"
    echo "  gcp-stop       Stop GCP VM (saves money)"
    echo "  gcp-start      Start stopped GCP VM"
    echo "  gcp-destroy    Delete GCP VM permanently"
    echo ""
    echo "Configuration (set via environment variables):"
    echo "  GCP_PROJECT_ID  - Google Cloud project ID (current: $PROJECT_ID)"
    echo "  GCP_ZONE        - Compute zone (current: $ZONE)"
    echo "  GCP_VM_NAME     - VM instance name (current: $VM_NAME)"
    echo ""
    echo "Examples:"
    echo "  ./deploy.sh local                    # Run locally"
    echo "  GCP_PROJECT_ID=my-proj ./deploy.sh gcp-setup  # Setup with custom project"
}

# ============================================
# MAIN
# ============================================

case "${1:-help}" in
    local)       cmd_local ;;
    local-stop)  cmd_local_stop ;;
    local-logs)  cmd_local_logs ;;
    gcp-setup)   cmd_gcp_setup ;;
    gcp-deploy)  cmd_gcp_deploy ;;
    gcp-ssh)     cmd_gcp_ssh ;;
    gcp-logs)    cmd_gcp_logs ;;
    gcp-status)  cmd_gcp_status ;;
    gcp-stop)    cmd_gcp_stop ;;
    gcp-start)   cmd_gcp_start ;;
    gcp-destroy) cmd_gcp_destroy ;;
    help|--help|-h) cmd_help ;;
    *)
        print_error "Unknown command: $1"
        echo ""
        cmd_help
        exit 1
        ;;
esac

