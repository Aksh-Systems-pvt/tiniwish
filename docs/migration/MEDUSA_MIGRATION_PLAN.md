# TiniWish to Medusa v2 Migration Plan & Matrix

**Document Version:** 1.0.0  
**Target Architecture:** Medusa v2 Commerce Engine + Next.js 16 Storefront Monorepo  
**Methodology:** Karpathy Guidelines (Surgical changes, minimal abstractions, zero speculative rewrite, verifiable milestones)

---

## 1. Migration Strategy & Core Principles

1. **Retain the Storefront UI Completely**: The luxury design system, typography (Playfair Display & Inter), Tailwind CSS v4 styling, and customer-facing components will remain 100% intact. We are **not** rewriting the frontend.
2. **Decouple Frontend from Direct DB Access**: Replace internal Prisma calls and custom Next.js `/api/v1/*` routes with the official Medusa JS Client (`@medusajs/js-sdk`).
3. **Turnkey Admin Backoffice**: Replace the stub admin page (`src/app/admin`) with the built-in, feature-complete **Medusa Admin Dashboard**.
4. **Reusable AkshPay Package**: The existing local `packages/akshpay` will be wrapped in a custom Medusa v2 payment provider module (`packages/medusa-payment-akshpay`), preserving tested zero-commission UPI payment flows.
5. **Zero Downtime Cutover**: Data ETL will be executed and verified against a staging instance before DNS switchover.

---

## 2. Comprehensive Migration Matrix

| Existing TiniWish Feature | Current Implementation | Medusa v2 Equivalent | Migration Approach | Data Migration Requirements | Risk Level | Target Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Product Catalogue** | Prisma `Product`, `ProductImage` | Medusa **Product Module** (`product`, `product_image`) | Replace Prisma queries in `product.service.ts` with `medusa.products.list()` / `retrieve()` | Extract titles, slugs, descriptions, materials, care instructions to Medusa products | **Low** | Migrated |
| **Product Variants & Pricing** | Prisma `ProductVariant` with JSON attributes, MRP, selling price | Medusa **Product & Pricing Modules** (`product_variant`, `price_set`) | Map attributes to Medusa Product Options (e.g. Finish, Stone); map prices to INR currency in Pricing Module | Migrate SKUs, selling prices (in paise/cents), weights, dimensions | **Low** | Migrated |
| **Categories** | Prisma `Category` (hierarchical parent-child tree) | Medusa **Product Category Module** (`product_category`) | Map categories and subcategories to Medusa nested categories | Migrate `id`, `name`, `handle`, `parent_category_id`, `rank` | **Low** | Migrated |
| **Inventory Tracking** | Prisma `Inventory` & `InventoryMovement` | Medusa **Inventory & Stock Location Modules** (`inventory_item`, `inventory_level`) | Use Medusa standard reservation workflows on checkout; map warehouse locations | Migrate available quantity and low stock threshold per variant SKU | **Medium** | Migrated |
| **Customers & Addresses** | Prisma `User` (Role: CUSTOMER) & `Address` | Medusa **Customer Module** (`customer`, `customer_address`) | Authenticate via Medusa Auth Module; store customer profiles and addresses | Migrate customer names, verified emails, phone numbers, delivery addresses | **Medium** | Migrated |
| **Shopping Cart** | Prisma `Cart` & `CartItem` (Session token / User ID) | Medusa **Cart Module** (`cart`, `line_item`) | Use `@medusajs/js-sdk` cart methods (`carts.create`, `carts.lineItems.create`) | None (ephemeral active carts expire; users start fresh carts) | **Low** | Replaced |
| **Checkout Calculations** | Custom `checkout.service.ts` (authoritative GST, fees) | Medusa **Cart & Tax Workflows** | Configure Indian GST tax rates (3% Jewellery, 12% Décor, 18% Gifts) in Medusa Tax Module | Seed tax rates and shipping rules into Medusa regions | **Medium** | Replaced |
| **Coupons & Promotions** | Prisma `Coupon` (Percentage, Fixed, Max Cap) | Medusa **Promotion Module** (`promotion`, `campaign`) | Convert TiniWish coupons into Medusa promotions with rules and spending limits | Export active coupons from Prisma and import into Medusa Promotion engine | **Low** | Migrated |
| **Payments (UPI)** | `AkshPayUPIAdapter` + `packages/akshpay` | Medusa **Payment Module** Provider (`medusa-payment-akshpay`) | Package AkshPay as an `AbstractPaymentProvider` module in Medusa v2 | None (new payment sessions created on demand) | **Medium** | Migrated |
| **Payments (COD)** | `CODPaymentAdapter` | Medusa **Manual Payment Provider** (`pp_system_default` or custom COD) | Configure Medusa manual payment provider with convenience fee workflow | None | **Low** | Migrated |
| **Order Processing** | Prisma `Order` & `OrderItem` (Historical snapshots) | Medusa **Order Module** (`order`, `order_item`) | Storefront redirects to `/checkout/success?order_id=...` querying Medusa Order API | One-time historical order migration for patron order history | **Medium** | Migrated |
| **Shipping & Pincode** | Shiprocket API + `pincode.service.ts` | Medusa **Fulfillment Module** (`medusa-fulfillment-shiprocket`) | Wrap Shiprocket API in Medusa Fulfillment Provider; retain client pincode validator | Configure shipping options (Standard ₹99, Express ₹199, Free >₹999) | **Low** | Migrated |
| **Admin Backoffice** | Minimal stub (`src/app/admin/page.tsx`) | **Medusa Admin Dashboard** (Built-in React/Vite app at `/app`) | Deprecate Next.js stub; route staff to `backend.tiniwish.com/app` | Create admin accounts via Medusa CLI (`medusa user -e admin@tiniwish.com`) | **Zero** | **Upgraded** |
| **Product Reviews** | Prisma `Review` | Custom Medusa Module or Storefront Prisma slice | Retain lightweight PostgreSQL review table or build simple Medusa review module | Retain existing customer reviews in dedicated DB table | **Low** | Retained |
| **Wishlist** | Prisma `Wishlist` & `WishlistItem` | Storefront local state + Medusa customer metadata or custom module | Storefront manages wishlist synced with customer metadata | Migrate existing user wishlist product IDs | **Low** | Retained |

---

## 3. Phased Execution Roadmap

```
Phase 0: Workspace Reorganization & Monorepo Setup (Zero Risk)
  ├── Create apps/storefront (move current Next.js code)
  ├── Create apps/backend (initialize clean Medusa v2 project)
  └── Preserve packages/akshpay at root
  
Phase 1: Medusa v2 Backend Configuration
  ├── Configure Medusa v2 with PostgreSQL 16 and Redis 7
  ├── Define India Region (INR currency, GST tax rates: 3%, 12%, 18%)
  ├── Configure Default Stock Location (Gurugram Central Warehouse)
  └── Install and verify Medusa Admin Dashboard

Phase 2: Payment & Fulfillment Provider Modules
  ├── Build packages/medusa-payment-akshpay using packages/akshpay
  ├── Build packages/medusa-fulfillment-shiprocket
  └── Verify PhonePe / Paytm dynamic QR and intent flows in Medusa checkout

Phase 3: Data Migration (ETL Pipeline)
  ├── Run automated migration script (Categories → Products → Variants → Inventory → Customers)
  └── Verify catalogue parity in Medusa Admin

Phase 4: Storefront Integration
  ├── Install @medusajs/js-sdk in apps/storefront
  ├── Replace custom API calls in product, cart, checkout components with Medusa SDK
  └── Preserve all luxury design tokens, animations, and responsive layouts

Phase 5: Production Staging & Verification
  ├── Deploy complete stack with Docker Compose to staging VPS
  ├── Run end-to-end purchasing, payment, and refund tests
  └── Verify email dispatch and webhook receipt

Phase 6: Production Cutover
  ├── Point tiniwish.com to new production VPS via Cloudflare
  └── Decommission Supabase Auth and legacy Next.js backend routes
```
