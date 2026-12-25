import { apiError, apiSuccess } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    if (process.env.NODE_ENV !== "test") await prisma.$queryRaw`SELECT 1`;
    return apiSuccess({ status: "healthy", version: "v1" }, "Service is healthy and operational");
  } catch {
    return apiError("Service temporarily unavailable", "DATABASE_UNAVAILABLE", 503);
  }
}
