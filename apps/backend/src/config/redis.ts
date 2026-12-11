import { createClient } from "redis";

/**
 * Validates connectivity to the Redis event bus & cache store.
 */
export async function testRedisConnection(redisUrl?: string): Promise<{
  connected: boolean;
  ping?: string;
  error?: string;
}> {
  const url = redisUrl || process.env.REDIS_URL || "redis://localhost:6379";

  const client = createClient({ url });
  try {
    await client.connect();
    const pingResponse = await client.ping();
    await client.disconnect();
    return {
      connected: true,
      ping: pingResponse,
    };
  } catch (err: unknown) {
    try {
      await client.disconnect();
    } catch {
      // Ignore cleanup error
    }
    const message = err instanceof Error ? err.message : String(err);
    return { connected: false, error: message };
  }
}
