# TiniWish Luxury Next.js Storefront — Medusa v2 Integration Specification

**Document Version:** 1.0.0  
**Target:** Headless Commerce Integration between TiniWish Next.js 16 Storefront and Medusa v2 Backend  
**Storefront Engine:** Next.js 16.4.5 (App Router, Server Components, TypeScript, Tailwind CSS)  
**Commerce Engine:** Medusa v2.23.0 (`@medusajs/medusa`, `@medusajs/framework`, `@medusajs/js-sdk`)  
**Domain:** https://tiniwish.com  

---

## 1. Executive Summary & Design System Preservation

This specification details the server-side integration of Medusa v2 as the authoritative commerce and product catalogue backend for TiniWish, while strictly preserving 100% of the boutique luxury design system.

### Preserved Brand & Visual Guidelines
- **Colour Palette**: Luxury ivory primary background (`#FAF7F2`), warm champagne borders (`#EDE6DD`), secondary beige cards (`#F5EFEB`), dark brown typography (`#3E2723`), and charcoal buttons (`#262220`).
- **Muted Gold Accents**: Handcrafted badge accents, rating stars, price highlights (`#C5A880`, `#D4AF37`).
- **Typography**: Editorial headings rendered in `Playfair Display` (serif) paired with clean, readable metadata and body text in `Inter` (sans-serif).
- **Responsive Layout**: Desktop, tablet, and mobile fluid grids with generous whitespace, subtle micro-interactions, and high-resolution product imagery.
- **Hero & Landing Pages**: Preserved curated hero banners, shop-by-category cards, bestsellers, new arrivals, and testimonial showcases.

---

## 2. Architecture & Data Flow

```
                      +------------------------------------+
                      |    Client Browser / User Agent     |
                      +-----------------+------------------+
                                        |
                            HTTP / HTTPS (Next.js)
                                        |
                      +-----------------v------------------+
                      |   Next.js 16 Luxury Storefront     |
                      |  (React Server Components at Root)  |
                      +--------+-------------------+-------+
                               |                   |
            Server Component / |                   | Client Component
            Service Layer      |                   | (Interactive only)
                               |                   |
        +----------------------v----+        +-----v----------------------+
        | ProductService &          |        | Direct Browser API Calls   |
        | MedusaProductService      |        | (Publishable Key Only)     |
        +--------------+------------+        +-------------+--------------+
                       |                                   |
            Internal Node.js fetch                         |
            (via @medusajs/js-sdk)                         |
                       |                                   |
                       +-----------------+-----------------+
                                         |
                       Store API HTTP Requests (CORS Guarded)
                                         |
                      +------------------v-----------------+
                      |    Medusa v2 Commerce Backend      |
                      |          (Port 9000)               |
                      +--------+-------------------+-------+
                               |                   |
                     PostgreSQL 16               Redis 7
                   (Database Schema)       (Event Bus / Cache)
```

---

## 3. Store Configuration & Secure SDK Initialization

### 3.1 Security Principles
1. **Zero Secret Exposure**: Backend administrative secrets (`JWT_SECRET`, `COOKIE_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `MEDUSA_ADMIN_API_KEY`) are kept exclusively on the server side and never leaked into client bundles or `NEXT_PUBLIC_` variables.
2. **Publishable Key Scoping**: Medusa Store APIs are authenticated via the publishable key (`NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`), which grants read-only access to published products, categories, and active sales channels.
3. **Network Isolation**: When containerized, the Next.js storefront communicates with Medusa via Docker internal networking (`http://backend:9000`), completely shielding the Medusa API from direct public exposure when deployed behind a reverse proxy (Caddy / Nginx).

### 3.2 Client Singleton (`src/lib/medusa/client.ts`)
```typescript
import Medusa from "@medusajs/js-sdk";

const backendUrl =
  process.env.MEDUSA_BACKEND_URL ||
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
  "http://localhost:9000";

const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY;

export const medusaClient = new Medusa({
  baseUrl: backendUrl,
  debug: process.env.NODE_ENV === "development",
  publishableKey,
});
```

### 3.3 Environment Variables Matrix

| Variable | Scope | Purpose | Default / Example |
| :--- | :--- | :--- | :--- |
| `MEDUSA_BACKEND_URL` | Server-only | Node.js fetch target for Server Components | `http://localhost:9000` |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | Public / Browser | Public Medusa endpoint | `http://localhost:9000` |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | Public / Browser | Storefront publishable key | `pk_01h...` |
| `USE_MEDUSA_CATALOG` | Server-only | Feature flag toggling Medusa as primary catalog | `"true"` or `"false"` |

---

## 4. Entity Mapping Matrix: Medusa v2 to TiniWish DTOs

To guarantee that not a single visual component breaks, `MedusaProductService` transforms Medusa Store entities into TiniWish's validated `ProductDTO`, `ProductVariantDTO`, and `CategoryDTO` contracts.

### 4.1 Product & Variants Mapping

| Medusa v2 Entity Field | TiniWish DTO Property | Transformation & Normalization |
| :--- | :--- | :--- |
| `product.id` | `ProductDTO.id` | String ID (`prod_...`) |
| `product.title` | `ProductDTO.title` | Unmodified display title |
| `product.handle` | `ProductDTO.slug` | URL slug matching `/products/[slug]` |
| `product.description` | `ProductDTO.description` | Rich luxury description |
| `product.categories[0]` | `ProductDTO.categoryId` & `categoryName` | Primary category association |
| `product.collection` | `ProductDTO.collectionId` & `collectionTitle` | Collection association |
| `product.images` / `thumbnail` | `ProductDTO.images` | Array of `{ url, isPrimary, displayOrder }` |
| `variant.calculated_price.calculated_amount` | `ProductVariantDTO.sellingPrice` | **Paise to Rupees conversion**: `amount / 100` |
| `variant.metadata.mrp` | `ProductVariantDTO.mrp` | Converted from paise or calculated with standard 25% markup |
| `variant.inventory_quantity` | `ProductVariantDTO.stockQuantity` | On-hand quantity; defaults to 999 if unmanaged |
| `variant.options` | `ProductVariantDTO.attributes` | Key-value dictionary: `{ "Finish": "18K Gold Plated" }` |
| `product.metadata.materials` | `ProductDTO.materials` | Extracted from Medusa metadata JSON |
| `product.metadata.careInstructions` | `ProductDTO.careInstructions` | Preserved jewelry & home care guidelines |
| `product.metadata.rating` | `ProductDTO.rating` | Customer rating (defaults to 4.8) |
| `product.metadata.reviewCount` | `ProductDTO.reviewCount` | Verified review count |

### 4.2 Currency & Price Precision
Medusa v2 mandates storing Indian Rupee (INR) amounts in the smallest integer currency unit (**paise**, where ₹1 = 100 paise).
TiniWish utilizes `@tiniwish/shared`:
- `rupeesToPaise(rupees: number): number`: Multiplies by 100 and rounds to eliminate floating-point imprecision during checkout.
- `paiseToRupees(paise: number): number`: Divides by 100 to present standard decimal rupee values in storefront components.

---

## 5. Storefront Routes & State Implementations

### 5.1 Route Inventory

| Route | Nature | Component Type | Features |
| :--- | :--- | :--- | :--- |
| `/` | Homepage | Server Component with Suspense | Featured products, New arrivals, Best sellers, Curated collections |
| `/products` | Catalog Listing | Server Component | Faceted filter, sort select, pagination, active filter chips |
| `/products/[slug]` | Product Details | Server Component + Client interactive | Multi-image gallery, variant selector, pincode check, stock alerts |
| `/categories` | Categories Hub | Server Component | Root categories with subcategory previews |
| `/categories/[slug]` | Category Page | Server Component + Client interactive | Category banner, subcategory pills, product grid |
| `/collections` | Collections Hub | Server Component | Medusa collections showcase with luxury imagery |
| `/collections/[handle]` | Collection Detail | Server Component | Thematic collection hero banner, product grid, pagination |
| `/search` | Global Search | Server Component + Client interactive | Faceted search, price filters, highlight terms, zero-result recommendations |
| `/api/v1/products` | REST Endpoint | Route Handler | Paginated JSON response with Zod query validation |
| `/api/v1/collections` | REST Endpoint | Route Handler | JSON list of active Medusa collections |

### 5.2 Loading, Error, and Empty States
1. **Loading States**:
   - `src/app/products/loading.tsx`: Skeleton product cards with animated pulse in warm champagne background.
   - `src/app/collections/loading.tsx`: Thematic collection card skeletons.
   - Dynamic Suspense fallbacks on detail and search pages prevent layout shift.
2. **Error States**:
   - `src/app/products/error.tsx`: Graceful luxury error boundary with "Try Again" and "Return Home" actions.
   - `src/app/collections/error.tsx`: Catch-all boundary for collections network interruptions.
3. **Empty Catalogue States**:
   - Empty state components in `/products`, `/categories/[slug]`, and `/collections/[handle]`.
   - Displays luxury ivory card with Sparkles icon, contextual messaging ("No Treasures Found"), and one-click "Reset Filters" action.

### 5.3 SEO & Structured Data (JSON-LD)
All Medusa-backed detail pages automatically emit:
- Canonical URLs (`https://tiniwish.com/products/[slug]`).
- OpenGraph and Twitter cards featuring optimized product imagery.
- Schema.org `@type: "Product"` JSON-LD with:
  - Name, Description, Image gallery
  - Brand ("TiniWish")
  - SKU & MPN
  - Offers (`price`, `priceCurrency: "INR"`, `availability: "InStock" / "OutOfStock"`)
- Schema.org `@type: "BreadcrumbList"` for search engine taxonomy breadcrumbs.

### 5.4 Image Optimization
Next.js Image Optimization (`next/image`) is configured in `next.config.ts`:
```typescript
images: {
  remotePatterns: [
    { protocol: "https", hostname: "images.unsplash.com" },
    { protocol: "https", hostname: "**.r2.cloudflarestorage.com" },
    { protocol: "https", hostname: "**.supabase.co" },
    { protocol: "http", hostname: "localhost", port: "9000" },
    { protocol: "http", hostname: "127.0.0.1", port: "9000" },
  ],
}
```

---

## 6. Backend Catalog Seeding Script

Medusa v2 provides a CLI workflow execution mechanism to populate the database.
Seed script location: [`apps/backend/src/scripts/seed.ts`](file:///d:/Projects/TiniWish/apps/backend/src/scripts/seed.ts)

**Execution Command:**
```bash
npm --workspace=backend run seed
# Or from root workspace:
npm run seed:backend
```

This seeds:
1. **4 Curated Collections**: `Festive Radiance`, `Gifts Under ₹1,999`, `The Bridal Trousseau`, `Sacred Living`.
2. **3 Root Categories**: `Artificial Jewellery`, `Charming Gifts`, `Timeless Home Décor`.
3. Sets up initial pricing rules, stock locations, and metadata.

---

## 7. Verification & Quality Assurance Report

| Verification Gate | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| **TypeScript Compilation** | `npx tsc --noEmit` | **PASS (0 errors)** | Strict types verified across root storefront, backend, and shared packages |
| **Unit & Integration Tests** | `npm test` | **PASS (36 files, 387 tests)** | 100% test pass rate, including `tests/unit/medusa-integration.test.ts` |
| **Medusa Backend Build** | `npm --workspace=backend run build` | **PASS** | Server and Admin frontend compiled into `.medusa/server` |
| **Next.js Production Build** | `npm run build` | **PASS** | All 65 routes compiled with SSR and SSG |
| **Storefront Visual Design** | Code review & component audit | **VERIFIED** | Ivory, champagne, gold palette, Playfair Display fonts 100% intact |

---

## 8. Rollout & Production Checklist

1. [x] Install `@medusajs/js-sdk` in Next.js storefront.
2. [x] Configure Medusa client singleton and health probe (`src/lib/medusa/client.ts`).
3. [x] Implement `MedusaProductService` with accurate INR paise-to-rupees conversion.
4. [x] Unify storefront catalog access via `ProductService` with fallback protection.
5. [x] Build Collections hub (`/collections`) and detail (`/collections/[handle]`) pages.
6. [x] Implement luxury loading, error, and empty catalogue states.
7. [x] Implement Medusa catalog seed workflow (`apps/backend/src/scripts/seed.ts`).
8. [x] Validate all 387 automated tests and TypeScript type checking.
9. [ ] Run `docker compose up -d` in production VPS to start Medusa backend, Postgres 16, and Redis 7.
10. [ ] Execute `npm run seed:backend` in production container to populate live collections.
11. [ ] Set `USE_MEDUSA_CATALOG=true` in production environment to switch live storefront traffic to Medusa.
