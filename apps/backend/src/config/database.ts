import { Client } from "pg";

/**
 * Validates connectivity to the PostgreSQL commerce database.
 */
export async function testDatabaseConnection(connectionString?: string): Promise<{
  connected: boolean;
  latencyMs?: number;
  version?: string;
  database?: string;
  error?: string;
}> {
  const url = connectionString || process.env.DATABASE_URL;
  if (!url) {
    return { connected: false, error: "DATABASE_URL is not configured" };
  }

  const isRemoteDb =
    url.includes("supabase.co") || url.includes("sslmode=require");

  const client = new Client({
    connectionString: url,
    ...(isRemoteDb ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  const start = Date.now();
  try {
    await client.connect();
    const res = await client.query("SELECT version() as version, current_database() as database;");
    const latencyMs = Date.now() - start;
    await client.end();
    return {
      connected: true,
      latencyMs,
      version: res.rows[0]?.version,
      database: res.rows[0]?.database,
    };
  } catch (err: unknown) {
    try {
      await client.end();
    } catch {
      // Ignore cleanup error
    }
    const message = err instanceof Error ? err.message : String(err);
    return { connected: false, error: message };
  }
}
