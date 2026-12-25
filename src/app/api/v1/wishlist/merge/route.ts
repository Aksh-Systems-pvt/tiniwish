import { apiSuccess, handleApiError } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { BadRequestError } from "@/lib/errors";
import { wishlistService } from "@/services/wishlist.service";
import { WISHLIST_SESSION_COOKIE } from "@/lib/wishlist-session";
import { readGuestSession, writeGuestSession } from "@/lib/guest-session";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const token = readGuestSession(request, WISHLIST_SESSION_COOKIE);
    if (!token) throw new BadRequestError("Guest session cookie required");
    const result = await wishlistService.mergeGuestWishlist(user.id, token);
    const response = apiSuccess(result, "Wishlist merged successfully");
    writeGuestSession(response, WISHLIST_SESSION_COOKIE, null);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
