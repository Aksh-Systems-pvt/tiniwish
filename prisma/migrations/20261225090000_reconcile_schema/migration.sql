-- Additive reconciliation for schema.prisma changes not included in the prior migrations.
-- IF NOT EXISTS allows installations that previously used prisma db push to converge.
BEGIN;
ALTER TABLE public."Cart" ADD COLUMN IF NOT EXISTS "couponCode" TEXT;
ALTER TABLE public."Order" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_idempotencyKey_key" ON public."Order" ("idempotencyKey");
CREATE INDEX IF NOT EXISTS "Order_idempotencyKey_idx" ON public."Order" ("idempotencyKey");
ALTER TABLE public."Wishlist" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE public."Wishlist" ADD COLUMN IF NOT EXISTS "sessionToken" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Wishlist_sessionToken_key" ON public."Wishlist" ("sessionToken");
CREATE INDEX IF NOT EXISTS "Wishlist_sessionToken_idx" ON public."Wishlist" ("sessionToken");
CREATE TABLE IF NOT EXISTS public."SearchLog" (
  "id" TEXT PRIMARY KEY,
  "query" TEXT NOT NULL,
  "normalizedQuery" TEXT NOT NULL,
  "resultsCount" INTEGER NOT NULL DEFAULT 0,
  "hasResults" BOOLEAN NOT NULL DEFAULT false,
  "filters" JSONB,
  "userId" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public."SearchLog"'::regclass AND conname = 'SearchLog_userId_fkey') THEN
    ALTER TABLE public."SearchLog" ADD CONSTRAINT "SearchLog_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES public."User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "SearchLog_normalizedQuery_idx" ON public."SearchLog" ("normalizedQuery");
CREATE INDEX IF NOT EXISTS "SearchLog_hasResults_idx" ON public."SearchLog" ("hasResults");
CREATE INDEX IF NOT EXISTS "SearchLog_createdAt_idx" ON public."SearchLog" ("createdAt");
CREATE INDEX IF NOT EXISTS "SearchLog_userId_idx" ON public."SearchLog" ("userId");
COMMIT;
