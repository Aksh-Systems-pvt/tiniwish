import { authGlobalLimit, authAccountLimit } from "@/lib/rate-limit";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { validateRequestBody } from "@/lib/validation";
import { forgotPasswordSchema } from "@/validators/auth.schema";
import { authService } from "@/services/auth.service";

export async function POST(request: Request) {
  try {
    await authGlobalLimit("forgot-password");
    const input = await validateRequestBody(request, forgotPasswordSchema);
    await authAccountLimit("forgot-password", input.email);
    const result = await authService.forgotPassword(input.email);

    return apiSuccess(result, result.message);
  } catch (error) {
    return handleApiError(error);
  }
}

