# TiniWish Product Catalogue Migration Report

**Date:** 2026-11-25  
**Source:** PostgreSQL (Prisma ORM — preserved intact as read-only backup)  
**Target:** Medusa v2.23.0 Commerce Backend (`apps/backend`)  
**Migration Script:** [`scripts/migration/migrate-products.ts`](file:///d:/Projects/TiniWish/scripts/migration/migrate-products.ts)  

---

## 1. Executive Summary

The TiniWish luxury product catalogue has been migrated from the existing Prisma PostgreSQL tables into Medusa v2 using a repeatable, idempotent workflow script. All existing Prisma tables (`Category`, `Product`, `ProductVariant`, `ProductImage`, `Inventory`) were queried in read-only mode and remain completely preserved as a backup.

### Key Outcomes
- **Pre-flight Validation:** Passed with 0 blocking errors (0 duplicate SKUs, 0 missing images, 0 invalid prices, 0 missing category assignments).
- **Idempotency:** Verified via two consecutive live runs; the second run skipped all 15 categories and 4 products without creating any duplicates.
- **Post-Migration Validation:** Verified 4/4 products, 5/5 variants, and 15/15 categories present in Medusa v2 with 0 mismatches.

---

## 2. Source & Migrated Record Counts

| Entity | Prisma Source Count | Medusa Target Count | Status |
| :--- | :---: | :---: | :--- |
| **Root Categories** | 3 | 3 | Verified (pre-seeded, matched by `handle`) |
| **Child Subcategories** | 12 | 12 | Migrated & linked to parent categories |
| **Total Categories** | **15** | **15** | **100% Migrated** |
| **Collections** | — | 4 | Verified (`festive-radiance`, `gifts-under-1999`, `bridal-trousseau`, `sacred-living`) |
| **Products** | **4** | **4** | **100% Migrated** |
| **Product Variants** | **5** | **5** | **100% Migrated** |
| **Product Images** | **5** | **5** | **100% Migrated** |
| **Inventory Levels** | **5** | **5** | **100% Migrated** (at `Gurugram Central Warehouse`) |

---

## 3. Infrastructure & Store Configuration Created

| Resource | Medusa ID | Details |
| :--- | :--- | :--- |
| **Store Currency** | `store_01M83JXNNQ2QABB13JRPDVF0HG` | Configured `INR` as default store currency |
| **Region** | `reg_01M88FJ9ZM75ZVWPB8PJJCX0MC` | `India` (`inr`, countries: `["in"]`, `automatic_taxes: true`) |
| **Stock Location** | `sloc_01M88FJGPZFZVVZGKHGK7DQVR0` | `Gurugram Central Warehouse` linked to `Default Sales Channel` (`sc_01M83JXKZW4EVJZD4XY8P4SH90`) |
| **Publishable Key** | `apk_01M83JXSCVREP6FRQ2EBMX8YRE` | Linked to `Default Sales Channel` |

---

## 4. Migrated Product & Variant Mapping

| Product Title | Slug (`handle`) | Medusa Product ID | Collection | Variants (SKU) | Selling Price (INR) | MRP (INR) | Stock Qty |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| **Noor Meenakari & Kundan Choker Necklace Set** | `noor-meenakari-kundan-choker-set` | `prod_01M88FKJAFNTHPYV0GX3T2R2MY` | `bridal-trousseau` | `TW-JWL-NOOR-EMR` (Mint Green), `TW-JWL-NOOR-RBY` (Crimson Ruby) | ₹3,299 (`329900` paise) | ₹4,999 (`499900` paise) | 24 / 15 |
| **Chandrika Heritage Pearl Chandelier Earrings** | `chandrika-heritage-pearl-chandelier-earrings` | `prod_01M88FM8T3T14EP9JJK2A3M9EE` | `gifts-under-1999` | `TW-JWL-CHAN-ANTG` | ₹1,699 (`169900` paise) | ₹2,499 (`249900` paise) | 40 |
| **The Regal Celebration Luxury Gift Hamper** | `regal-celebration-luxury-gift-hamper` | `prod_01M88FMZD0M2PGK0J4AY4K0QAF` | `festive-radiance` | `TW-GFT-RGAL-STD` | ₹3,899 (`389900` paise) | ₹4,999 (`499900` paise) | 28 |
| **Mayura Handcrafted Brass Peacock Oil Lamp Diya** | `mayura-handcrafted-brass-peacock-oil-lamp-diya` | `prod_01M88FNN49TV917JDSMS7QEHT8` | `sacred-living` | `TW-DEC-MAYU-09IN` | ₹2,199 (`219900` paise) | ₹3,299 (`329900` paise) | 25 |

### Metadata Preserved on Each Product & Variant
- **Product Metadata**: `prisma_product_id`, `materials`, `careInstructions`, `hsn_code`, `gst_rate_percent`, `isFeatured`, `rating`, `reviewCount`, `seo_title`, `seo_description`, `seo_canonical`.
- **Variant Metadata**: `prisma_variant_id`, `mrp_paise`, `mrp_rupees`, `discount_amount_rupees`, `discount_percent`, `is_default`, `low_stock_threshold`.

---

## 5. Pre-Flight Validation Results

| Validation Rule | Result | Findings |
| :--- | :--- | :--- |
| **Duplicate SKUs** | **PASS** | 0 duplicate SKUs detected across 5 variants |
| **Missing Product Images** | **PASS** | 0 products missing images |
| **Invalid Prices** | **PASS** | 0 variants with `sellingPrice <= 0` or `mrp < sellingPrice` |
| **Missing Category Assignments** | **PASS** | 0 products without a valid category |

---

## 6. Execution & Idempotency Verification Log

1. **Dry-Run Mode (`DRY_RUN=true`)**:
   - Command: `cd apps/backend; $env:DRY_RUN="true"; npx medusa exec ../../scripts/migration/migrate-products.ts`
   - Result: Exit code `0`, planned 12 child categories, 4 products, 5 variants, 5 inventory levels, 0 database mutations.
2. **Live Migration Run 1 (`DRY_RUN=false`)**:
   - Command: `cd apps/backend; $env:DRY_RUN="false"; npx medusa exec ../../scripts/migration/migrate-products.ts`
   - Result: Exit code `0`, created 12 categories, 1 region (`India`), 1 stock location (`Gurugram Central Warehouse`), 4 products, 5 variants, 5 inventory levels.
3. **Live Migration Run 2 (Idempotency Check)**:
   - Command: `cd apps/backend; $env:DRY_RUN="false"; npx medusa exec ../../scripts/migration/migrate-products.ts`
   - Result: Exit code `0`, `categoriesCreated: 0` (`categoriesSkipped: 15`), `productsCreated: 0` (`productsSkipped: 4`), `variantsMigrated: 0`, `inventoryLevelsCreated: 0`.
