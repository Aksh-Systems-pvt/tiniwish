import type { MedusaContainer } from "@medusajs/framework/types";
import { testDatabaseConnection } from "../config/database";

/**
 * Hourly PostgreSQL keep-alive & health check job.
 * Prevents managed databases (e.g. Supabase free tier) from pausing due to inactivity
 * and logs connection health + latency every hour.
 */
export default async function dbHealthKeepaliveJob(container: MedusaContainer) {
  const logger = container.resolve("logger");
  const result = await testDatabaseConnection();

  if (result.connected) {
    logger.info(
      `[DB Keep-Alive] PostgreSQL health ping OK (database=${result.database}, latency=${result.latencyMs}ms)`
    );
  } else {
    logger.error(
      `[DB Keep-Alive] PostgreSQL health ping FAILED: ${result.error ?? "Unknown error"}`
    );
  }
}

export const config = {
  name: "db-health-keepalive",
  schedule: "0 * * * *", // Every 1 hour (at minute 0)
};
