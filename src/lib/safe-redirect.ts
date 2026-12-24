/** Only allow local, root-relative navigation after authentication. */
export function safeRedirectPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") ||
      value.startsWith("//") || /[\\\x00-\x20\x7f]/.test(value)) return "/account";
  try {
    // Reject encoded slashes/backslashes and control characters before routing.
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(decoded)) return "/account";
    const base = "https://local.invalid";
    const target = new URL(value, base);
    if (target.origin !== base || target.pathname.startsWith("//")) return "/account";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/account";
  }
}
