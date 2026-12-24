import { z } from "zod";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { validateQueryParams } from "@/lib/validation";
import { searchService } from "@/services/search.service";
import { requireRole } from "@/lib/auth";

const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
});

export async function GET(request: Request) {
  try {
    await requireRole(request, ["ADMIN", "STORE_MANAGER"]);
    const params = validateQueryParams(request.url, analyticsQuerySchema);
    const summary = await searchService.getAnalyticsSummary(params.days);

    const response = apiSuccess(summary, "Search analytics reporting retrieved successfully");
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

