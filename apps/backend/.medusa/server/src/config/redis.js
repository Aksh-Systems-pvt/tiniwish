"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.testRedisConnection = testRedisConnection;
const redis_1 = require("redis");
/**
 * Validates connectivity to the Redis event bus & cache store.
 */
async function testRedisConnection(redisUrl) {
    const url = redisUrl || process.env.REDIS_URL || "redis://localhost:6379";
    const client = (0, redis_1.createClient)({ url });
    try {
        await client.connect();
        const pingResponse = await client.ping();
        await client.disconnect();
        return {
            connected: true,
            ping: pingResponse,
        };
    }
    catch (err) {
        try {
            await client.disconnect();
        }
        catch {
            // Ignore cleanup error
        }
        const message = err instanceof Error ? err.message : String(err);
        return { connected: false, error: message };
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicmVkaXMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvY29uZmlnL3JlZGlzLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7O0FBS0Esa0RBeUJDO0FBOUJELGlDQUFxQztBQUVyQzs7R0FFRztBQUNJLEtBQUssVUFBVSxtQkFBbUIsQ0FBQyxRQUFpQjtJQUt6RCxNQUFNLEdBQUcsR0FBRyxRQUFRLElBQUksT0FBTyxDQUFDLEdBQUcsQ0FBQyxTQUFTLElBQUksd0JBQXdCLENBQUM7SUFFMUUsTUFBTSxNQUFNLEdBQUcsSUFBQSxvQkFBWSxFQUFDLEVBQUUsR0FBRyxFQUFFLENBQUMsQ0FBQztJQUNyQyxJQUFJLENBQUM7UUFDSCxNQUFNLE1BQU0sQ0FBQyxPQUFPLEVBQUUsQ0FBQztRQUN2QixNQUFNLFlBQVksR0FBRyxNQUFNLE1BQU0sQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN6QyxNQUFNLE1BQU0sQ0FBQyxVQUFVLEVBQUUsQ0FBQztRQUMxQixPQUFPO1lBQ0wsU0FBUyxFQUFFLElBQUk7WUFDZixJQUFJLEVBQUUsWUFBWTtTQUNuQixDQUFDO0lBQ0osQ0FBQztJQUFDLE9BQU8sR0FBWSxFQUFFLENBQUM7UUFDdEIsSUFBSSxDQUFDO1lBQ0gsTUFBTSxNQUFNLENBQUMsVUFBVSxFQUFFLENBQUM7UUFDNUIsQ0FBQztRQUFDLE1BQU0sQ0FBQztZQUNQLHVCQUF1QjtRQUN6QixDQUFDO1FBQ0QsTUFBTSxPQUFPLEdBQUcsR0FBRyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ2pFLE9BQU8sRUFBRSxTQUFTLEVBQUUsS0FBSyxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsQ0FBQztJQUM5QyxDQUFDO0FBQ0gsQ0FBQyJ9