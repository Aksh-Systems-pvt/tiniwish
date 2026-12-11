/**
 * Validates connectivity to the Redis event bus & cache store.
 */
export declare function testRedisConnection(redisUrl?: string): Promise<{
    connected: boolean;
    ping?: string;
    error?: string;
}>;
