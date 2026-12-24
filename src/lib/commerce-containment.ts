import { AppError } from "@/lib/errors";

/**
 * Temporary release gate. The commerce mutations have not completed
 * provider, database, and concurrency acceptance testing. Only isolated automated tests may use
 * them. Remove this gate in a reviewed change after durable verified payment,
 * inventory, idempotency, and guest authorization are proven.
 */
export function assertCommerceTestOnly(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new AppError(
      "Ordering is temporarily unavailable. Please check back soon.",
      503,
      "COMMERCE_UNAVAILABLE"
    );
  }
}
