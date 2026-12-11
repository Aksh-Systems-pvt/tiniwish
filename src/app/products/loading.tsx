import React from "react";
import { SkeletonProductCard } from "@/components/ui/skeleton";

export default function ProductsLoading() {
  return (
    <div className="py-10 bg-primary-bg min-h-screen">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl space-y-8 animate-pulse">
        {/* Top header skeleton */}
        <div className="h-28 rounded-3xl bg-champagne-light/60 flex flex-col justify-center px-8 space-y-3">
          <div className="h-6 w-48 bg-champagne/40 rounded-md" />
          <div className="h-4 w-96 bg-champagne/30 rounded-md" />
        </div>

        {/* Controls skeleton */}
        <div className="flex justify-between items-center pb-4 border-b border-champagne/30">
          <div className="h-4 w-32 bg-champagne/40 rounded" />
          <div className="h-9 w-40 bg-champagne/40 rounded-full" />
        </div>

        {/* Products Grid skeleton */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonProductCard key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
