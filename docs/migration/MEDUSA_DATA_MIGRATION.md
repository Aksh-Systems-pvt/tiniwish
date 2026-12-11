# TiniWish to Medusa v2 Data Migration Specification

**Document Version:** 1.0.0  
**Target:** Automated Extraction, Transformation, and Loading (ETL) from Prisma to Medusa v2  
**Database Engines:** Source: PostgreSQL (Supabase / Prisma) | Target: PostgreSQL 16 (Medusa v2)

---

## 1. Migration Overview & Strategy

The data migration transfers all authoritative catalog items, taxonomy structures, customer identities, delivery addresses, promotions, and historical orders from the existing Prisma schema to Medusa v2.

### Guiding Principles

1. **Idempotence**: The migration scripts can be executed multiple times without creating duplicate records or overwriting manually updated fields.
2. **Strict Currency Normalization**: TiniWish stores decimal values in INR (e.g. `₹1,299.00`). Medusa v2 stores currency amounts in the smallest integer denomination (e.g. `129900` paise). The ETL script applies exact integer conversion (`Math.round(val * 100)`) to eliminate floating-point rounding errors.
3. **Data Integrity & Foreign Keys**: Entities are migrated in strict dependency order to satisfy foreign key constraints.
4. **Historical Immutability**: Historical order totals, snapshots, and customer delivery addresses must remain preserved exactly as recorded at checkout.

---

## 2. Entity Mapping Matrix

### 2.1 Category Taxonomy

| Prisma Source (`Category`) | Medusa v2 Target (`product_category`) | Transformation & Logic |
| :--- | :--- | :--- |
| `id` | `id` | Maintain UUID or generate clean handle-based ID |
| `name` | `name` | Exact string match (e.g. "Artificial Jewellery") |
| `slug` | `handle` | URL-safe slug (e.g. `jewellery`, `chandeliers`) |
| `description` | `description` | Direct string transfer |
| `parentId` | `parent_category_id` | 2-pass migration: insert root categories first, then link children |
| `isActive` | `is_active` | Boolean flag |
| `displayOrder` | `rank` | Integer sort ordering |

---

### 2.2 Products & Images

| Prisma Source (`Product`, `ProductImage`) | Medusa v2 Target (`product`, `product_image`) | Transformation & Logic |
| :--- | :--- | :--- |
| `id` | `id` | Generated Medusa product ID |
| `title` | `title` | Product title |
| `slug` | `handle` | Unique handle |
| `description` | `description` | Markdown / HTML description |
| `materials` | `metadata.materials` | Stored in JSON metadata |
| `careInstructions` | `metadata.care_instructions` | Stored in JSON metadata |
| `hsnCode` | `hs_code` | Indian HSN classification code |
| `gstRatePercent` | `metadata.gst_rate_percent` | Mapped to Region Tax Rate or Product Tax Rate |
| `isFeatured` | `metadata.is_featured` | Storefront curation flag |
| `isArchived` | `status` | `isArchived ? "draft" : "published"` |
| `images.url` | `images.url` | Cloudflare R2 / S3 URLs |
| `categoryId` | `categories` link | Remote link to `product_category` |

---

### 2.3 Product Variants & Pricing

| Prisma Source (`ProductVariant`) | Medusa v2 Target (`product_variant`, `price_set`) | Transformation & Logic |
| :--- | :--- | :--- |
| `sku` | `sku` | Unique SKU identifier |
| `title` | `title` | Variant title (e.g. "Gold Plated / Emerald") |
| `sellingPrice` | `prices.amount` | Converted to paise: `Math.round(sellingPrice * 100)` (Currency: `INR`) |
| `mrp` | `metadata.mrp` | Converted to paise for strikethrough comparison |
| `weightGrams` | `weight` | Integer weight in grams |
| `lengthCm`, `widthCm`, `heightCm` | `length`, `width`, `height` | Decimal dimensions |
| `attributes` (JSON) | `options` | Extracted into Medusa Product Options (`Finish`, `Stone`, etc.) |

---

### 2.4 Inventory & Stock Locations

| Prisma Source (`Inventory`) | Medusa v2 Target (`inventory_item`, `inventory_level`) | Transformation & Logic |
| :--- | :--- | :--- |
| `variant.sku` | `inventory_item.sku` | Link inventory item to product variant |
| `quantityAvailable` | `inventory_level.stocked_quantity` | Current available on-hand stock |
| `quantityReserved` | `inventory_level.reserved_quantity` | Active unfulfilled order reservations |
| `warehouseLocation` | `stock_location_id` | Mapped to default "Gurugram Central Warehouse" |

---

### 2.5 Customers & Address Book

| Prisma Source (`User`, `Address`) | Medusa v2 Target (`customer`, `customer_address`) | Transformation & Logic |
| :--- | :--- | :--- |
| `email` | `email` | Primary customer identifier |
| `firstName` | `first_name` | Direct string transfer |
| `lastName` | `last_name` | Direct string transfer |
| `phone` | `phone` | E.164 formatted Indian phone (`+91...`) |
| `Address.addressLine1` | `address_1` | Building / House / Flat |
| `Address.addressLine2` | `address_2` | Locality / Sector |
| `Address.city` | `city` | Delivery city |
| `Address.state` | `province` | State (e.g. "Haryana", "Delhi") |
| `Address.pincode` | `postal_code` | 6-digit Indian Postal Code |

---

### 2.6 Coupons & Promotions

| Prisma Source (`Coupon`) | Medusa v2 Target (`promotion`) | Transformation & Logic |
| :--- | :--- | :--- |
| `code` | `code` | Promotion code (e.g. `WELCOME10`) |
| `discountType` | `type` | `PERCENTAGE` -> `percentage`, `FIXED_AMOUNT` -> `standard` |
| `discountValue` | `value` | Percentage value or amount in paise |
| `minOrderAmount` | `rules` | Minimum cart subtotal rule |
| `maxDiscountCap` | `metadata.max_discount_cap` | Stored in metadata or promotion workflow rule |
| `startsAt`, `expiresAt` | `campaign.starts_at`, `campaign.ends_at` | Promotion validity window |

---

## 3. Automated Migration Script Architecture

The migration script is implemented as an automated TypeScript CLI script located in `apps/backend/scripts/migrate-from-prisma.ts`.

```
Step 1: Connect to Source Prisma DB & Target Medusa PostgreSQL
Step 2: Initialize Default Medusa Storefront Region (India, INR, Tax: 3%)
Step 3: Create Default Stock Location ("Gurugram Central Warehouse")
Step 4: Execute Category ETL (Root categories -> Child subcategories)
Step 5: Execute Product & Image ETL
Step 6: Execute Variant, Option, & PriceSet ETL
Step 7: Execute Inventory Level ETL
Step 8: Execute Customer & Address ETL
Step 9: Execute Coupon & Promotion ETL
Step 10: Generate Discrepancy & Validation Audit Report
```

---

## 4. Verification & Validation Checklist

Before staging sign-off, verify:

- [ ] **Category Count Parity**: Number of categories in Medusa matches Prisma count (`n = 12`).
- [ ] **Product & Variant Count Parity**: 100% of products and SKUs are present in Medusa Admin.
- [ ] **Pricing Integrity**: Verify 5 sample products across categories to ensure selling price and MRP in INR are accurate to the rupee.
- [ ] **Image Availability**: Ensure all product images load cleanly from Cloudflare R2 / S3 without broken links.
- [ ] **Inventory Parity**: Stock quantities in Medusa inventory match `Inventory.quantityAvailable`.
- [ ] **Customer Profile Integrity**: Customers can log in and view their saved delivery addresses.
- [ ] **Coupon Verification**: Test coupon codes `WELCOME10` and verify calculation logic.
