import Medusa from "@medusajs/js-sdk";
import { logger } from "@/lib/logger";

/**
 * Medusa v2 Storefront Client
 * Uses official @medusajs/js-sdk configured for server-side and browser Store API operations.
 * Backend secrets are strictly isolated on the server; only the publishable key and base URL
 * are used for Store APIs.
 */

const backendUrl =
  process.env.MEDUSA_BACKEND_URL ||
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL ||
  "http://localhost:9000";

const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || undefined;

export const medusaClient = new Medusa({
  baseUrl: backendUrl,
  debug: process.env.NODE_ENV === "development",
  publishableKey,
});

/**
 * Fast health probe to verify if the Medusa backend service is currently responsive.
 * Uses a 2000ms timeout to avoid hanging page requests if the backend is down.
 */
export async function isMedusaReachable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    const res = await fetch(`${backendUrl}/health`, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });

    clearTimeout(timeout);
    return res.ok;
  } catch (error) {
    logger.debug("Medusa backend health probe failed or timed out", { error });
    return false;
  }
}

export function getMedusaClient(): Medusa {
  return medusaClient;
}
