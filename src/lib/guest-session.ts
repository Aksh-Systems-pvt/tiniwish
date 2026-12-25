import { randomBytes } from "node:crypto";

const TOKEN = /^guest_[a-f0-9]{64}$/;
export function newGuestSession(): string {
  return "guest_" + randomBytes(32).toString("hex");
}
export function readGuestSession(request: Request, cookieName: string): string | null {
  const values = (request.headers.get("cookie") || "").split(";")
    .map(pair => pair.trim()).filter(pair => pair.startsWith(cookieName + "="));
  if (values.length !== 1) return null;
  try {
    const value = decodeURIComponent(values[0].slice(cookieName.length + 1));
    return TOKEN.test(value) ? value : null;
  } catch {
    return null;
  }
}
export function writeGuestSession(response: Response, cookieName: string, value: string | null): void {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.headers.append("Set-Cookie",
    `${cookieName}=${value || ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? 2592000 : 0}${secure}`);
}
