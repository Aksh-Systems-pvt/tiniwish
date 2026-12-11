"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = seedTiniWishCatalogue;
const utils_1 = require("@medusajs/framework/utils");
/**
 * TiniWish Medusa v2 Catalog Seed Script
 * Populates Medusa with TiniWish luxury collections, categories, and products.
 * Run with: npm --workspace=backend run medusa -- exec ./src/scripts/seed.ts
 */
async function seedTiniWishCatalogue({ container }) {
    const logger = container.resolve("logger");
    const productService = container.resolve(utils_1.Modules.PRODUCT);
    logger.info("Starting TiniWish luxury catalog seed...");
    try {
        // 1. Seed Collections
        const existingCollections = await productService.listProductCollections({
            handle: ["festive-radiance", "gifts-under-1999", "bridal-trousseau", "sacred-living"],
        });
        const existingHandles = new Set(existingCollections.map((c) => c.handle));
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
            await productService.createProductCollections(collectionsToCreate);
            logger.info(`Created ${collectionsToCreate.length} TiniWish luxury collections.`);
        }
        // 2. Seed Root Categories
        const existingCats = await productService.listProductCategories({
            handle: ["jewellery", "gifts", "home-decor"],
        });
        const catMap = new Map(existingCats.map((c) => [c.handle, c.id]));
        if (!catMap.has("jewellery")) {
            const cat = await productService.createProductCategories({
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
            const cat = await productService.createProductCategories({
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
            const cat = await productService.createProductCategories({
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
    }
    catch (err) {
        logger.error("Failed seeding TiniWish catalogue in Medusa:", err);
        throw err;
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2VlZC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9zY3JpcHRzL3NlZWQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFRQSx3Q0FxR0M7QUE1R0QscURBQW9EO0FBRXBEOzs7O0dBSUc7QUFDWSxLQUFLLFVBQVUscUJBQXFCLENBQUMsRUFBRSxTQUFTLEVBQVk7SUFDekUsTUFBTSxNQUFNLEdBQUcsU0FBUyxDQUFDLE9BQU8sQ0FBQyxRQUFRLENBQUMsQ0FBQztJQUMzQyxNQUFNLGNBQWMsR0FBRyxTQUFTLENBQUMsT0FBTyxDQUFDLGVBQU8sQ0FBQyxPQUFPLENBQUMsQ0FBQztJQUUxRCxNQUFNLENBQUMsSUFBSSxDQUFDLDBDQUEwQyxDQUFDLENBQUM7SUFFeEQsSUFBSSxDQUFDO1FBQ0gsc0JBQXNCO1FBQ3RCLE1BQU0sbUJBQW1CLEdBQUcsTUFBTyxjQUFzQixDQUFDLHNCQUFzQixDQUFDO1lBQy9FLE1BQU0sRUFBRSxDQUFDLGtCQUFrQixFQUFFLGtCQUFrQixFQUFFLGtCQUFrQixFQUFFLGVBQWUsQ0FBQztTQUN0RixDQUFDLENBQUM7UUFFSCxNQUFNLGVBQWUsR0FBRyxJQUFJLEdBQUcsQ0FBQyxtQkFBbUIsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFNLEVBQUUsRUFBRSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDO1FBRS9FLE1BQU0sbUJBQW1CLEdBQUc7WUFDMUI7Z0JBQ0UsS0FBSyxFQUFFLGtCQUFrQjtnQkFDekIsTUFBTSxFQUFFLGtCQUFrQjtnQkFDMUIsUUFBUSxFQUFFO29CQUNSLFdBQVcsRUFBRSx3RUFBd0U7b0JBQ3JGLFFBQVEsRUFBRSw4RkFBOEY7aUJBQ3pHO2FBQ0Y7WUFDRDtnQkFDRSxLQUFLLEVBQUUsb0JBQW9CO2dCQUMzQixNQUFNLEVBQUUsa0JBQWtCO2dCQUMxQixRQUFRLEVBQUU7b0JBQ1IsV0FBVyxFQUFFLHlFQUF5RTtvQkFDdEYsUUFBUSxFQUFFLDJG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