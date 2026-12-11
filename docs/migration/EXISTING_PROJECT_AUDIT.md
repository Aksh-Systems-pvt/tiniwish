# TiniWish Existing Project Technical Audit

**Audit Date:** November 2026  
**Auditor:** Principal Commerce Solutions Architect  
**Project:** TiniWish Luxury E-Commerce (`tiniwish.com`)  
**Repository State:** Next.js 16.4.5 (App Router), Prisma ORM 6.19.3, Supabase Auth/PostgreSQL, AkshPay UPI Package

---

## 1. Executive Summary

TiniWish is an active, production-grade luxury e-commerce web application catering to the Indian domestic market (Artificial Jewellery, Curated Luxury Gifts, and Timeless Home Décor). 

The platform currently operates as a bespoke Next.js monolithic architecture where the frontend, custom commerce API routes, database operations, business calculations, payment gateway integrations, and auth services are co-located in a single application.

The codebase features comprehensive unit and integration test coverage (**35 test files, 381 passing automated tests**), rigorous validation schemas (Zod), and database snapshotting. However, it lacks a dedicated merchant backoffice (order management, catalog CRUD, stock transfers, promotions), which Medusa v2 can resolve out-of-the-box.

---

## 2. Core Framework & Runtime Specification

| Component | Current Specification | Notes |
| :--- | :--- | :--- |
| **Next.js Version** | `16.4.5` (Canary Turbopack) | App Router with Partial Prerendering (PPR) & Cache Components |
| **React Version** | `19.3.0` / `react-dom 19.3.0` | React 19 Server Components & Actions |
| **Language** | TypeScript `5.x` | Strict mode enabled, zero `tsc` type errors |
| **CSS Framework** | Tailwind CSS `v4` (`@tailwindcss/turbopack`) | Custom luxury design tokens (warm ivory, champagne, deep amber, onyx) |
| **UI Components** | `@base-ui/react`, Lucide React, Radix/Shadcn | Luxury styling with Playfair Display & Inter typography |
| **Workspace Architecture** | npm Workspaces (`"packages/*"`) | Contains `packages/akshpay` (UPI client SDK) |
| **Test Harness** | Vitest `5.1.0`, Testing Library, JSDOM | 381 automated tests covering financial math, auth, and payments |

---

## 3. Directory & Structural Layout

```
D:\Projects\TiniWish\
├── .env / .env.example       # Environment configurations
├── docs/                     # Architectural, payment, and OAuth documentation
├── packages/
│   └── akshpay/              # Reusable local zero-commission UPI client package
│       ├── src/              # PhonePe & Paytm adapters, NPCI QR generator
│       ├── tests/            # 83 standalone crypto & security tests
│       └── tsup.config.ts    # Dual ESM/CJS build target
├── prisma/
│   ├── migrations/           # PostgreSQL database schema migrations
│   ├── schema.prisma         # Definitive Prisma ORM schema (25 models)
│   └── seed.ts               # Database seed script for catalogue & settings
├── public/                   # Static branding, luxury assets, fonts
├── src/
│   ├── app/                  # 63 static, dynamic, and API routes
│   │   ├── (auth)/           # Route group: login, register, forgot-password, verify
│   │   ├── account/          # Customer patron suite, orders, addresses
│   │   ├── admin/            # Administrative RBAC stub
│   │   ├── api/              # Route handlers: /api/v1/* and /api/auth/*
│   │   ├── cart/             # Shopping cart drawer & bag page
│   │   ├── categories/       # Category taxonomy browsing
│   │   ├── checkout/         # Multi-step checkout, payment gateway, success
│   │   ├── products/         # Product listing & luxury product detail pages
│   │   └── search/           # Full-text search with analytics logging
│   ├── components/           # UI components by domain (checkout, cart, home, ui)
│   ├── features/             # Business feature slices (payments, shipping, products)
│   ├── lib/                  # Infrastructure (Prisma, Supabase, logger, errors)
│   ├── repositories/         # Database persistence layer (10 repositories)
│   ├── services/             # Domain business logic (checkout, cart, auth, search)
│   ├── types/                # Authoritative TypeScript DTOs & contracts
│   └── validators/           # Zod schema definitions
└── tests/
    ├── integration/          # API route handler integration tests
    └── unit/                 # Domain logic, calculation, and component tests
```

---

## 4. Database Architecture & Prisma Schema Audit

The database runs PostgreSQL (hosted on Supabase) and is modeled using Prisma ORM.

### Models Overview (25 Models, 13 Enums)

1. **Identity & Access Management**:
   - `User`: UUID primary key, `supabaseUid` (unique), email, phone, `Role` (Customer, Admin, Store Manager, Inventory Manager, Order Manager, Support, Warehouse), `isActive`, `deletedAt`.
   - `Address`: Multiple addresses per user, `AddressType` (HOME, WORK, OTHER), default flags, Indian pincode tracking.
2. **Product Catalog & Hierarchy**:
   - `Category`: Self-referential parent-child hierarchy (`parentId`), slug, image, display order, soft-delete.
   - `Product`: Title, slug, description, materials, care instructions, Indian GST HSN code, `gstRatePercent` (Decimal), featured/archived flags.
   - `ProductImage`: Multi-image gallery, `isPrimary`, `displayOrder`, alt text.
   - `ProductVariant`: SKU, title, JSON attributes (`{ finish: "18K Gold Plated", stone: "Emerald" }`), MRP, selling price, cost price, weight in grams, dimensions (L/W/H).
3. **Inventory & Stock Tracking**:
   - `Inventory`: One-to-one with `ProductVariant`. `quantityAvailable`, `quantityReserved`, `lowStockThreshold`, `warehouseLocation`.
   - `InventoryMovement`: Immutable stock audit ledger with `InventoryMovementType` (STOCK_INITIAL, ORDER_RESERVED, ORDER_FULFILLED, ORDER_CANCELLED_RETURN, MANUAL_ADJUSTMENT).
4. **Cart & Wishlist**:
   - `Cart` & `CartItem`: Guest session token and authenticated user binding, coupon code application, unique `[cartId, variantId]`.
   - `Wishlist` & `WishlistItem`: Guest and user persistence, product binding.
5. **Orders & Fulfillments**:
   - `Order`: Unique `orderNumber` (`TW-YYYY-XXXXXX`), unique `idempotencyKey`, status (`OrderStatus`: PENDING_PAYMENT, PAID, PROCESSING, SHIPPED, DELIVERED, CANCELLED, REFUNDED). Full financial breakdown: subtotal, discount, CGST, SGST, IGST, shipping fee, COD fee, gift fee, total amount.
   - `OrderItem`: Immutable historical snapshots (`productTitle`, `variantTitle`, `sku`, `unitPrice`, `sellingPrice`, `taxRatePercent`, `taxAmount`, `variantAttributesSnapshot`, `imageUrlSnapshot`).
   - `Shipment`: Shiprocket integration points (`shiprocketOrderId`, `shiprocketShipmentId`, `awbCode`, `courierName`, `trackingUrl`, `status`, timeline JSON).
6. **Payments & Webhooks**:
   - `Payment`: Supports multi-attempt transactions per order. Fields: `provider` ("AKSHPAY_PHONEPE", "AKSHPAY_PAYTM", "COD", "RAZORPAY"), `providerTransactionId` (unique), `idempotencyKey` (unique), `amountInPaise`, `status`, `gatewayResponse` (sanitized JSON).
   - `WebhookEvent`: Deduplication and auditing table with unique compound index `@@unique([provider, eventId])`, preventing webhook replay attacks.
7. **Marketing & Customer Experience**:
   - `Coupon`: Promotion engine supporting `PERCENTAGE`, `FIXED_AMOUNT`, and `FREE_SHIPPING`, min order thresholds, max discount caps, and usage limits.
   - `Review`: Product reviews with verified buyer flag, approval status, star ratings (1-5), customer images.
   - `GiftMessage`: Custom luxury card messages with bespoke themes.
   - `Banner`: Storefront promotions, hero banners, category headers.
   - `SiteSetting`: Key-value JSON site parameters (store info, shipping thresholds, GST rates, COD limits).
   - `SearchLog`: Search analytics capturing normalized queries, filters, result counts, and conversions.
   - `AuditLog`: Administrative action trail.

---

## 5. Domain Implementations & Current Status

| Domain | Current Implementation | Test Coverage | Completeness |
| :--- | :--- | :--- | :--- |
| **Authentication** | Supabase Auth + Direct Google OAuth 2.0 flow | 8 unit/integration tests | **Production-ready** |
| **Catalog Browsing** | Categories, Collections, Filter & Sort, Pagination | 28 unit tests | **Production-ready** |
| **Product Details** | Variant selection, image gallery, stock check, reviews | 14 unit tests | **Production-ready** |
| **Cart** | Guest/user session cart, merging, calculations | 28 unit tests | **Production-ready** |
| **Checkout Engine** | Authoritative tax/shipping/discount calculation | 17 unit tests | **Production-ready** |
| **UPI Payments** | AkshPay adapter (PhonePe, Paytm, Dynamic QR, Intent) | 20 unit/integration tests | **Production-ready** |
| **COD Payments** | Convenience fee, risk limit checking, auto-processing | 6 unit tests | **Production-ready** |
| **Card Payments** | Razorpay adapter stub & webhook handler | 5 unit tests | **Functional Sandbox** |
| **Order Processing** | Atomic reservation, status updates, immutable snapshots | 12 unit tests | **Production-ready** |
| **Shipping/Pincode**| Serviceability, delivery estimates, COD validation | 4 unit tests | **Functional** |
| **Search Engine** | Substring/attribute search + search analytics logging | 36 unit tests | **Production-ready** |
| **Admin Backoffice** | Simple RBAC dashboard page (`src/app/admin`) | 2 tests | **Stub / Incomplete** |

---

## 6. Key Deficiencies in Current Custom Monolith

1. **No Merchant Backoffice**: The current `/admin` page is a visual placeholder. Operations staff cannot create products, upload variants, adjust inventory, view orders, dispatch shipments, or process refunds without manual database scripts or Prisma Studio.
2. **Custom Commerce Logic Burden**: Business rules for promotions, inventory reservation timeouts, returns, and order states are hand-rolled across multiple services (`checkout.service.ts`, `cart.service.ts`, `payment.service.ts`).
3. **Database Coupling**: The Next.js frontend has direct connections to PostgreSQL via Prisma Client, increasing connection pool exhaustion risks under high traffic.
4. **Third-Party Auth Lock-In**: Heavy dependence on Supabase Auth for session tokens and cookies.

---

## 7. Audit Conclusion

The **Storefront UI, luxury design system, customer experience, and AkshPay UPI package are exceptional and must be preserved intact**. 

Migrating the underlying commerce plumbing to **Medusa v2** will:
1. Provide a world-class, turnkey **Shopify-like Admin Dashboard** for TiniWish staff.
2. Standardize carts, orders, inventory, promotions, and fulfillments into robust, event-driven workflows.
3. Decouple the frontend from direct database transactions via clean RESTful / JS SDK interfaces.
4. Allow seamless integration of AkshPay and Shiprocket via standard Medusa v2 provider plugins.
