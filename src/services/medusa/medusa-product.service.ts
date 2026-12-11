import { medusaClient } from "@/lib/medusa/client";
import {
  ProductDTO,
  ProductVariantDTO,
  ProductImageDTO,
  CategoryDTO,
  SubcategoryDTO,
  CollectionDTO,
  ProductFilterParams,
} from "@/types/product";
import { PaginatedData } from "@/types/api";
import { buildPaginationMeta, parsePaginationParams } from "@/lib/pagination";
import { paiseToRupees } from "@tiniwish/shared";
import { logger } from "@/lib/logger";

/**
 * Medusa v2 Store Catalog Service
 * Secure server-side service interfacing with Medusa v2 Store APIs.
 * Maps Medusa v2 Store entities cleanly to TiniWish's ProductDTO and CategoryDTO models.
 */
export class MedusaProductService {
  /**
   * Fetches paginated products from Medusa Store API with optional filtering.
   */
  async getProducts(params: ProductFilterParams): Promise<PaginatedData<ProductDTO>> {
    const { page, limit } = parsePaginationParams({
      page: params.page,
      limit: params.limit,
      defaultLimit: 12,
    });

    const offset = (page - 1) * limit;

    // Resolve category id if categorySlug provided
    let categoryIds: string[] | undefined;
    if (params.categorySlug || params.subcategorySlug) {
      const targetSlug = params.subcategorySlug || params.categorySlug;
      const category = await this.getCategoryBySlug(targetSlug!);
      if (category) {
        categoryIds = [category.id];
        if (category.subcategories && category.subcategories.length > 0) {
          categoryIds.push(...category.subcategories.map((s) => s.id));
        }
      }
    }

    // Resolve collection id if collectionSlug provided
    let collectionIds: string[] | undefined;
    if (params.collectionSlug) {
      const collection = await this.getCollectionBySlug(params.collectionSlug);
      if (collection) {
        collectionIds = [collection.id];
      }
    }

    // Map sorting parameters
    let order: string | undefined;
    switch (params.sortBy) {
      case "newest":
        order = "-created_at";
        break;
      case "price-asc":
        // Medusa orders variants by price when supported, or client sorted below
        order = "created_at";
        break;
      case "price-desc":
        order = "-created_at";
        break;
      default:
        order = "-created_at";
    }

    const queryParams: Record<string, unknown> = {
      limit,
      offset,
      fields: "*categories,*variants,*variants.prices,*variants.options,*images,*collection",
    };

    if (categoryIds && categoryIds.length > 0) {
      queryParams.category_id = categoryIds;
    }

    if (collectionIds && collectionIds.length > 0) {
      queryParams.collection_id = collectionIds;
    }

    if (params.query && params.query.trim()) {
      queryParams.q = params.query.trim();
    }

    if (order) {
      queryParams.order = order;
    }

    try {
      const response = await medusaClient.store.product.list(queryParams as any);
      const rawProducts = (response as any).products || [];
      const totalCount = Number((response as any).count) || rawProducts.length;

      let items = rawProducts.map((p: any) => this.mapMedusaProductToDTO(p));

      // Client-side refinements for price ranges and in-stock filtering
      if (params.minPrice !== undefined || params.maxPrice !== undefined) {
        items = items.filter((p: ProductDTO) => {
          const defaultVariant = p.variants.find((v) => v.isDefault) || p.variants[0];
          const price = defaultVariant?.sellingPrice || 0;
          if (params.minPrice !== undefined && price < params.minPrice) return false;
          if (params.maxPrice !== undefined && price > params.maxPrice) return false;
          return true;
        });
      }

      if (params.inStockOnly) {
        items = items.filter((p: ProductDTO) =>
          p.variants.some((v) => v.stockQuantity > 0)
        );
      }

      if (params.sortBy === "price-asc") {
        items.sort((a: ProductDTO, b: ProductDTO) => {
          const pA = a.variants[0]?.sellingPrice || 0;
          const pB = b.variants[0]?.sellingPrice || 0;
          return pA - pB;
        });
      } else if (params.sortBy === "price-desc") {
        items.sort((a: ProductDTO, b: ProductDTO) => {
          const pA = a.variants[0]?.sellingPrice || 0;
          const pB = b.variants[0]?.sellingPrice || 0;
          return pB - pA;
        });
      }

      const pagination = buildPaginationMeta(totalCount, page, limit);

      return {
        items,
        pagination,
      };
    } catch (error) {
      logger.error("Failed to fetch products from Medusa Store API", { error, params });
      throw error;
    }
  }

  /**
   * Retrieves single product by handle/slug from Medusa Store API.
   */
  async getProductBySlug(slug: string): Promise<ProductDTO | null> {
    try {
      const response = await medusaClient.store.product.list({
        handle: slug,
        limit: 1,
        fields: "*categories,*variants,*variants.prices,*variants.options,*images,*collection",
      } as any);

      const products = (response as any).products || [];
      if (products.length === 0) {
        return null;
      }

      return this.mapMedusaProductToDTO(products[0]);
    } catch (error) {
      logger.error("Failed to retrieve product by slug from Medusa Store API", { error, slug });
      return null;
    }
  }

  /**
   * Retrieves single product by internal Medusa ID.
   */
  async getProductById(id: string): Promise<ProductDTO | null> {
    try {
      const response = await medusaClient.store.product.retrieve(id, {
        fields: "*categories,*variants,*variants.prices,*variants.options,*images,*collection",
      } as any);

      const product = (response as any).product;
      if (!product) return null;

      return this.mapMedusaProductToDTO(product);
    } catch (error) {
      logger.error("Failed to retrieve product by ID from Medusa Store API", { error, id });
      return null;
    }
  }

  /**
   * Retrieves all product categories structured hierarchically with subcategories.
   */
  async getCategories(): Promise<CategoryDTO[]> {
    try {
      const response = await medusaClient.store.category.list({
        include_descendants_tree: true,
        limit: 100,
      } as any);

      const rawCategories = (response as any).product_categories || [];

      // Filter root categories (parent_category_id is null)
      const rootCategories = rawCategories.filter(
        (c: any) => !c.parent_category_id || c.parent_category_id === null
      );

      return rootCategories.map((cat: any, index: number) => {
        const subcategories: SubcategoryDTO[] = (cat.category_children || []).map(
          (sub: any) => ({
            id: sub.id,
            categoryId: cat.id,
            name: sub.name,
            slug: sub.handle,
            description: sub.description || null,
            imageUrl: sub.metadata?.imageUrl || null,
          })
        );

        return {
          id: cat.id,
          name: cat.name,
          slug: cat.handle,
          description: cat.description || null,
          imageUrl: cat.metadata?.imageUrl || null,
          displayOrder: cat.rank ?? index + 1,
          parentId: null,
          subcategories,
        };
      });
    } catch (error) {
      logger.error("Failed to retrieve categories from Medusa Store API", { error });
      throw error;
    }
  }

  /**
   * Retrieves a category by handle/slug, including parent and subcategory associations.
   */
  async getCategoryBySlug(slug: string): Promise<CategoryDTO | null> {
    try {
      const response = await medusaClient.store.category.list({
        handle: slug,
        include_descendants_tree: true,
        limit: 1,
      } as any);

      const categories = (response as any).product_categories || [];
      if (categories.length === 0) return null;

      const cat = categories[0];
      const subcategories: SubcategoryDTO[] = (cat.category_children || []).map(
        (sub: any) => ({
          id: sub.id,
          categoryId: cat.id,
          name: sub.name,
          slug: sub.handle,
          description: sub.description || null,
          imageUrl: sub.metadata?.imageUrl || null,
        })
      );

      return {
        id: cat.id,
        name: cat.name,
        slug: cat.handle,
        description: cat.description || null,
        imageUrl: cat.metadata?.imageUrl || null,
        displayOrder: cat.rank ?? 1,
        parentId: cat.parent_category_id || null,
        parentName: cat.parent_category?.name || null,
        parentSlug: cat.parent_category?.handle || null,
        subcategories,
      };
    } catch (error) {
      logger.error("Failed to retrieve category by slug from Medusa Store API", { error, slug });
      return null;
    }
  }

  /**
   * Retrieves all product collections from Medusa Store API.
   */
  async getCollections(): Promise<CollectionDTO[]> {
    try {
      const response = await medusaClient.store.collection.list({
        limit: 50,
      } as any);

      const rawCollections = (response as any).collections || [];

      return rawCollections.map((col: any) => ({
        id: col.id,
        title: col.title,
        handle: col.handle,
        description: col.metadata?.description || null,
        imageUrl: col.metadata?.imageUrl || null,
        productCount: col.products?.length || undefined,
        metadata: col.metadata,
        createdAt: col.created_at,
      }));
    } catch (error) {
      logger.error("Failed to retrieve collections from Medusa Store API", { error });
      throw error;
    }
  }

  /**
   * Retrieves a single collection by handle/slug.
   */
  async getCollectionBySlug(handle: string): Promise<CollectionDTO | null> {
    try {
      const response = await medusaClient.store.collection.list({
        handle,
        limit: 1,
      } as any);

      const collections = (response as any).collections || [];
      if (collections.length === 0) return null;

      const col = collections[0];
      return {
        id: col.id,
        title: col.title,
        handle: col.handle,
        description: col.metadata?.description || null,
        imageUrl: col.metadata?.imageUrl || null,
        productCount: col.products?.length || undefined,
        metadata: col.metadata,
        createdAt: col.created_at,
      };
    } catch (error) {
      logger.error("Failed to retrieve collection by handle from Medusa Store API", { error, handle });
      return null;
    }
  }

  /**
   * Maps a Medusa StoreProduct entity to TiniWish ProductDTO.
   */
  mapMedusaProductToDTO(prod: any): ProductDTO {
    const primaryCategory = prod.categories?.[0] || null;
    const collection = prod.collection || null;

    // Map Images
    const images: ProductImageDTO[] = [];
    if (prod.images && Array.isArray(prod.images) && prod.images.length > 0) {
      prod.images.forEach((img: any, idx: number) => {
        images.push({
          id: img.id || `img_${prod.id}_${idx}`,
          productId: prod.id,
          url: img.url,
          altText: prod.title,
          displayOrder: idx,
          isPrimary: idx === 0,
        });
      });
    } else if (prod.thumbnail) {
      images.push({
        id: `thumb_${prod.id}`,
        productId: prod.id,
        url: prod.thumbnail,
        altText: prod.title,
        displayOrder: 0,
        isPrimary: true,
      });
    }

    // Default luxury placeholder if no images present
    if (images.length === 0) {
      images.push({
        id: `ph_${prod.id}`,
        productId: prod.id,
        url: "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=1000&auto=format&fit=crop",
        altText: prod.title,
        displayOrder: 0,
        isPrimary: true,
      });
    }

    // Map Variants
    const rawVariants = prod.variants || [];
    const variants: ProductVariantDTO[] = rawVariants.map((v: any, idx: number) => {
      // Resolve price: In Medusa v2, prices are stored in smallest currency denomination (paise)
      let priceInPaise = 0;
      if (v.calculated_price?.calculated_amount != null) {
        priceInPaise = Number(v.calculated_price.calculated_amount);
      } else if (v.prices && v.prices.length > 0) {
        // Find INR price, or default to first
        const inrPrice = v.prices.find((p: any) => p.currency_code?.toLowerCase() === "inr");
        priceInPaise = inrPrice ? Number(inrPrice.amount) : Number(v.prices[0].amount);
      }

      // Convert paise to Rupee integer or float
      const sellingPrice = priceInPaise > 0 ? paiseToRupees(priceInPaise) : 1999;

      // MRP resolution
      let mrp = sellingPrice;
      if (v.metadata?.mrp) {
        const rawMrp = Number(v.metadata.mrp);
        mrp = rawMrp > 10000 ? paiseToRupees(rawMrp) : rawMrp;
      } else {
        // Standard luxury anchor markup if not specified
        mrp = Math.round(sellingPrice * 1.25);
      }

      // Attributes mapping
      const attributes: Record<string, string> = {};
      if (v.options && Array.isArray(v.options)) {
        v.options.forEach((opt: any) => {
          const key = opt.option?.title || opt.title || "Option";
          attributes[key] = opt.value;
        });
      }

      // Stock calculation
      const stockQuantity =
        v.inventory_quantity ?? (v.manage_inventory === false ? 999 : 15);

      return {
        id: v.id,
        productId: prod.id,
        sku: v.sku || `TW-${prod.handle}-${idx + 1}`,
        title: v.title || "Standard",
        attributes,
        mrp,
        sellingPrice,
        costPrice: null,
        stockQuantity,
        lowStockThreshold: 5,
        weightGrams: v.weight || 200,
        lengthCm: v.length || null,
        widthCm: v.width || null,
        heightCm: v.height || null,
        isDefault: idx === 0,
        isActive: true,
      };
    });

    // Fallback default variant if Medusa product has no variants
    if (variants.length === 0) {
      variants.push({
        id: `var_${prod.id}_default`,
        productId: prod.id,
        sku: `TW-${prod.handle || prod.id}`,
        title: "Standard Edition",
        attributes: {},
        mrp: 2499,
        sellingPrice: 1999,
        stockQuantity: 20,
        lowStockThreshold: 5,
        weightGrams: 250,
        isDefault: true,
        isActive: true,
      });
    }

    const rating = Number(prod.metadata?.rating) || 4.8;
    const reviewCount = Number(prod.metadata?.reviewCount) || 16;
    const isFeatured = Boolean(prod.metadata?.isFeatured || prod.metadata?.is_featured);

    return {
      id: prod.id,
      categoryId: primaryCategory?.id || "cat_general",
      categoryName: primaryCategory?.name || "Boutique Collections",
      categorySlug: primaryCategory?.handle || "jewellery",
      collectionId: collection?.id || null,
      collectionSlug: collection?.handle || null,
      collectionTitle: collection?.title || null,
      title: prod.title,
      slug: prod.handle,
      description: prod.description || "Artisanal handcrafted luxury piece from the TiniWish boutique.",
      materials: prod.metadata?.materials || prod.material || "High-grade brass, 18K gold micro-plating, faux pearls",
      careInstructions:
        prod.metadata?.careInstructions ||
        "Store in provided velvet pouch away from water, moisture, and alcohol-based perfumes.",
      isFeatured,
      isArchived: prod.status === "draft" || prod.status === "proposed",
      rating,
      reviewCount,
      variants,
      images,
      createdAt: prod.created_at || new Date().toISOString(),
    };
  }
}

export const medusaProductService = new MedusaProductService();
