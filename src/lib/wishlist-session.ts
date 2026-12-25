import { getAuthUser } from "@/lib/auth";
import { newGuestSession, readGuestSession, writeGuestSession } from "@/lib/guest-session";

export const WISHLIST_SESSION_COOKIE = "tiniwish_wishlist_session";

export interface ResolvedWishlistContext {
  userId: string | null;
  sessionToken: string;
  isNewSession: boolean;
}

export async function resolveWishlistContext(request: Request): Promise<ResolvedWishlistContext> {
  const user = await getAuthUser(request);
  if (user) return { userId: user.id, sessionToken: `user_${user.id}`, isNewSession: false };
  const token = readGuestSession(request, WISHLIST_SESSION_COOKIE);
  return { userId: null, sessionToken: token || newGuestSession(), isNewSession: !token };
}

export function attachWishlistSessionCookie(response: Response, sessionToken: string): void {
  writeGuestSession(response, WISHLIST_SESSION_COOKIE, sessionToken);
}
