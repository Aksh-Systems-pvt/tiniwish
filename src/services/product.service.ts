import { productRepository } from "@/repositories/product.repository";
import { categoryRepository } from "@/repositories/category.repository";
import { recommendationService } from "@/services/recommendation.service";
import { medusaProductService } from "@/services/medusa/medusa-product.service";
import { ProductDTO, ProductFilterParams, CategoryDTO, CollectionDTO } from "@/types/product";
import { NotFoundError } from "@/lib/errors";
import { parsePaginationParams, buildPaginationMeta } from "@/lib/pagination";
import { PaginatedData } from "@/types/api";
import { logger } from "@/lib/logger";

const CURATED_DEFAULT_COLLECTIONS: CollectionDTO[] = [
  {
    id: "col_festive_radiance",
    title: "Festive Radiance",
    handle: "festive-radiance",
    description: "Opulent pieces selected for Diwali, grand weddings, and festive pujas.",
    imageUrl: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "col_gifts_under_1999",
    title: "Gifts Under ₹1,999",
    handle: "gifts-under-1999",
    description: "Heartfelt keepsakes and aromatic hampers without compromising elegance.",
    imageUrl: "https://images.unsplash.com/photo-1549465220-1a8b9238cd48?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "col_bridal_trousseau",
    title: "The Bridal Trousseau",
    handle: "bridal-trousseau",
    description: "Multi-layered Kundan chokers, matching mathapattis, and statement kadas.",
    imageUrl: "https://images.unsplash.com/photo-1611591475878-5a676c7c00e1?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "col_sacred_living",
    title: "Sacred Living",
    handle: "sacred-living",
    description: "Solid hand-poured brass diyas and Makrana marble for peaceful corners.",
    imageUrl: "https://images.unsplash.com/photo-1606744888344-493238955de9?q=80&w=800&auto=format&fit=crop",
  },
];

export class ProductService {
  private isMedusaPreferred(): boolean {
    return (
      process.env.USE_MEDUSA_CATALOG === "true" ||
      (Boolean(process.env.MEDUSA_BACKEND_URL) && process.env.NODE_ENV !== "test")
    );
  }

  /**
   * Retrieves paginated products with applied filters.
   * Leverages Medusa v2 Store API when active, with resilient fallback to Prisma repository.
   */
  async getProducts(params: ProductFilterParams): Promise<PaginatedData<ProductDTO>> {
    if (this.isMedusaPreferred()) {
      try {
        const medusaResult = await medusaProductService.getProducts(params);
        if (medusaResult.items.length > 0 || process.env.NODE_ENV === "production") {
          return medusaResult;
        }
      } catch (error) {
        logger.warn("Medusa Store API products fetch failed, falling back to database repository", { error });
      }
    }

    const { page, limit } = parsePaginationParams({
      page: params.page,
      limit: params.limit,
      defaultLimit: 12,
    });

    const { items, totalCount } = await productRepository.findMany({
      ...params,
      page,
      limit,
    });

    const pagination = buildPaginationMeta(totalCount, page, limit);

    return {
      items,
      pagination,
    };
  }

  /**
   * Retrieves single product by slug or throws NotFoundError.
   */
  async getProductBySlug(slug: string): Promise<ProductDTO> {
    if (this.isMedusaPreferred()) {
      try {
        const medusaProduct = await medusaProductService.getProductBySlug(slug);
        if (medusaProduct) {
          return medusaProduct;
        }
      } catch (error) {
        logger.warn("Medusa Store API product by slug failed, falling back to database repository", { error, slug });
      }
    }

    const product = await productRepository.findBySlug(slug);
    if (!product) {
      throw new NotFoundError(`Product with slug '${slug}' not found`);
    }
    return product;
  }

  /**
   * Retrieves featured products for homepage.
   */
  async getFeaturedProducts(limit: number = 4): Promise<ProductDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const data = await medusaProductService.getProducts({ isFeatured: true, limit, page: 1 });
        if (data.items.length > 0) return data.items.slice(0, limit);
      } catch {
        // Fall back below
      }
    }

    const { items } = await productRepository.findMany({
      page: 1,
      limit,
      isFeatured: true,
    });

    return items;
  }

  /**
   * Retrieves new arrivals for homepage.
   */
  async getNewArrivals(limit: number = 4): Promise<ProductDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const data = await medusaProductService.getProducts({ sortBy: "newest", limit, page: 1 });
        if (data.items.length > 0) return data.items.slice(0, limit);
      } catch {
        // Fall back below
      }
    }

    const { items } = await productRepository.findMany({
      page: 1,
      limit,
      sortBy: "newest",
    });

    return items;
  }

  /**
   * Retrieves best sellers for homepage.
   */
  async getBestSellers(limit: number = 4): Promise<ProductDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const data = await medusaProductService.getProducts({ sortBy: "rating", limit, page: 1 });
        if (data.items.length > 0) return data.items.slice(0, limit);
      } catch {
        // Fall back below
      }
    }

    const { items } = await productRepository.findMany({
      page: 1,
      limit,
      sortBy: "rating",
    });

    return items;
  }

  /**
   * Retrieves products for a specific category.
   */
  async getProductsByCategory(categorySlug: string, limit: number = 4): Promise<ProductDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const data = await medusaProductService.getProducts({ categorySlug, limit, page: 1 });
        if (data.items.length > 0) return data.items.slice(0, limit);
      } catch {
        // Fall back below
      }
    }

    const { items } = await productRepository.findMany({
      categorySlug,
      page: 1,
      limit,
    });

    return items;
  }

  /**
   * Retrieves related and similar product recommendations based on category, attributes, and price tier.
   */
  async getRelatedProducts(productId: string, categorySlug?: string, limit: number = 4): Promise<ProductDTO[]> {
    try {
      return await recommendationService.getSimilarProducts(productId, limit);
    } catch {
      const { items } = await this.getProducts({
        categorySlug,
        page: 1,
        limit: 10,
      });

      return items.filter((p) => p.id !== productId).slice(0, limit);
    }
  }

  /**
   * Retrieves all categories and their subcategories.
   */
  async getCategories(): Promise<CategoryDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const medusaCats = await medusaProductService.getCategories();
        if (medusaCats.length > 0) return medusaCats;
      } catch (error) {
        logger.warn("Medusa Store API categories failed, falling back to database repository", { error });
      }
    }

    return categoryRepository.findAll();
  }

  /**
   * Retrieves category by slug.
   */
  async getCategoryBySlug(slug: string): Promise<CategoryDTO> {
    if (this.isMedusaPreferred()) {
      try {
        const cat = await medusaProductService.getCategoryBySlug(slug);
        if (cat) return cat;
      } catch (error) {
        logger.warn("Medusa Store API category by slug failed, falling back to database repository", { error, slug });
      }
    }

    const category = await categoryRepository.findBySlug(slug);
    if (!category) {
      throw new NotFoundError(`Category with slug '${slug}' not found`);
    }
    return category;
  }

  /**
   * Retrieves all product collections from Medusa or curated luxury defaults.
   */
  async getCollections(): Promise<CollectionDTO[]> {
    if (this.isMedusaPreferred()) {
      try {
        const collections = await medusaProductService.getCollections();
        if (collections.length > 0) return collections;
      } catch (error) {
        logger.warn("Medusa Store API collections failed, falling back to curated defaults", { error });
      }
    }

    return CURATED_DEFAULT_COLLECTIONS;
  }

  /**
   * Retrieves a single collection by handle/slug.
   */
  async getCollectionBySlug(slug: string): Promise<CollectionDTO> {
    if (this.isMedusaPreferred()) {
      try {
        const collection = await medusaProductService.getCollectionBySlug(slug);
        if (collection) return collection;
      } catch (error) {
        logger.warn("Medusa Store API collection by slug failed", { error, slug });
      }
    }

    const found = CURATED_DEFAULT_COLLECTIONS.find((c) => c.handle === slug);
    if (found) return found;

    throw new NotFoundError(`Collection with slug '${slug}' not found`);
  }

  /**
   * Retrieves paginated products for a specific collection.
   */
  async getProductsByCollection(collectionSlug: string, params: ProductFilterParams = {}): Promise<PaginatedData<ProductDTO>> {
    return this.getProducts({
      ...params,
      collectionSlug,
    });
  }
}

export const productService = new ProductService();
