# Medusa v2 Target Architecture for TiniWish

**Document Version:** 1.0.0  
**Project:** TiniWish Luxury E-Commerce (`tiniwish.com`)  
**Architecture Classification:** Headless Multi-Tier Commerce Architecture

---

## 1. System Architecture Overview

TiniWish transitions from a monolithic Next.js application with bespoke database tables to a decoupled **Headless Commerce Architecture** powered by **Medusa v2** and backed by high-performance open-source infrastructure (PostgreSQL 16, Redis 7, Docker, and Caddy).

```mermaid
flowchart TD
    subgraph ClientLayer["Edge & Client Layer"]
        CF["Cloudflare Edge Network (DNS, SSL, CDN, WAF)"]
        Browser["Customer Browser / Mobile Web (tiniwish.com)"]
        AdminBrowser["Merchant Admin Staff (admin.tiniwish.com)"]
    end

    subgraph ReverseProxy["Ingress Layer (VPS)"]
        Caddy["Caddy Server (Automatic HTTPS, Reverse Proxy, Compression)"]
    end

    subgraph ApplicationLayer["Application Services (Docker Compose)"]
        Storefront["Next.js 16 Storefront (apps/storefront)<br/>• App Router, React 19, Tailwind v4<br/>• Luxury UI, Playfair Display & Inter<br/>• Port 3000"]
        MedusaBackend["Medusa v2 Core Backend (apps/backend)<br/>• Workflows SDK & Event Bus<br/>• Product, Cart, Order, Tax Modules<br/>• Port 9000"]
        MedusaAdmin["Medusa Admin Dashboard<br/>• Turnkey Shopify-like Backoffice<br/>• Served at /app on Port 9000"]
    end

    subgraph ProviderPlugins["Custom Commerce Providers"]
        AkshPayPlugin["medusa-payment-akshpay<br/>• Wraps packages/akshpay<br/>• PhonePe & Paytm UPI<br/>• Dynamic QR & App Intent"]
        ShiprocketPlugin["medusa-fulfillment-shiprocket<br/>• AWB Generation & Dispatch<br/>• Live Tracking Updates"]
    end

    subgraph DataStorage["Persistence & State Layer"]
        Postgres[("PostgreSQL 16 Database<br/>• Medusa Core Commerce Schema<br/>• Port 5432")]
        RedisStore[("Redis 7 Cache & Queue<br/>• Event Bus & Job Scheduling<br/>• Port 6379")]
        R2Storage[("Cloudflare R2 Object Storage<br/>• S3-Compatible Product Images<br/>• Zero Egress Fees")]
    end

    subgraph ExternalServices["External Payment & Logistics Providers"]
        PhonePeAPI["PhonePe Business API"]
        PaytmAPI["Paytm Business API"]
        ShiprocketAPI["Shiprocket Logistics API"]
    end

    Browser -->|HTTPS / Port 443| CF
    AdminBrowser -->|HTTPS / Port 443| CF
    CF -->|Reverse Proxy| Caddy
    
    Caddy -->|tiniwish.com| Storefront
    Caddy -->|admin.tiniwish.com / api.tiniwish.com| MedusaBackend

    Storefront -->|REST / Medusa JS SDK| MedusaBackend
    MedusaBackend --> AkshPayPlugin
    MedusaBackend --> ShiprocketPlugin
    
    MedusaBackend --> Postgres
    MedusaBackend --> RedisStore
    MedusaBackend --> R2Storage

    AkshPayPlugin -->|NPCI UPI QR & Checksum| PhonePeAPI
    AkshPayPlugin -->|Checksum & Verification| PaytmAPI
    ShiprocketPlugin -->|AWB / Pickup| ShiprocketAPI
```

---

## 2. Recommended Repository Structure (Monorepo)

To minimize disruptions and eliminate redundant boilerplate, the repository transitions to an npm workspace monorepo:

```
tiniwish/
├── package.json                   # Root package manager (workspaces: apps/*, packages/*)
├── docker-compose.yml             # Local and production multi-container orchestration
├── Caddyfile                      # Production ingress and SSL configuration
├── apps/
│   ├── storefront/                # The existing Next.js 16 luxury storefront
│   │   ├── src/
│   │   │   ├── app/               # Storefront routes (/products, /categories, /checkout)
│   │   │   ├── components/        # Existing luxury design system and UI components
│   │   │   ├── lib/
│   │   │   │   └── medusa.ts      # @medusajs/js-sdk singleton client
│   │   │   └── styles/            # Tailwind CSS v4 design tokens
│   │   ├── package.json
│   │   └── next.config.ts
│   │
│   └── backend/                   # Medusa v2 Commerce Application
│       ├── src/
│       │   ├── api/               # Custom Medusa API endpoints & webhook hooks
│       │   ├── modules/           # Custom domain modules (e.g. Indian GST, Reviews)
│       │   ├── workflows/         # Custom order, fulfillment, and refund workflows
│       │   └── subscribers/       # Event listeners (e.g. order placed, payment captured)
│       ├── medusa-config.ts       # Medusa v2 project configuration
│       ├── package.json
│       └── tsconfig.json
│
├── packages/
│   ├── akshpay/                   # Existing zero-commission UPI client package
│   │   ├── src/                   # PhonePe & Paytm adapters, NPCI QR generator
│   │   ├── package.json
│   │   └── tsup.config.ts
│   │
│   ├── medusa-payment-akshpay/    # Medusa v2 Payment Provider Module
│   │   ├── src/
│   │   │   ├── services/
│   │   │   │   ├── phonepe-provider.ts
│   │   │   │   └── paytm-provider.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── medusa-fulfillment-shiprocket/ # Medusa v2 Fulfillment Provider Module
│       ├── src/
│       │   └── services/
│       │       └── shiprocket-provider.ts
│       └── package.json
│
└── docs/                          # Comprehensive architectural and migration guides
    ├── migration/
    └── payments/
```

---

## 3. Commerce Module Mapping

Medusa v2 decomposes commerce functionality into independent, domain-driven modules:

| TiniWish Business Domain | Medusa v2 Architecture Module | Key Responsibilities |
| :--- | :--- | :--- |
| **Catalog & Products** | `ProductModule` (`@medusajs/medusa/product`) | Categories, Products, Variants, Options, Multi-image attachments |
| **Pricing** | `PricingModule` (`@medusajs/medusa/pricing`) | Price lists, INR currency rules, tiered pricing |
| **Inventory & Locations** | `InventoryModule` & `StockLocationModule` | Warehouse locations (Gurugram Central), stock levels, atomic reservation |
| **Cart** | `CartModule` (`@medusajs/medusa/cart`) | Line items, customer association, region/currency bindings |
| **Orders** | `OrderModule` (`@medusajs/medusa/order`) | State machine, financial items, item snapshots, credit lines, returns |
| **Customers** | `CustomerModule` (`@medusajs/medusa/customer`) | Patron registry, delivery addresses, customer groups |
| **Taxation** | `TaxModule` (`@medusajs/medusa/tax`) | Indian Goods and Services Tax (GST): 3% Jewellery, 12% Décor, 18% Gifts |
| **Promotions** | `PromotionModule` (`@medusajs/medusa/promotion`) | Coupon codes (WELCOME10, FESTIVE500), minimum thresholds, max caps |
| **Payments** | `PaymentModule` (`@medusajs/medusa/payment`) | Session creation, authorization, capture, refunds, provider dispatch |
| **Fulfillment** | `FulfillmentModule` (`@medusajs/medusa/fulfillment`) | Shipping options, AWB tracking, courier assignments, manifests |
| **Authentication** | `AuthModule` (`@medusajs/medusa/auth`) | Admin staff authentication, Customer session JWTs, OAuth integrations |

---

## 4. End-to-End Checkout & Payment Lifecycle Flow

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (Browser)
    participant SF as Next.js Storefront (apps/storefront)
    participant MB as Medusa v2 Backend (apps/backend)
    participant AP as AkshPay Provider Plugin
    participant PSP as PhonePe / Paytm Gateway
    participant DB as PostgreSQL Database

    Customer->>SF: Initiates Checkout with Items
    SF->>MB: POST /store/carts (create/retrieve cart)
    MB->>DB: Persists cart & line items
    MB-->>SF: Returns Cart with authoritative totals & GST
    
    Customer->>SF: Selects Delivery Address & "UPI Payment"
    SF->>MB: POST /store/carts/{id}/payment-sessions (provider: "pp_akshpay_phonepe")
    MB->>AP: initiatePayment(context)
    AP->>AP: Generates dynamic NPCI QR data & intent links (upi://pay)
    AP-->>MB: Returns Session Data (qrPayload, intentLinks, txnRef)
    MB-->>SF: Returns Payment Session with QR & deep links
    
    SF-->>Customer: Renders Dynamic UPI QR & App Intent Buttons
    Customer->>PSP: Scans QR / Taps GPay/PhonePe to complete payment
    
    PSP->>MB: POST /hooks/payment/akshpay (Server Webhook)
    MB->>AP: getWebhookActionAndData(payload, headers)
    AP->>AP: Validates SHA256 Checksum signature & amount
    AP-->>MB: Returns { action: "captured", data: {...} }
    MB->>DB: Updates Payment & Order status to "PAID"
    MB->>MB: Triggers order.placed workflow (reserves inventory, triggers email)
    
    Customer->>SF: Polls or redirects to /checkout/success?order_id=...
    SF->>MB: GET /store/orders/{id}
    MB-->>SF: Returns Confirmed Order details
    SF-->>Customer: Displays Order Confirmation & Tracking Reference
```
