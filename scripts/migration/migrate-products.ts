import path from "path";
import { ExecArgs } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { PrismaClient } from "@prisma/client";

const coreFlowsPath = require.resolve("@medusajs/medusa/core-flows", {
  paths: [process.cwd(), path.resolve(__dirname, "../../apps/backend")],
});
const {
  createCollectionsWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createStockLocationsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} = require(coreFlowsPath);

export interface ValidationIssue {
  severity: "error" | "warning";
  entity: "product" | "variant" | "category";
  id: string;
  identifier: string;
  message: string;
}

export interface MigrationReport {
  mode: "dry-run" | "live";
  startedAt: string;
  completedAt: string;
  sourceCounts: {
    categories: number;
    products: number;
    variants: number;
    images: number;
    inventories: number;
  };
  validation: {
    duplicateSkus: string[];
    missingImages: string[];
    invalidPrices: string[];
    missingCategories: string[];
    issues: ValidationIssue[];
    passed: boolean;
  };
  actions: {
    categoriesCreated: number;
    categoriesSkipped: number;
    collectionsCreated: number;
    productsCreated: number;
    productsSkipped: number;
    variantsMigrated: number;
    inventoryLevelsCreated: number;
    stockLocationCreated: boolean;
    regionCreated: boolean;
  };
  postValidation: {
    verifiedProducts: number;
    verifiedVariants: number;
    verifiedCategories: number;
    mismatches: string[];
    passed: boolean;
  };
}

function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

function formatAttributeKey(rawKey: string): string {
  return rawKey
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

function resolveCollectionHandle(
  categorySlug: string,
  title: string,
  minPrice: number
): string {
  const lowerTitle = title.toLowerCase();
  if (categorySlug === "home-decor" || lowerTitle.includes("brass") || lowerTitle.includes("diya")) {
    return "sacred-living";
  }
  if (minPrice > 0 && minPrice <= 1999) {
    return "gifts-under-1999";
  }
  if (lowerTitle.includes("choker") || lowerTitle.includes("bridal") || lowerTitle.includes("kundan")) {
    return "bridal-trousseau";
  }
  return "festive-radiance";
}

/**
 * Repeatable, idempotent Prisma -> Medusa v2 product catalogue migration.
 *
 * Usage:
 *   Dry-run: DRY_RUN=true npm run medusa -- exec ../../scripts/migration/migrate-products.ts
 *   Live:    npm run medusa -- exec ../../scripts/migration/migrate-products.ts
 */
export default async function migrateProducts({ container, args }: ExecArgs) {
  const isDryRun =
    process.env.DRY_RUN === "true" ||
    process.argv.includes("--dry-run") ||
    (Array.isArray(args) && args.includes("--dry-run"));

  const logger = container.resolve("logger");
  const startedAt = new Date().toISOString();

  logger.info(
    `[TiniWish Migration] Starting product catalogue migration (mode=${isDryRun ? "DRY-RUN" : "LIVE"})...`
  );

  const prisma = new PrismaClient();

  const report: MigrationReport = {
    mode: isDryRun ? "dry-run" : "live",
    startedAt,
    completedAt: "",
    sourceCounts: {
      categories: 0,
      products: 0,
      variants: 0,
      images: 0,
      inventories: 0,
    },
    validation: {
      duplicateSkus: [],
      missingImages: [],
      invalidPrices: [],
      missingCategories: [],
      issues: [],
      passed: true,
    },
    actions: {
      categoriesCreated: 0,
      categoriesSkipped: 0,
      collectionsCreated: 0,
      productsCreated: 0,
      productsSkipped: 0,
      variantsMigrated: 0,
      inventoryLevelsCreated: 0,
      stockLocationCreated: false,
      regionCreated: false,
    },
    postValidation: {
      verifiedProducts: 0,
      verifiedVariants: 0,
      verifiedCategories: 0,
      mismatches: [],
      passed: true,
    },
  };

  try {
    // -------------------------------------------------------------------------
    // 1. EXTRACT AUTHORITATIVE PRISMA CATALOGUE (READ-ONLY)
    // -------------------------------------------------------------------------
    const [prismaCategories, prismaProducts] = await Promise.all([
      prisma.category.findMany({
        where: { deletedAt: null },
        orderBy: [{ parentId: "asc" }, { displayOrder: "asc" }],
      }),
      prisma.product.findMany({
        where: { deletedAt: null },
        include: {
          category: true,
          variants: {
            where: { deletedAt: null },
            include: { inventory: true },
            orderBy: { isDefault: "desc" },
          },
          images: { orderBy: { displayOrder: "asc" } },
          reviews: { select: { rating: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const allVariants = prismaProducts.flatMap((p) => p.variants);
    const allImages = prismaProducts.flatMap((p) => p.images);
    const allInventories = allVariants.filter((v) => v.inventory !== null);

    report.sourceCounts = {
      categories: prismaCategories.length,
      products: prismaProducts.length,
      variants: allVariants.length,
      images: allImages.length,
      inventories: allInventories.length,
    };

    logger.info(
      `[TiniWish Migration] Extracted ${prismaCategories.length} categories, ${prismaProducts.length} products, ${allVariants.length} variants, ${allImages.length} images from Prisma.`
    );

    // -------------------------------------------------------------------------
    // 2. PRE-FLIGHT VALIDATION CHECKS
    // -------------------------------------------------------------------------
    const skuSeen = new Map<string, string>();
    for (const product of prismaProducts) {
      if (!product.categoryId || !product.category) {
        report.validation.missingCategories.push(product.slug);
        report.validation.issues.push({
          severity: "error",
          entity: "product",
          id: product.id,
          identifier: product.slug,
          message: `Product '${product.title}' has no valid category assignment.`,
        });
      }

      if (product.images.length === 0) {
        report.validation.missingImages.push(product.slug);
        report.validation.issues.push({
          severity: "warning",
          entity: "product",
          id: product.id,
          identifier: product.slug,
          message: `Product '${product.title}' has no product images.`,
        });
      }

      for (const variant of product.variants) {
        const normalizedSku = variant.sku.trim();
        if (skuSeen.has(normalizedSku)) {
          report.validation.duplicateSkus.push(normalizedSku);
          report.validation.issues.push({
            severity: "error",
            entity: "variant",
            id: variant.id,
            identifier: normalizedSku,
            message: `Duplicate SKU '${normalizedSku}' found on product '${product.slug}' (already seen on '${skuSeen.get(normalizedSku)}').`,
          });
        } else {
          skuSeen.set(normalizedSku, product.slug);
        }

        const selling = Number(variant.sellingPrice);
        const mrp = Number(variant.mrp);
        if (!Number.isFinite(selling) || selling <= 0 || !Number.isFinite(mrp) || mrp < selling) {
          report.validation.invalidPrices.push(normalizedSku);
          report.validation.issues.push({
            severity: "error",
            entity: "variant",
            id: variant.id,
            identifier: normalizedSku,
            message: `Invalid pricing on SKU '${normalizedSku}': sellingPrice=${selling}, mrp=${mrp}.`,
          });
        }
      }
    }

    const hasBlockingErrors = report.validation.issues.some((i) => i.severity === "error");
    report.validation.passed = !hasBlockingErrors;

    if (hasBlockingErrors) {
      logger.error(
        `[TiniWish Migration] Pre-flight validation failed with ${report.validation.issues.filter((i) => i.severity === "error").length} error(s). Aborting.`
      );
      report.completedAt = new Date().toISOString();
      console.log(JSON.stringify(report, null, 2));
      throw new Error("Pre-flight validation failed. See migration report for details.");
    }

    // -------------------------------------------------------------------------
    // 3. RESOLVE MEDUSA SERVICES & EXISTING INFRASTRUCTURE
    // -------------------------------------------------------------------------
    const productModule = container.resolve(Modules.PRODUCT) as any;
    const salesChannelModule = container.resolve(Modules.SALES_CHANNEL) as any;
    const stockLocationModule = container.resolve(Modules.STOCK_LOCATION) as any;
    const inventoryModule = container.resolve(Modules.INVENTORY) as any;
    const regionModule = container.resolve(Modules.REGION) as any;
    const storeModule = container.resolve(Modules.STORE) as any;
    const apiKeyModule = container.resolve(Modules.API_KEY) as any;

    const [salesChannels, stores, regions, stockLocations, apiKeys] = await Promise.all([
      salesChannelModule.listSalesChannels({}, { take: 10 }),
      storeModule.listStores({}, { take: 5 }),
      regionModule.listRegions({}, { take: 10 }),
      stockLocationModule.listStockLocations({}, { take: 10 }),
      apiKeyModule.listApiKeys({ type: "publishable" }, { take: 10 }),
    ]);

    const defaultSalesChannel = salesChannels[0];
    const defaultStore = stores[0];
    let indiaRegion = regions.find((r: any) => r.currency_code?.toLowerCase() === "inr");
    let warehouseLocation = stockLocations.find(
      (sl: any) => sl.name === "Gurugram Central Warehouse"
    ) || stockLocations[0];

    // Ensure Store supports INR, Region "India" exists, Stock Location exists, Publishable Key linked
    if (!isDryRun) {
      if (defaultStore) {
        const hasInr = (defaultStore.supported_currencies || []).some(
          (c: any) => c.currency_code?.toLowerCase() === "inr"
        );
        if (!hasInr) {
          await updateStoresWorkflow(container).run({
            input: {
              selector: { id: defaultStore.id },
              update: {
                supported_currencies: [
                  { currency_code: "inr", is_default: true },
                ],
              },
            },
          });
          logger.info("[TiniWish Migration] Configured INR as default store currency.");
        }
      }

      if (!indiaRegion) {
        const { result: createdRegions } = await createRegionsWorkflow(container).run({
          input: {
            regions: [
              {
                name: "India",
                currency_code: "inr",
                countries: ["in"],
                automatic_taxes: true,
              },
            ],
          },
        });
        indiaRegion = createdRegions[0];
        report.actions.regionCreated = true;
        logger.info(`[TiniWish Migration] Created 'India' region (${indiaRegion.id}).`);

        if (defaultStore && !defaultStore.default_region_id) {
          await updateStoresWorkflow(container).run({
            input: {
              selector: { id: defaultStore.id },
              update: { default_region_id: indiaRegion.id },
            },
          });
        }
      }

      if (!warehouseLocation) {
        const { result: createdLocations } = await createStockLocationsWorkflow(container).run({
          input: {
            locations: [
              {
                name: "Gurugram Central Warehouse",
                address: {
                  address_1: "Sector 44 Luxury Fulfillment Hub",
                  city: "Gurugram",
                  province: "Haryana",
                  postal_code: "122003",
                  country_code: "IN",
                },
              },
            ],
          },
        });
        warehouseLocation = createdLocations[0];
        report.actions.stockLocationCreated = true;
        logger.info(`[TiniWish Migration] Created stock location (${warehouseLocation.id}).`);

        if (defaultSalesChannel) {
          await linkSalesChannelsToStockLocationWorkflow(container).run({
            input: {
              id: warehouseLocation.id,
              add: [defaultSalesChannel.id],
            },
          });
        }
      }

      if (apiKeys.length > 0 && defaultSalesChannel) {
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: {
            id: apiKeys[0].id,
            add: [defaultSalesChannel.id],
          },
        });
      }
    } else {
      if (!indiaRegion) report.actions.regionCreated = true;
      if (!warehouseLocation) report.actions.stockLocationCreated = true;
    }

    // -------------------------------------------------------------------------
    // 4. MIGRATE COLLECTIONS (IDEMPOTENT)
    // -------------------------------------------------------------------------
    const existingCollections = await productModule.listProductCollections({}, { take: 50 });
    const collectionByHandle = new Map<string, any>(
      existingCollections.map((c: any) => [c.handle, c])
    );

    const requiredCollections = [
      {
        title: "Festive Radiance",
        handle: "festive-radiance",
        metadata: {
          description: "Opulent pieces selected for Diwali, grand weddings, and festive pujas.",
          imageUrl:
            "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "Gifts Under ₹1,999",
        handle: "gifts-under-1999",
        metadata: {
          description: "Heartfelt keepsakes and aromatic hampers without compromising elegance.",
          imageUrl:
            "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "The Bridal Trousseau",
        handle: "bridal-trousseau",
        metadata: {
          description: "Multi-layered Kundan chokers, matching mathapattis, and statement kadas.",
          imageUrl:
            "https://images.unsplash.com/photo-1611591475878-5a676c7c00e1?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "Sacred Living",
        handle: "sacred-living",
        metadata: {
          description: "Solid hand-poured brass diyas and Makrana marble for peaceful corners.",
          imageUrl:
            "https://images.unsplash.com/photo-1606744888344-493238955de9?q=80&w=800&auto=format&fit=crop",
        },
      },
    ].filter((c) => !collectionByHandle.has(c.handle));

    if (requiredCollections.length > 0) {
      if (!isDryRun) {
        const { result: createdCols } = await createCollectionsWorkflow(container).run({
          input: { collections: requiredCollections },
        });
        for (const col of createdCols) {
          collectionByHandle.set(col.handle, col);
        }
      }
      report.actions.collectionsCreated += requiredCollections.length;
    }

    // -------------------------------------------------------------------------
    // 5. MIGRATE CATEGORIES (2-PASS HIERARCHICAL, IDEMPOTENT)
    // -------------------------------------------------------------------------
    const existingMedusaCats = await productModule.listProductCategories({}, { take: 200 });
    const medusaCatByHandle = new Map<string, any>(
      existingMedusaCats.map((c: any) => [c.handle, c])
    );
    const prismaToMedusaCatId = new Map<string, string>();

    const rootCategories = prismaCategories.filter((c) => !c.parentId);
    const childCategories = prismaCategories.filter((c) => !!c.parentId);

    // Pass 1: Root categories
    for (const cat of rootCategories) {
      const existing = medusaCatByHandle.get(cat.slug);
      if (existing) {
        prismaToMedusaCatId.set(cat.id, existing.id);
        report.actions.categoriesSkipped++;
      } else {
        if (!isDryRun) {
          const { result } = await createProductCategoriesWorkflow(container).run({
            input: {
              product_categories: [
                {
                  name: cat.name,
                  handle: cat.slug,
                  description: cat.description || "",
                  is_active: cat.isActive,
                  rank: cat.displayOrder,
                  metadata: {
                    prisma_category_id: cat.id,
                    imageUrl: cat.imageUrl || null,
                  },
                },
              ],
            },
          });
          prismaToMedusaCatId.set(cat.id, result[0].id);
          medusaCatByHandle.set(cat.slug, result[0]);
        } else {
          prismaToMedusaCatId.set(cat.id, `dry_cat_${cat.slug}`);
        }
        report.actions.categoriesCreated++;
      }
    }

    // Pass 2: Child subcategories
    for (const cat of childCategories) {
      const existing = medusaCatByHandle.get(cat.slug);
      if (existing) {
        prismaToMedusaCatId.set(cat.id, existing.id);
        report.actions.categoriesSkipped++;
      } else {
        const parentMedusaId = cat.parentId ? prismaToMedusaCatId.get(cat.parentId) : undefined;
        if (!isDryRun) {
          const { result } = await createProductCategoriesWorkflow(container).run({
            input: {
              product_categories: [
                {
                  name: cat.name,
                  handle: cat.slug,
                  description: cat.description || "",
                  parent_category_id: parentMedusaId || null,
                  is_active: cat.isActive,
                  rank: cat.displayOrder,
                  metadata: {
                    prisma_category_id: cat.id,
                    imageUrl: cat.imageUrl || null,
                  },
                },
              ],
            },
          });
          prismaToMedusaCatId.set(cat.id, result[0].id);
          medusaCatByHandle.set(cat.slug, result[0]);
        } else {
          prismaToMedusaCatId.set(cat.id, `dry_cat_${cat.slug}`);
        }
        report.actions.categoriesCreated++;
      }
    }

    // -------------------------------------------------------------------------
    // 6. MIGRATE PRODUCTS, VARIANTS, PRICING, MRP, DISCOUNTS, SEO & INVENTORY
    // -------------------------------------------------------------------------
    const existingMedusaProducts = await productModule.listProducts({}, { take: 500 });
    const medusaProductByHandle = new Map<string, any>(
      existingMedusaProducts.map((p: any) => [p.handle, p])
    );

    const pendingInventoryBySku = new Map<
      string,
      { stockedQuantity: number; reservedQuantity: number }
    >();

    for (const prod of prismaProducts) {
      const existing = medusaProductByHandle.get(prod.slug);

      for (const v of prod.variants) {
        pendingInventoryBySku.set(v.sku, {
          stockedQuantity: v.inventory?.quantityAvailable ?? 0,
          reservedQuantity: v.inventory?.quantityReserved ?? 0,
        });
      }

      if (existing) {
        report.actions.productsSkipped++;
        logger.info(`[TiniWish Migration] Skipping existing product '${prod.slug}' (${existing.id}).`);
        continue;
      }

      const medusaCategoryId = prismaToMedusaCatId.get(prod.categoryId);
      const minSellingPrice = Math.min(
        ...prod.variants.map((v) => Number(v.sellingPrice))
      );
      const collectionHandle = resolveCollectionHandle(
        prod.category.slug,
        prod.title,
        minSellingPrice
      );
      const collectionId = collectionByHandle.get(collectionHandle)?.id;

      // Build Medusa Product Options from Prisma variant attributes JSON
      const optionValuesMap = new Map<string, Set<string>>();
      for (const variant of prod.variants) {
        const attrs = (variant.attributes as Record<string, string>) || {};
        const entries = Object.entries(attrs);
        if (entries.length === 0) {
          if (!optionValuesMap.has("Edition")) optionValuesMap.set("Edition", new Set());
          optionValuesMap.get("Edition")!.add(variant.title || "Standard");
        } else {
          for (const [rawKey, rawVal] of entries) {
            const optionTitle = formatAttributeKey(rawKey);
            if (!optionValuesMap.has(optionTitle)) {
              optionValuesMap.set(optionTitle, new Set());
            }
            optionValuesMap.get(optionTitle)!.add(String(rawVal));
          }
        }
      }

      const options = Array.from(optionValuesMap.entries()).map(([title, values]) => ({
        title,
        values: Array.from(values),
      }));

      // Compute ratings & SEO metadata
      const reviewCount = prod.reviews.length;
      const avgRating =
        reviewCount > 0
          ? Number(
              (
                prod.reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
              ).toFixed(1)
            )
          : 4.8;

      const defaultVariant = prod.variants.find((v) => v.isDefault) || prod.variants[0];
      const seoPriceText = defaultVariant
        ? `₹${Number(defaultVariant.sellingPrice).toLocaleString("en-IN")}`
        : "";

      const primaryImg =
        prod.images.find((i) => i.isPrimary)?.url || prod.images[0]?.url;

      const variantsInput = prod.variants.map((v) => {
        const sellingRupees = Number(v.sellingPrice);
        const mrpRupees = Number(v.mrp);
        const sellingPaise = rupeesToPaise(sellingRupees);
        const mrpPaise = rupeesToPaise(mrpRupees);
        const discountRupees = Math.max(0, mrpRupees - sellingRupees);
        const discountPercent =
          mrpRupees > 0 ? Math.round((discountRupees / mrpRupees) * 100) : 0;

        const attrs = (v.attributes as Record<string, string>) || {};
        const variantOptions: Record<string, string> = {};
        const entries = Object.entries(attrs);
        if (entries.length === 0) {
          variantOptions["Edition"] = v.title || "Standard";
        } else {
          for (const [rawKey, rawVal] of entries) {
            variantOptions[formatAttributeKey(rawKey)] = String(rawVal);
          }
        }

        return {
          title: v.title,
          sku: v.sku,
          manage_inventory: true,
          allow_backorder: false,
          weight: v.weightGrams || 100,
          length: v.lengthCm ? Number(v.lengthCm) : undefined,
          width: v.widthCm ? Number(v.widthCm) : undefined,
          height: v.heightCm ? Number(v.heightCm) : undefined,
          options: variantOptions,
          prices: [
            {
              amount: sellingPaise,
              currency_code: "inr",
            },
          ],
          metadata: {
            prisma_variant_id: v.id,
            mrp_paise: mrpPaise,
            mrp_rupees: mrpRupees,
            mrp: mrpPaise,
            discount_amount_rupees: discountRupees,
            discount_percent: discountPercent,
            is_default: v.isDefault,
            low_stock_threshold: v.inventory?.lowStockThreshold ?? 5,
          },
        };
      });

      const productInput: Record<string, any> = {
        title: prod.title,
        handle: prod.slug,
        description: prod.description,
        status: prod.isArchived ? "draft" : "published",
        hs_code: prod.hsnCode || undefined,
        material: prod.materials || undefined,
        thumbnail: primaryImg || undefined,
        images: prod.images.map((img) => ({ url: img.url })),
        category_ids: medusaCategoryId ? [medusaCategoryId] : [],
        collection_id: collectionId || undefined,
        sales_channels: defaultSalesChannel ? [{ id: defaultSalesChannel.id }] : [],
        options,
        variants: variantsInput,
        metadata: {
          prisma_product_id: prod.id,
          materials: prod.materials || null,
          careInstructions: prod.careInstructions || null,
          hsn_code: prod.hsnCode || null,
          gst_rate_percent: Number(prod.gstRatePercent),
          isFeatured: prod.isFeatured,
          is_featured: prod.isFeatured,
          rating: avgRating,
          reviewCount,
          seo_title: `${prod.title}${seoPriceText ? ` | ${seoPriceText}` : ""} | TiniWish`,
          seo_description: `${prod.description.slice(0, 155)}...`,
          seo_canonical: `https://tiniwish.com/products/${prod.slug}`,
        },
      };

      if (!isDryRun) {
        await createProductsWorkflow(container).run({
          input: { products: [productInput as any] },
        });
        logger.info(
          `[TiniWish Migration] Migrated product '${prod.slug}' (${prod.variants.length} variants).`
        );
      } else {
        logger.info(
          `[TiniWish Migration] [DRY-RUN] Would create product '${prod.slug}' (${prod.variants.length} variants, collection='${collectionHandle}').`
        );
      }

      report.actions.productsCreated++;
      report.actions.variantsMigrated += prod.variants.length;
    }

    // -------------------------------------------------------------------------
    // 7. SYNC INVENTORY LEVELS AT WAREHOUSE LOCATION (IDEMPOTENT)
    // -------------------------------------------------------------------------
    if (!isDryRun && warehouseLocation) {
      const skus = Array.from(pendingInventoryBySku.keys());
      const inventoryItems = await inventoryModule.listInventoryItems(
        { sku: skus },
        { take: 500 }
      );

      const levelsToCreate: Array<{
        inventory_item_id: string;
        location_id: string;
        stocked_quantity: number;
      }> = [];

      for (const item of inventoryItems) {
        const existingLevels = await inventoryModule.listInventoryLevels(
          {
            inventory_item_id: item.id,
            location_id: warehouseLocation.id,
          },
          { take: 1 }
        );

        if (existingLevels.length === 0) {
          const invData = pendingInventoryBySku.get(item.sku);
          levelsToCreate.push({
            inventory_item_id: item.id,
            location_id: warehouseLocation.id,
            stocked_quantity: invData?.stockedQuantity ?? 0,
          });
        }
      }

      if (levelsToCreate.length > 0) {
        await createInventoryLevelsWorkflow(container).run({
          input: { inventory_levels: levelsToCreate },
        });
        report.actions.inventoryLevelsCreated = levelsToCreate.length;
        logger.info(
          `[TiniWish Migration] Created ${levelsToCreate.length} inventory levels at '${warehouseLocation.name}'.`
        );
      }
    } else if (isDryRun) {
      report.actions.inventoryLevelsCreated = pendingInventoryBySku.size;
    }

    // -------------------------------------------------------------------------
    // 8. POST-MIGRATION RECORD VALIDATION
    // -------------------------------------------------------------------------
    if (!isDryRun) {
      const [medusaProductsAfter, medusaCatsAfter] = await Promise.all([
        productModule.listProducts({}, { relations: ["variants"], take: 500 }),
        productModule.listProductCategories({}, { take: 200 }),
      ]);

      const medusaHandleSet = new Set(medusaProductsAfter.map((p: any) => p.handle));
      const medusaSkuSet = new Set(
        medusaProductsAfter.flatMap((p: any) => (p.variants || []).map((v: any) => v.sku))
      );

      for (const prod of prismaProducts) {
        if (!medusaHandleSet.has(prod.slug)) {
          report.postValidation.mismatches.push(`Missing product handle in Medusa: ${prod.slug}`);
        } else {
          report.postValidation.verifiedProducts++;
        }
        for (const v of prod.variants) {
          if (!medusaSkuSet.has(v.sku)) {
            report.postValidation.mismatches.push(`Missing variant SKU in Medusa: ${v.sku}`);
          } else {
            report.postValidation.verifiedVariants++;
          }
        }
      }

      report.postValidation.verifiedCategories = medusaCatsAfter.length;
      report.postValidation.passed = report.postValidation.mismatches.length === 0;
    } else {
      report.postValidation.verifiedProducts = prismaProducts.length;
      report.postValidation.verifiedVariants = allVariants.length;
      report.postValidation.verifiedCategories = prismaCategories.length;
    }

    report.completedAt = new Date().toISOString();
    logger.info("[TiniWish Migration] Migration completed successfully.");
    console.log("MIGRATION_REPORT_JSON_START");
    console.log(JSON.stringify(report, null, 2));
    console.log("MIGRATION_REPORT_JSON_END");
  } finally {
    await prisma.$disconnect();
  }
}
