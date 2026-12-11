import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { connection } from "next/server";
import { productService } from "@/services/product.service";
import { Sparkles, ArrowRight } from "lucide-react";
import { CollectionDTO } from "@/types/product";

export const metadata: Metadata = {
  title: "Curated Collections | TiniWish Luxury Edits",
  description:
    "Explore bespoke curated collections of handcrafted artificial jewellery, festive hampers, and artisanal brass home décor at TiniWish.",
  openGraph: {
    title: "Curated Collections | TiniWish Luxury Edits",
    description: "Thematic collections designed for weddings, sacred living, and heartfelt celebrations.",
    url: "https://tiniwish.com/collections",
  },
};

async function CollectionsContent() {
  await connection();
  const collections: CollectionDTO[] = await productService.getCollections().catch(() => []);

  if (collections.length === 0) {
    return (
      <div className="py-20 text-center bg-white rounded-3xl border border-champagne/40 p-8 max-w-lg mx-auto shadow-xs space-y-4">
        <div className="h-12 w-12 rounded-full bg-secondary-bg flex items-center justify-center mx-auto text-muted-gold border border-champagne">
          <Sparkles className="w-6 h-6" />
        </div>
        <h3 className="font-serif text-xl text-charcoal">No Collections Currently Active</h3>
        <p className="text-xs text-dark-brown/70 max-w-sm mx-auto font-light">
          Our artisans are currently curating new seasonal collections. Please explore our full catalogue below.
        </p>
        <Link
          href="/products"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-charcoal text-white text-xs uppercase tracking-wider font-medium hover:bg-muted-gold transition-colors"
        >
          <span>Explore All Products</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-8">
      {collections.map((col) => {
        const imageUrl =
          col.imageUrl ||
          "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=800&auto=format&fit=crop";

        return (
          <Link
            key={col.id}
            href={`/collections/${col.handle}`}
            className="group relative rounded-3xl overflow-hidden bg-white border border-champagne/50 shadow-xs hover:shadow-md transition-all duration-300 flex flex-col"
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-secondary-bg">
              <Image
                src={imageUrl}
                alt={col.title}
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal/80 via-charcoal/20 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6 text-white space-y-1.5">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-muted-gold/90 text-white text-[10px] uppercase tracking-widest font-sans font-medium backdrop-blur-xs">
                  Curated Edit
                </span>
                <h3 className="font-serif text-2xl sm:text-3xl text-white font-normal drop-shadow-xs">
                  {col.title}
                </h3>
              </div>
            </div>

            <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-4">
              <p className="text-xs sm:text-sm text-dark-brown/80 font-light leading-relaxed line-clamp-2">
                {col.description || "Bespoke selection of handcrafted treasures tailored for your finest moments."}
              </p>
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-widest font-medium text-muted-gold group-hover:text-charcoal transition-colors">
                <span>Discover Collection</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default function CollectionsPage() {
  return (
    <div className="min-h-screen bg-primary-bg py-12 sm:py-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl space-y-12">
        {/* Hero Header */}
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-champagne-light/70 text-muted-gold text-xs uppercase tracking-widest font-sans font-medium border border-champagne">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Medusa v2 Commerce Catalog</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-charcoal font-normal tracking-tight">
            Curated Collections
          </h1>
          <p className="text-sm sm:text-base text-dark-brown/70 font-light leading-relaxed">
            Thoughtfully grouped by sentiment, royal heritage, and auspicious festivities to accompany your cherished memories.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-80 rounded-3xl bg-champagne-light/60" />
              ))}
            </div>
          }
        >
          <CollectionsContent />
        </Suspense>
      </div>
    </div>
  );
}
