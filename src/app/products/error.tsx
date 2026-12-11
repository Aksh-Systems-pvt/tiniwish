"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, Home, Sparkles } from "lucide-react";

export default function ProductsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Products catalogue error caught:", error);
  }, [error]);

  return (
    <div className="py-24 bg-primary-bg min-h-[70vh] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center bg-white rounded-3xl border border-champagne/60 p-8 sm:p-10 shadow-sm space-y-6">
        <div className="h-14 w-14 rounded-full bg-secondary-bg flex items-center justify-center mx-auto text-muted-gold border border-champagne">
          <Sparkles className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h2 className="font-serif text-2xl sm:text-3xl text-charcoal font-normal">
            Boutique Catalogue Unavailable
          </h2>
          <p className="text-xs sm:text-sm text-dark-brown/70 font-light leading-relaxed">
            We are momentarily unable to load our handcrafted collections. Please refresh or return shortly.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-charcoal text-white text-xs uppercase tracking-widest font-medium hover:bg-muted-gold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-champagne text-xs uppercase tracking-widest font-medium text-charcoal hover:border-muted-gold transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Return Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
