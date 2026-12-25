import { getAuthUser } from "@/lib/auth";
import { newGuestSession, readGuestSession, writeGuestSession } from "@/lib/guest-session";

export const CART_SESSION_COOKIE = "tiniwish_cart_session";

export interface ResolvedCartContext {
  userId: string | null;
  sessionToken: string;
  isNewSession: boolean;
}

export async function resolveCartContext(request: Request): Promise<ResolvedCartContext> {
  const user = await getAuthUser(request);
  if (user) return { userId: user.id, sessionToken: `user_${user.id}`, isNewSession: false };
  const token = readGuestSession(request, CART_SESSION_COOKIE);
  return { userId: null, sessionToken: token || newGuestSession(), isNewSession: !token };
}

export function attachCartSessionCookie(response: Response, sessionToken: string): void {
  writeGuestSession(response, CART_SESSION_COOKIE, sessionToken);
}
