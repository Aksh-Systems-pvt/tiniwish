import { afterEach, describe, expect, it, vi } from "vitest";
import { newGuestSession, readGuestSession, writeGuestSession } from "@/lib/guest-session";
import { readBoundedBody } from "@/lib/request-body";
import { isAllowedMutationOrigin } from "@/lib/request-origin";
import { checkoutCalculationSchema } from "@/lib/checkout-schemas";
import { prisma } from "@/lib/prisma";
import { cartRepository } from "@/repositories/cart.repository";
import { wishlistRepository } from "@/repositories/wishlist.repository";
import { addressRepository } from "@/repositories/address.repository";
import { userRepository } from "@/repositories/user.repository";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
describe("Mandatory security regressions", () => {
  it("uses high-entropy guest cookies only and rejects malformed or duplicate credentials", () => {
    const a = newGuestSession(), b = newGuestSession();
    expect(a).toMatch(/^guest_[0-9a-f]{64}$/); expect(a).not.toBe(b);
    const request = (cookie: string) => new Request("https://store.example.invalid", { headers: { cookie, "x-cart-session": a } });
    expect(readGuestSession(request(""), "cart")).toBeNull();
    expect(readGuestSession(request("cart=%zz"), "cart")).toBeNull();
    expect(readGuestSession(request("cart=" + a + "; cart=" + b), "cart")).toBeNull();
    expect(readGuestSession(request("cart=" + a), "cart")).toBe(a);
    vi.stubEnv("NODE_ENV", "production");
    const response = new Response();
    writeGuestSession(response, "cart", a);
    expect(response.headers.get("set-cookie")).toContain("Secure");
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  });
  it("rejects cross-origin browser writes but allows same-origin and non-browser clients", () => {
    const req = (headers: Record<string,string>) => new Request("https://store.example.invalid/api/cart", { method: "POST", headers });
    expect(isAllowedMutationOrigin(req({ origin: "https://other.example.invalid" }))).toBe(false);
    expect(isAllowedMutationOrigin(req({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isAllowedMutationOrigin(req({ origin: "https://store.example.invalid" }))).toBe(true);
    expect(isAllowedMutationOrigin(req({}))).toBe(true);
  });
  it("rejects oversized streamed body and declared content length", async () => {
    await expect(readBoundedBody(new Request("https://store.example.invalid", { method: "POST", body: "123456" }), 5)).rejects.toMatchObject({ statusCode: 413 });
    await expect(readBoundedBody(new Request("https://store.example.invalid", { method: "POST", headers: { "content-length": "99999" }, body: "a" }), 5)).rejects.toMatchObject({ statusCode: 413 });
  });
  it("bounds checkout quantities and item count", () => {
    expect(checkoutCalculationSchema.safeParse({ pincode: "110001", items: [{ productId: "x", quantity: 100 }] }).success).toBe(false);
    expect(checkoutCalculationSchema.safeParse({ pincode: "110001", items: Array(51).fill({ productId: "x", quantity: 1 }) }).success).toBe(false);
  });
  it("does not fall back to in-memory carts, wishlists or addresses during database outages", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const outage = new Error("fixture outage");
    vi.spyOn(prisma.cart, "findUnique").mockRejectedValue(outage);
    vi.spyOn(prisma.wishlist, "findUnique").mockRejectedValue(outage);
    vi.spyOn(prisma.address, "findMany").mockRejectedValue(outage);
    await expect(cartRepository.getOrCreateCart({ userId: "fixture" })).rejects.toThrow("fixture outage");
    await expect(wishlistRepository.getOrCreateWishlist({ userId: "fixture" })).rejects.toThrow("fixture outage");
    await expect(addressRepository.findByUserId("fixture")).rejects.toThrow("fixture outage");
  });
  it("loads orders only by verified owner ID and selects only public order fields", async () => {
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({ id: "owner", email: "same@example.invalid", _count: { orders: 0, reviews: 0 } } as never);
    const orders = vi.spyOn(prisma.order, "findMany").mockResolvedValue([]);
    const update = vi.spyOn(prisma.order, "updateMany").mockResolvedValue({ count: 0 });
    await userRepository.findByIdWithDetails("owner");
    expect(orders.mock.calls[0][0]?.where).toEqual({ userId: "owner" });
    expect(orders.mock.calls[0][0]?.select).not.toHaveProperty("payments");
    expect(update).not.toHaveBeenCalled();
  });
});
