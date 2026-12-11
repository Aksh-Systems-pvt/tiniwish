import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { testDatabaseConnection } from "../../config/database";

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const db = await testDatabaseConnection();

  res.status(db.connected ? 200 : 503).json({
    status: db.connected ? "ok" : "degraded",
    service: "tiniwish-commerce-backend",
    version: "2.23.0",
    engine: "Medusa v2",
    database: {
      connected: db.connected,
      latencyMs: db.latencyMs ?? null,
      ...(db.error ? { error: db.error } : {}),
    },
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || "development",
  });
};
