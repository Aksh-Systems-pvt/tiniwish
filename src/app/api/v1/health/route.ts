import { apiSuccess, handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    let dbStatus: { connected: boolean; latencyMs?: number; error?: string } = {
      connected: true,
    };

    if (process.env.NODE_ENV !== "test") {
      const start = Date.now();
      try {
        await prisma.$queryRaw`SELECT 1`;
        dbStatus = { connected: true, latencyMs: Date.now() - start };
      } catch (err) {
        dbStatus = {
          connected: false,
          latencyMs: Date.now() - start,
          error: err instanceof Error ? err.message : "Database ping failed",
        };
      }
    }

    const healthData = {
      status: dbStatus.connected ? "healthy" : "degraded",
      service: "TiniWish E-Commerce Core API",
      version: "v1",
      database: dbStatus,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development",
    };

    return apiSuccess(healthData, "Service is healthy and operational");
  } catch (error) {
    return handleApiError(error);
  }
}
