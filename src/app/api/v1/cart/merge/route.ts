import { apiSuccess, handleApiError } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { BadRequestError } from "@/lib/errors";
import { cartService } from "@/services/cart.service";
import { CART_SESSION_COOKIE } from "@/lib/cart-session";
import { readGuestSession, writeGuestSession } from "@/lib/guest-session";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const token = readGuestSession(request, CART_SESSION_COOKIE);
    if (!token) throw new BadRequestError("Guest session cookie required");
    const result = await cartService.mergeGuestCart(user.id, token);
    const response = apiSuccess(result, "Cart merged successfully");
    writeGuestSession(response, CART_SESSION_COOKIE, null);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
