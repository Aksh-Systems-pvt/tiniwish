import { describe, it, expect, vi, beforeEach } from "vitest";
import { medusaProductService } from "@/services/medusa/medusa-product.service";
import { productService } from "@/services/product.service";
import { medusaClient } from "@/lib/medusa/client";
import { paiseToRupees } from "@tiniwish/shared";

describe("Medusa v2 Storefront Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("Currency & Price Conversion", () => {
    it("converts Medusa paise prices to standard Rupee values accurately", () => {
      expect(paiseToRupees(169900)).toBe(1699);
      expect(paiseToRupees(389900)).toBe(3899);
      expect(paiseToRupees(9900)).toBe(99);
      expect(paiseToRupees(0)).toBe(0);
    });
  });

  describe("Product Mapper (mapMedusaProductToDTO)", () => {
    const mockMedusaProduct = {
      id: "prod_01JMEDUSAJEWELLERY01",
      title: "Noor Meenakari & Kundan Choker Necklace Set",
      handle: "noor-meenakari-kundan-choker-set",
      description: "Handcrafted 18K gold micro-plated necklace set featuring uncut polki motifs.",
      status: "published",
      thumbnail: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800",
      images: [
        {
          id: "img_01",
          url: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800",
        },
        {
          id: "img_02",
          url: "https://images.unsplash.com/photo-1611591475878-5a676c7c00e1?q=80&w=800",
        },
      ],
      categories: [
        {
          id: "cat_jewellery",
          name: "Artificial Jewellery",
          handle: "jewellery",
        },
      ],
      collection: {
        id: "col_festive",
        title: "Festive Radiance",
        handle: "festive-radiance",
      },
      metadata: {
        materials: "Brass base, 18K yellow gold micro-plating, cultured pearls",
        careInstructions: "Keep in dry airtight velvet box; avoid direct perfume spray.",
        rating: 4.9,
        reviewCount: 38,
        isFeatured: true,
      },
      variants: [
        {
          id: "var_01",
          title: "Mint Green / 18K Gold Plated",
          sku: "TW-NOOR-MG-01",
          manage_inventory: true,
          inventory_quantity: 14,
          weight: 180,
          calculated_price: {
            calculated_amount: 329900,
            original_amount: 449900,
            currency_code: "inr",
          },
          options: [
            {
              option: { title: "Colour" },
              value: "Mint Green",
            },
            {
              option: { title: "Finish" },
              value: "18K Gold Plated",
            },
          ],
          metadata: {
            mrp: 449900,
          },
        },
      ],
    };

    it("correctly maps Medusa Store Product to TiniWish ProductDTO", () => {
      const dto = medusaProductService.mapMedusaProductToDTO(mockMedusaProduct);

      expect(dto.id).toBe("prod_01JMEDUSAJEWELLERY01");
      expect(dto.title).toBe("Noor Meenakari & Kundan Choker Necklace Set");
      expect(dto.slug).toBe("noor-meenakari-kundan-choker-set");
      expect(dto.categoryName).toBe("Artificial Jewellery");
      expect(dto.categorySlug).toBe("jewellery");
      expect(dto.collectionTitle).toBe("Festive Radiance");
      expect(dto.collectionSlug).toBe("festive-radiance");
      expect(dto.isFeatured).toBe(true);
      expect(dto.isArchived).toBe(false);
      expect(dto.rating).toBe(4.9);
      expect(dto.reviewCount).toBe(38);
      expect(dto.materials).toContain("18K yellow gold");

      // Verify images
      expect(dto.images.length).toBe(2);
      expect(dto.images[0].isPrimary).toBe(true);
      expect(dto.images[0].url).toBe(mockMedusaProduct.images[0].url);

      // Verify variant & pricing in rupees
      expect(dto.variants.length).toBe(1);
      const variant = dto.variants[0];
      expect(variant.sku).toBe("TW-NOOR-MG-01");
      expect(variant.sellingPrice).toBe(3299); // 329900 paise converted to Rs. 3,299
      expect(variant.mrp).toBe(4499);
      expect(variant.stockQuantity).toBe(14);
      expect(variant.attributes["Colour"]).toBe("Mint Green");
      expect(variant.attributes["Finish"]).toBe("18K Gold Plated");
    });

    it("handles products with missing variants and metadata gracefully", () => {
      const minimalProduct = {
        id: "prod_minimal_01",
        title: "Artisanal Brass Urli",
        handle: "artisanal-brass-urli",
      };

      const dto = medusaProductService.mapMedusaProductToDTO(minimalProduct);
      expect(dto.id).toBe("prod_minimal_01");
      expect(dto.title).toBe("Artisanal Brass Urli");
      expect(dto.images.length).toBeGreaterThan(0);
      expect(dto.variants.length).toBeGreaterThan(0);
      expect(dto.variants[0].sellingPrice).toBeGreaterThan(0);
      expect(dto.rating).toBe(4.8); // Default luxury rating
    });
  });

  describe("ProductService Collections Integration", () => {
    it("returns curated collections list", async () => {
      const collections = await productService.getCollections();
      expect(collections.length).toBeGreaterThanOrEqual(4);
      expect(collections[0]).toHaveProperty("title");
      expect(collections[0]).toHaveProperty("handle");
    });

    it("retrieves a collection by handle or throws NotFoundError for nonexistent collection", async () => {
      const collection = await productService.getCollectionBySlug("festive-radiance");
      expect(collection.handle).toBe("festive-radiance");
      expect(collection.title).toBe("Festive Radiance");

      await expect(productService.getCollectionBySlug("nonexistent-col-slug-12345")).rejects.toThrow();
    });
  });

  describe("Medusa Store API Delegation", () => {
    it("delegates to medusaClient when USE_MEDUSA_CATALOG is true", async () => {
      const originalEnv = process.env.USE_MEDUSA_CATALOG;
      process.env.USE_MEDUSA_CATALOG = "true";

      const listSpy = vi.spyOn(medusaClient.store.product, "list").mockResolvedValueOnce({
        products: [
          {
            id: "prod_mock_01",
            title: "Royal Kundan Kada",
            handle: "royal-kundan-kada",
            variants: [{ id: "var_01", calculated_price: { calculated_amount: 219900 } }],
          },
        ],
        count: 1,
        offset: 0,
        limit: 12,
      } as any);

      const result = await productService.getProducts({ page: 1, limit: 12 });
      expect(listSpy).toHaveBeenCalled();
      expect(result.items.length).toBe(1);
      expect(result.items[0].id).toBe("prod_mock_01");
      expect(result.items[0].title).toBe("Royal Kundan Kada");

      process.env.USE_MEDUSA_CATALOG = originalEnv;
    });
  });
});
