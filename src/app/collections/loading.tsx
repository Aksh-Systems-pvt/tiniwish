import React from "react";

export default function CollectionsLoading() {
  return (
    <div className="min-h-screen bg-primary-bg py-12 sm:py-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl space-y-12 animate-pulse">
        <div className="text-center max-w-md mx-auto space-y-3">
          <div className="h-6 w-36 bg-champagne/40 rounded-full mx-auto" />
          <div className="h-10 w-64 bg-champagne/40 rounded-md mx-auto" />
          <div className="h-4 w-80 bg-champagne/30 rounded-md mx-auto" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 rounded-3xl bg-champagne-light/60" />
          ))}
        </div>
      </div>
    </div>
  );
}
