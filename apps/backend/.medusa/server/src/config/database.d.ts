/**
 * Validates connectivity to the PostgreSQL commerce database.
 */
export declare function testDatabaseConnection(connectionString?: string): Promise<{
    connected: boolean;
    version?: string;
    database?: string;
    error?: string;
}>;
