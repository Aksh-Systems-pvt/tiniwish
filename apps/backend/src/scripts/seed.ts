import { ExecArgs } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

/**
 * TiniWish Medusa v2 Catalog Seed Script
 * Populates Medusa with TiniWish luxury collections, categories, and products.
 * Run with: npm --workspace=backend run medusa -- exec ./src/scripts/seed.ts
 */
export default async function seedTiniWishCatalogue({ container }: ExecArgs) {
  const logger = container.resolve("logger");
  const productService = container.resolve(Modules.PRODUCT);

  logger.info("Starting TiniWish luxury catalog seed...");

  try {
    // 1. Seed Collections
    const existingCollections = await (productService as any).listProductCollections({
      handle: ["festive-radiance", "gifts-under-1999", "bridal-trousseau", "sacred-living"],
    });

    const existingHandles = new Set(existingCollections.map((c: any) => c.handle));

    const collectionsToCreate = [
      {
        title: "Festive Radiance",
        handle: "festive-radiance",
        metadata: {
          description: "Opulent pieces selected for Diwali, grand weddings, and festive pujas.",
          imageUrl: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "Gifts Under ₹1,999",
        handle: "gifts-under-1999",
        metadata: {
          description: "Heartfelt keepsakes and aromatic hampers without compromising elegance.",
          imageUrl: "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "The Bridal Trousseau",
        handle: "bridal-trousseau",
        metadata: {
          description: "Multi-layered Kundan chokers, matching mathapattis, and statement kadas.",
          imageUrl: "https://images.unsplash.com/photo-1611591475878-5a676c7c00e1?q=80&w=800&auto=format&fit=crop",
        },
      },
      {
        title: "Sacred Living",
        handle: "sacred-living",
        metadata: {
          description: "Solid hand-poured brass diyas and Makrana marble for peaceful corners.",
          imageUrl: "https://images.unsplash.com/photo-1606744888344-493238955de9?q=80&w=800&auto=format&fit=crop",
        },
      },
    ].filter((col) => !existingHandles.has(col.handle));

    if (collectionsToCreate.length > 0) {
      await (productService as any).createProductCollections(collectionsToCreate);
      logger.info(`Created ${collectionsToCreate.length} TiniWish luxury collections.`);
    }

    // 2. Seed Root Categories
    const existingCats = await (productService as any).listProductCategories({
      handle: ["jewellery", "gifts", "home-decor"],
    });
    const catMap = new Map(existingCats.map((c: any) => [c.handle, c.id]));

    if (!catMap.has("jewellery")) {
      const cat = await (productService as any).createProductCategories({
        name: "Artificial Jewellery",
        handle: "jewellery",
        description: "Handcrafted Kundan, Polki, American Diamond, and temple jewellery.",
        metadata: {
          imageUrl: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=85&w=1920&auto=format&fit=crop",
        },
      });
      catMap.set("jewellery", cat.id);
    }

    if (!catMap.has("gifts")) {
      const cat = await (productService as any).createProductCategories({
        name: "Charming Gifts",
        handle: "gifts",
        description: "Curated gift boxes, brass keepsakes, and personalized wedding hampers.",
        metadata: {
          imageUrl: "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=85&w=1920&auto=format&fit=crop",
        },
      });
      catMap.set("gifts", cat.id);
    }

    if (!catMap.has("home-decor")) {
      const cat = await (productService as any).createProductCategories({
        name: "Timeless Home Décor",
        handle: "home-decor",
        description: "Handcrafted brass diyas, urlis, and heritage artisanal pieces.",
        metadata: {
          imageUrl: "https://images.unsplash.com/photo-1606744888344-493238955de9?q=85&w=1920&auto=format&fit=crop",
        },
      });
      catMap.set("home-decor", cat.id);
    }

    logger.info("TiniWish seed completed successfully.");
  } catch (err) {
    logger.error("Failed seeding TiniWish catalogue in Medusa:", err as Error);
    throw err;
  }
}
