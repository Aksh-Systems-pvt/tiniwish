import { apiSuccess, handleApiError } from "@/lib/api-response";
import { productService } from "@/services/product.service";

export async function GET() {
  try {
    const collections = await productService.getCollections();
    return apiSuccess(collections, "Collections retrieved successfully");
  } catch (error) {
    return handleApiError(error);
  }
}
