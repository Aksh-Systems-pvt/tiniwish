# TiniWish Medusa v2 Commerce Backend

This directory houses the **Medusa v2** commerce engine, powering the headless backoffice, catalog, inventory, pricing, order state machines, and payment workflows for TiniWish (`tiniwish.com`).

---

## 1. Quick Start

### Prerequisites
* **Node.js**: `v20.19.0+` or `v22.12.0+` (LTS recommended) or `v24.x`
* **PostgreSQL**: `v16+`
* **Redis**: `v7+` (for events and background jobs)

### Local Development Setup

1. Copy environment template:
   ```bash
   cp apps/backend/.env.template apps/backend/.env
   ```

2. Start PostgreSQL and Redis containers via Docker Compose:
   ```bash
   docker compose up -d postgres redis
   ```

3. Run database migrations:
   ```bash
   npm --workspace=backend run medusa -- db:migrate
   ```

4. Create the initial administrative merchant account:
   ```bash
   npm --workspace=backend run medusa -- user -e admin@tiniwish.com -p LuxuryTiniWish2026!
   ```

5. Start the Medusa development server (with built-in Medusa Admin):
   ```bash
   npm run dev:backend
   ```
   * **API**: `http://localhost:9000`
   * **Admin Dashboard**: `http://localhost:9000/app`
   * **Health Check**: `http://localhost:9000/health`

---

## 2. Directory Architecture

```
apps/backend/
├── src/
│   ├── api/
│   │   └── health/route.ts        # Health check endpoint
│   ├── config/
│   │   ├── database.ts            # PostgreSQL connection validator
│   │   └── redis.ts               # Redis connection validator
│   ├── modules/                   # Custom Medusa modules (GST, Reviews)
│   ├── workflows/                 # Custom order and refund workflows
│   └── subscribers/               # Event bus listeners
├── medusa-config.ts               # Central Medusa v2 configuration
├── tsconfig.json                  # NodeNext TypeScript configuration
└── Dockerfile                     # Multi-stage production container
```

---

## 3. Available Scripts

From the repository root:
* `npm run dev:backend` — Starts the Medusa backend dev server with live reload.
* `npm run build:backend` — Compiles the Medusa server for production.
* `npm run medusa -- <command>` — Runs Medusa CLI commands (e.g. `npm run medusa -- db:migrate`).
