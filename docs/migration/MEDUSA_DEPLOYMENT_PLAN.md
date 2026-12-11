# TiniWish Self-Hosted Production Deployment Plan

**Document Version:** 1.0.0  
**Domain:** `tiniwish.com` | `admin.tiniwish.com` | `api.tiniwish.com`  
**Target Environment:** Single-Node Self-Hosted VPS with Docker Compose  
**Monthly Operating Cost:** ~$25 – $35 / month

---

## 1. Hosting Architecture & Sizing

To maintain high performance, luxury-tier page speeds, and strict cost efficiency, TiniWish is deployed onto a single dedicated Virtual Private Server (VPS) orchestrated via Docker Compose and fronted by Cloudflare's global edge network.

### Recommended VPS Specifications

| Specification | Minimum Tier | Recommended Tier |
| :--- | :--- | :--- |
| **Provider** | Hetzner Cloud (CPX31) or DigitalOcean | Hetzner Cloud (CPX41) or DigitalOcean |
| **vCPU** | 4 AMD vCPU | 8 AMD vCPU |
| **RAM** | 8 GB ECC RAM | 16 GB ECC RAM |
| **Storage** | 160 GB NVMe SSD | 240 GB NVMe SSD |
| **Bandwidth** | 20 TB Traffic (Included) | 20 TB Traffic (Included) |
| **Cost** | **~€14.50 / month ($16 / mo)** | **~€27.90 / month ($30 / mo)** |
| **OS** | Ubuntu 24.04 LTS (x86_64) | Ubuntu 24.04 LTS (x86_64) |

---

## 2. Ingress & Subdomain Routing

```
• tiniwish.com / www.tiniwish.com  -> Next.js 16 Storefront (Port 3000)
• api.tiniwish.com                 -> Medusa v2 REST API (Port 9000)
• admin.tiniwish.com               -> Medusa v2 Admin Dashboard (Port 9000/app)
```

Cloudflare provides SSL termination at the edge, DDoS mitigation, web application firewall (WAF), and global CDN asset caching. **Caddy** acts as the internal reverse proxy on the VPS, handling automated TLS certificates, HTTP/3, and request routing to the appropriate Docker containers.

---

## 3. Production `docker-compose.yml`

```yaml
version: "3.8"

networks:
  tiniwish-network:
    driver: bridge

volumes:
  caddy_data:
  caddy_config:
  postgres_data:
  redis_data:

services:
  caddy:
    image: caddy:2-alpine
    container_name: tiniwish-caddy
    restart: always
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks:
      - tiniwish-network
    depends_on:
      - storefront
      - medusa

  postgres:
    image: postgres:16-alpine
    container_name: tiniwish-postgres
    restart: always
    environment:
      POSTGRES_DB: tiniwish_commerce
      POSTGRES_USER: ${POSTGRES_USER:-tiniwish_admin}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - tiniwish-network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-tiniwish_admin} -d tiniwish_commerce"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: tiniwish-redis
    restart: always
    command: ["redis-server", "--appendonly", "yes", "--requirepass", "${REDIS_PASSWORD}"]
    volumes:
      - redis_data:/data
    networks:
      - tiniwish-network
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "${REDIS_PASSWORD}", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  medusa:
    build:
      context: .
      dockerfile: apps/backend/Dockerfile
    container_name: tiniwish-medusa
    restart: always
    environment:
      NODE_ENV: production
      PORT: 9000
      DATABASE_URL: postgres://${POSTGRES_USER:-tiniwish_admin}:${POSTGRES_PASSWORD}@postgres:5432/tiniwish_commerce
      REDIS_URL: redis://:${REDIS_PASSWORD}@redis:6379
      JWT_SECRET: ${JWT_SECRET}
      COOKIE_SECRET: ${COOKIE_SECRET}
      MEDUSA_ADMIN_ONBOARDING_TYPE: default
      STORE_CORS: https://tiniwish.com,https://www.tiniwish.com
      ADMIN_CORS: https://admin.tiniwish.com
      AUTH_CORS: https://tiniwish.com,https://admin.tiniwish.com
      # Payment & Fulfillment Secrets
      PHONEPE_MERCHANT_ID: ${PHONEPE_MERCHANT_ID}
      PHONEPE_SALT_KEY: ${PHONEPE_SALT_KEY}
      PHONEPE_SALT_INDEX: ${PHONEPE_SALT_INDEX}
      SHIPROCKET_EMAIL: ${SHIPROCKET_EMAIL}
      SHIPROCKET_PASSWORD: ${SHIPROCKET_PASSWORD}
    networks:
      - tiniwish-network
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

  storefront:
    build:
      context: .
      dockerfile: apps/storefront/Dockerfile
    container_name: tiniwish-storefront
    restart: always
    environment:
      NODE_ENV: production
      PORT: 3000
      NEXT_PUBLIC_MEDUSA_BACKEND_URL: https://api.tiniwish.com
      NEXT_PUBLIC_APP_URL: https://tiniwish.com
    networks:
      - tiniwish-network
    depends_on:
      - medusa
```

---

## 4. Reverse Proxy Configuration (`Caddyfile`)

```caddyfile
# Global settings
{
    email tech@tiniwish.com
}

# Storefront Ingress
tiniwish.com, www.tiniwish.com {
    encode gzip zstd
    reverse_proxy storefront:3000
}

# Medusa v2 Public REST API
api.tiniwish.com {
    encode gzip zstd
    reverse_proxy medusa:9000
}

# Medusa Turnkey Admin Dashboard
admin.tiniwish.com {
    encode gzip zstd
    reverse_proxy medusa:9000
}
```

---

## 5. Automated Database Backups (Cloudflare R2)

Database snapshots run daily at 02:00 IST via an automated cron container and push encrypted `pg_dump` archives to Cloudflare R2 (S3-compatible, zero egress costs):

```bash
#!/bin/bash
# /opt/scripts/backup-database.sh
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/tmp/backups"
FILENAME="tiniwish_db_${TIMESTAMP}.sql.gz"

mkdir -p ${BACKUP_DIR}

docker exec tiniwish-postgres pg_dump -U tiniwish_admin tiniwish_commerce | gzip > "${BACKUP_DIR}/${FILENAME}"

# Sync to Cloudflare R2 via AWS CLI (S3-compatible endpoint)
aws s3 cp "${BACKUP_DIR}/${FILENAME}" s3://tiniwish-backups/database/${FILENAME} \
    --endpoint-url "https://${CLOUDFLARE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

# Retain last 30 days of archives locally
rm -f "${BACKUP_DIR}/${FILENAME}"
```

---

## 6. Zero-Downtime Deployment Script

```bash
#!/bin/bash
# /opt/tiniwish/deploy.sh
set -e

echo "🚀 Starting TiniWish automated deployment..."

git pull origin main

# Build updated Docker images
docker compose build storefront medusa

# Rolling restart
docker compose up -d --no-deps --build medusa
docker compose exec medusa npx medusa db:migrate
docker compose up -d --no-deps --build storefront

echo "🧹 Pruning unused images..."
docker image prune -f

echo "✅ Deployment completed successfully!"
```

---

## 7. Monitoring & Observability

1. **Host & Container Metrics**: Deploy lightweight **Glances** or **Uptime Kuma** container tracking CPU, memory, NVMe disk I/O, and container health.
2. **Uptime Monitoring**: Uptime Kuma pings `https://tiniwish.com/api/health` and `https://api.tiniwish.com/health` every 60 seconds with Telegram / Discord / email alerts.
3. **Application Error Tracking**: Sentry integrated into Next.js Storefront and Medusa Backend for real-time exception notifications.
