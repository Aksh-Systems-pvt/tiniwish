import { connection } from "next/server";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { productService } from "@/services/product.service";

export async function GET() {
  if (process.env.NODE_ENV !== "test") {
    await connection();
  }
  try {
    const collections = await productService.getCollections();
    return apiSuccess(collections, "Collections retrieved successfully");
  } catch (error) {
    return handleApiError(error);
  }
}
