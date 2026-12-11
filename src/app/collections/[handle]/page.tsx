import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { productService } from "@/services/product.service";
import { ProductGridItem } from "@/components/products/product-grid-item";
import { ProductSortSelect } from "@/components/products/product-sort-select";
import { ActiveFilterChips } from "@/components/products/active-filter-chips";
import { PaginationControl } from "@/components/products/pagination-control";
import { SkeletonProductCard } from "@/components/ui/skeleton";
import { Sparkles, ArrowRight, ChevronRight, RotateCcw } from "lucide-react";
import { ProductDTO, CollectionDTO } from "@/types/product";

interface CollectionPageProps {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{
    sort?: string;
    page?: string;
    price?: string;
    minPrice?: string;
    maxPrice?: string;
    inStock?: string;
  }>;
}

export async function generateMetadata({ params }: CollectionPageProps): Promise<Metadata> {
  const { handle } = await params;
  try {
    const collection = await productService.getCollectionBySlug(handle);
    const title = `${collection.title} | TiniWish Luxury Collections`;
    const description =
      collection.description ||
      `Explore our curated ${collection.title} collection at TiniWish. Handcrafted jewellery, gifts, and home décor.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        url: `https://tiniwish.com/collections/${handle}`,
        images: collection.imageUrl ? [{ url: collection.imageUrl }] : undefined,
      },
    };
  } catch {
    return {
      title: "Curated Collection | TiniWish",
      description: "Discover curated handcrafted jewellery, gifts, and home décor at TiniWish.",
    };
  }
}

async function CollectionDetailContent({ params, searchParams }: CollectionPageProps) {
  await connection();
  const { handle } = await params;
  const resolvedParams = await searchParams;

  let collection: CollectionDTO | null = null;
  try {
    collection = await productService.getCollectionBySlug(handle);
  } catch {
    notFound();
  }

  if (!collection) {
    notFound();
  }

  const currentSort = resolvedParams.sort;
  const currentPage = resolvedParams.page ? parseInt(resolvedParams.page, 10) : 1;
  const minPrice = resolvedParams.minPrice ? parseFloat(resolvedParams.minPrice) : undefined;
  const maxPrice = resolvedParams.maxPrice ? parseFloat(resolvedParams.maxPrice) : undefined;
  const inStockOnly = resolvedParams.inStock === "true";
  const limit = 12;

  let products: ProductDTO[] = [];
  let totalCount = 0;
  let totalPages = 1;

  try {
    const data = await productService.getProductsByCollection(handle, {
      minPrice,
      maxPrice,
      inStockOnly,
      sortBy: (currentSort as any) || "featured",
      page: currentPage,
      limit,
    });
    products = data.items;
    totalCount = data.pagination.totalCount;
    totalPages = data.pagination.totalPages;
  } catch {
    products = [];
    totalCount = 0;
    totalPages = 1;
  }

  const heroImage =
    collection.imageUrl ||
    "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=85&w=1920&auto=format&fit=crop";

  return (
    <div className="min-h-screen bg-primary-bg pb-20">
      {/* Hero Banner */}
      <div className="relative h-64 sm:h-80 lg:h-96 w-full overflow-hidden bg-charcoal">
        <Image
          src={heroImage}
          alt={collection.title}
          fill
          priority
          sizes="100vw"
          className="object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-charcoal via-charcoal/40 to-transparent" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl text-center space-y-4">
            <nav className="inline-flex items-center gap-1.5 text-xs text-white/70 font-light pb-2">
              <Link href="/" className="hover:text-white transition-colors">Home</Link>
              <ChevronRight className="w-3.5 h-3.5 text-champagne/60" />
              <Link href="/collections" className="hover:text-white transition-colors">Collections</Link>
              <ChevronRight className="w-3.5 h-3.5 text-champagne/60" />
              <span className="text-white font-medium">{collection.title}</span>
            </nav>
            <h1 className="font-serif text-3xl sm:text-5xl lg:text-6xl text-white font-normal tracking-tight drop-shadow-sm">
              {collection.title}
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl mx-auto font-light leading-relaxed">
              {collection.description || "Handcrafted with artisanal perfection for life's treasured celebrations."}
            </p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl pt-10 space-y-8">
        {/* Top Controls Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-champagne/40">
          <span className="text-xs text-dark-brown/70 font-light">
            Showing <span className="font-medium text-charcoal">{products.length}</span> of{" "}
            <span className="font-medium text-charcoal">{totalCount}</span>{" "}
            {totalCount === 1 ? "treasure" : "treasures"}
          </span>
          <ProductSortSelect currentSort={currentSort} />
        </div>

        {/* Active Filter Chips */}
        <ActiveFilterChips />

        {/* Product Grid or Empty State */}
        {products.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {products.map((product) => (
              <ProductGridItem key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="py-20 text-center bg-white rounded-3xl border border-champagne/40 p-8 max-w-lg mx-auto shadow-xs space-y-4">
            <div className="h-12 w-12 rounded-full bg-secondary-bg flex items-center justify-center mx-auto text-muted-gold border border-champagne">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-serif text-xl text-charcoal">No Treasures in This Edit</h3>
              <p className="text-xs text-dark-brown/70 max-w-sm mx-auto font-light">
                All pieces from this curated collection have currently been reserved. Please check our all products catalogue.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <Link
                href="/products"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-charcoal text-white text-xs uppercase tracking-wider font-medium hover:bg-muted-gold transition-colors"
              >
                <span>Browse All Products</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}

        {/* Pagination */}
        <PaginationControl currentPage={currentPage} totalPages={totalPages} totalCount={totalCount} />
      </div>
    </div>
  );
}

export default function CollectionDetailPage(props: CollectionPageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-primary-bg py-12">
          <div className="container mx-auto px-4 max-w-7xl space-y-8 animate-pulse">
            <div className="h-72 rounded-3xl bg-champagne-light/70" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <SkeletonProductCard key={i} />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <CollectionDetailContent {...props} />
    </Suspense>
  );
}
