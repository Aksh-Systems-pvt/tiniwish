import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: vi.fn(), $executeRaw: vi.fn() } }));
import { prisma } from "@/lib/prisma";
import { bucketKey, consumeRateLimit } from "@/lib/rate-limit";
describe("shared auth budget", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
  it("normalizes account keys and separates scopes without storing addresses", () => {
    const s = "synthetic-fixture-not-a-real-secret";
    expect(bucketKey(s,"login","A@EXAMPLE.TEST")).toBe(bucketKey(s,"login","a@example.test"));
    expect(bucketKey(s,"login","a@example.test")).not.toBe(bucketKey(s,"register","a@example.test"));
    expect(bucketKey(s,"login","a@example.test")).toMatch(/^[a-f0-9]{64}$/);
  });
  it("returns 429 on exhausted budget and fails closed when DB unavailable", async () => {
    vi.stubEnv("NODE_ENV","production");
    vi.stubEnv("RATE_LIMIT_SECRET","synthetic-fixture-not-a-real-secret");
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 1 }]).mockResolvedValueOnce([{ count: 11 }]).mockRejectedValueOnce(new Error("offline"));
    await expect(consumeRateLimit("login","account:fixture",10,900)).resolves.toBeUndefined();
    await expect(consumeRateLimit("login","account:fixture",10,900)).rejects.toMatchObject({statusCode:429});
    await expect(consumeRateLimit("login","account:fixture",10,900)).rejects.toMatchObject({statusCode:503});
  });
});
