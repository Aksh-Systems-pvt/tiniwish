import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { AppError, RateLimitError } from "@/lib/errors";

export function bucketKey(secret: string, scope: string, identity: string): string {
  return createHmac("sha256", secret).update(JSON.stringify([scope, identity.trim().toLowerCase()])).digest("hex");
}

// Shared PostgreSQL budget across instances; database time avoids clock skew.
// Count is capped; expired entries have no effect even before cleanup.
export async function consumeRateLimit(scope: string, identity: string, limit: number, seconds: number): Promise<void> {
  // Only the isolated test suite bypasses the production DB.
  if (process.env.NODE_ENV === "test") return;
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError("Authentication temporarily unavailable", 503, "RATE_LIMIT_UNAVAILABLE");
  }
  try {
    const key = bucketKey(secret, scope, identity);
    const rows = await prisma.$queryRaw<Array<{ count: number }>>`
      INSERT INTO public."RateLimitBucket" AS bucket ("key", "count", "expiresAt")
      VALUES (${key}, 1, CURRENT_TIMESTAMP + ${seconds} * interval '1 second')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN bucket."expiresAt" <= CURRENT_TIMESTAMP THEN 1
                       ELSE LEAST(bucket."count" + 1, ${limit + 1}) END,
        "expiresAt" = CASE WHEN bucket."expiresAt" <= CURRENT_TIMESTAMP THEN EXCLUDED."expiresAt" ELSE bucket."expiresAt" END
      RETURNING "count"
    `;
    if (!rows[0]) throw new Error("Missing rate limit result");
    if (rows[0].count > limit) throw new RateLimitError();
    // Bounded-frequency retention cleanup, executed only when the global window opens.
    if (identity === "global" && rows[0].count === 1) {
      await prisma.$executeRaw`DELETE FROM public."RateLimitBucket" WHERE "expiresAt" < CURRENT_TIMESTAMP - interval '1 day'`;
    }
  } catch (error) {
    if (error instanceof RateLimitError) throw error;
    throw new AppError("Authentication temporarily unavailable", 503, "RATE_LIMIT_UNAVAILABLE");
  }
}

export const authGlobalLimit = (scope: string) => consumeRateLimit(scope, "global", 120, 300);
export const authAccountLimit = (scope: string, email: string) => consumeRateLimit(scope, "account:" + email, scope === "login" ? 10 : 5, 900);
