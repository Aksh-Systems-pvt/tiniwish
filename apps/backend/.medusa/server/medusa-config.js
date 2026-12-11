"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const utils_1 = require("@medusajs/framework/utils");
// Load environment variables based on NODE_ENV
(0, utils_1.loadEnv)(process.env.NODE_ENV || "development", process.cwd());
const DATABASE_URL = process.env.DATABASE_URL ||
    "postgresql://tiniwish_admin:tiniwish_secret@localhost:5432/tiniwish_commerce";
const REDIS_URL = process.env.REDIS_URL || undefined;
const isRemoteDb = DATABASE_URL.includes("supabase.co") || DATABASE_URL.includes("sslmode=require");
module.exports = (0, utils_1.defineConfig)({
    projectConfig: {
        databaseUrl: DATABASE_URL,
        databaseDriverOptions: isRemoteDb
            ? { connection: { ssl: { rejectUnauthorized: false } } }
            : {},
        ...(REDIS_URL ? { redisUrl: REDIS_URL } : {}),
        http: {
            storeCors: process.env.STORE_CORS || "http://localhost:3000,https://tiniwish.com",
            adminCors: process.env.ADMIN_CORS || "http://localhost:9000,http://localhost:5173,https://admin.tiniwish.com",
            authCors: process.env.AUTH_CORS || "http://localhost:3000,http://localhost:9000,https://tiniwish.com,https://admin.tiniwish.com",
            jwtSecret: process.env.JWT_SECRET || "tiniwish_luxury_medusa_jwt_secret_dev_key_2026",
            cookieSecret: process.env.COOKIE_SECRET || "tiniwish_luxury_medusa_cookie_secret_dev_key_2026",
        },
    },
    admin: {
        disable: process.env.MEDUSA_ADMIN_DISABLED === "true",
        vite: (config) => {
            const writePlugin = config.plugins?.find((p) => p?.name === "medusa:write-static-files");
            if (writePlugin && typeof writePlugin.buildStart === "function") {
                const origBuildStart = writePlugin.buildStart;
                writePlugin.buildStart = async function (...args) {
                    await origBuildStart.apply(this, args);
                    const fs = require("fs/promises");
                    const path = require("path");
                    const cssPath = path.join(process.cwd(), ".medusa/client/index.css");
                    const code = await fs.readFile(cssPath, "utf8");
                    if (!code.includes("@medusajs/ui/")) {
                        const uiEntry = require.resolve("@medusajs/ui", {
                            paths: [process.cwd()],
                        });
                        // uiEntry is .../dist/cjs/index.js -> go up two levels to .../dist
                        const uiDist = path.dirname(path.dirname(uiEntry));
                        const relPath = path
                            .relative(path.dirname(cssPath), uiDist)
                            .split(path.sep)
                            .join("/");
                        await fs.writeFile(cssPath, `${code}\n@source "${relPath}";\n`);
                    }
                };
            }
            return {};
        },
    },
    modules: [],
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWVkdXNhLWNvbmZpZy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL21lZHVzYS1jb25maWcudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFBQSxxREFBa0U7QUFFbEUsK0NBQStDO0FBQy9DLElBQUEsZUFBTyxFQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsUUFBUSxJQUFJLGFBQWEsRUFBRSxPQUFPLENBQUMsR0FBRyxFQUFFLENBQUMsQ0FBQztBQUU5RCxNQUFNLFlBQVksR0FDaEIsT0FBTyxDQUFDLEdBQUcsQ0FBQyxZQUFZO0lBQ3hCLDhFQUE4RSxDQUFDO0FBRWpGLE1BQU0sU0FBUyxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsU0FBUyxJQUFJLFNBQVMsQ0FBQztBQUVyRCxNQUFNLFVBQVUsR0FDZCxZQUFZLENBQUMsUUFBUSxDQUFDLGFBQWEsQ0FBQyxJQUFJLFlBQVksQ0FBQyxRQUFRLENBQUMsaUJBQWlCLENBQUMsQ0FBQztBQUVuRixNQUFNLENBQUMsT0FBTyxHQUFHLElBQUEsb0JBQVksRUFBQztJQUM1QixhQUFhLEVBQUU7UUFDYixXQUFXLEVBQUUsWUFBWTtRQUN6QixxQkFBcUIsRUFBRSxVQUFVO1lBQy9CLENBQUMsQ0FBQyxFQUFFLFVBQVUsRUFBRSxFQUFFLEdBQUcsRUFBRSxFQUFFLGtCQUFrQixFQUFFLEtBQUssRUFBRSxFQUFFLEVBQUU7WUFDeEQsQ0FBQyxDQUFDLEVBQUU7UUFDTixHQUFHLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQyxFQUFFLFFBQVEsRUFBRSxTQUFTLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBQzdDLElBQUksRUFBRTtZQUNKLFNBQVMsRUFBRSxPQUFPLENBQUMsR0FBRyxDQUFDLFVBQVUsSUFBSSw0Q0FBNEM7WUFDakYsU0FBUyxFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMsVUFBVSxJQUFJLHdFQUF3RTtZQUM3RyxRQUFRLEVBQUUsT0FBTyxDQUFDLEdBQUcsQ0FBQyxTQUFTLElBQUksNkZBQTZGO1lBQ2hJLFNBQVMsRUFBRSxPQUFPLENBQUMsR0FBRyxDQUFDLFVBQVUsSUFBSSxnREFBZ0Q7WUFDckYsWUFBWSxFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMsYUFBYSxJQUFJLG1EQUFtRDtTQUMvRjtLQUNGO0lBQ0QsS0FBSyxFQUFFO1FBQ0wsT0FBTyxFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMscUJBQXFCLEtBQUssTUFBTTtRQUNyRCxJQUFJLEVBQUUsQ0FBQyxNQUFXLEVBQUUsRUFBRTtZQUNwQixNQUFNLFdBQVcsR0FBRyxNQUFNLENBQUMsT0FBTyxFQUFFLElBQUksQ0FDdEMsQ0FBQyxDQUFNLEVBQUUsRUFBRSxDQUFDLENBQUMsRUFBRSxJQUFJLEtBQUssMkJBQTJCLENBQ3BELENBQUM7WUFDRixJQUFJLFdBQVcsSUFBSSxPQUFPLFdBQVcsQ0FBQyxVQUFVLEtBQUssVUFBVSxFQUFFLENBQUM7Z0JBQ2hFLE1BQU0sY0FBYyxHQUFHLFdBQVcsQ0FBQyxVQUFVLENBQUM7Z0JBQzlDLFdBQVcsQ0FBQyxVQUFVLEdBQUcsS0FBSyxXQUFXLEdBQUcsSUFBVztvQkFDckQsTUFBTSxjQUFjLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSxJQUFJLENBQUMsQ0FBQztvQkFDdkMsTUFBTSxFQUFFLEdBQUcsT0FBTyxDQUFDLGFBQWEsQ0FBQyxDQUFDO29CQUNsQyxNQUFNLElBQUksR0FBRyxPQUFPLENBQUMsTUFBTSxDQUFDLENBQUM7b0JBQzdCLE1BQU0sT0FBTyxHQUFHLElBQUksQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFDLEdBQUcsRUFBRSxFQUFFLDBCQUEwQixDQUFDLENBQUM7b0JBQ3JFLE1BQU0sSUFBSSxHQUFHLE1BQU0sRUFBRSxDQUFDLFFBQVEsQ0FBQyxPQUFPLEVBQUUsTUFBTSxDQUFDLENBQUM7b0JBQ2hELElBQUksQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLGVBQWUsQ0FBQyxFQUFFLENBQUM7d0JBQ3BDLE1BQU0sT0FBTyxHQUFHLE9BQU8sQ0FBQyxPQUFPLENBQUMsY0FBYyxFQUFFOzRCQUM5QyxLQUFLLEVBQUUsQ0FBQyxPQUFPLENBQUMsR0FBRyxFQUFFLENBQUM7eUJBQ3ZCLENBQUMsQ0FBQzt3QkFDSCxtRUFBbUU7d0JBQ25FLE1BQU0sTUFBTSxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDO3dCQUNuRCxNQUFNLE9BQU8sR0FBRyxJQUFJOzZCQUNqQixRQUFRLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsRUFBRSxNQUFNLENBQUM7NkJBQ3ZDLEtBQUssQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDOzZCQUNmLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQzt3QkFDYixNQUFNLEVBQUUsQ0FBQyxTQUFTLENBQUMsT0FBTyxFQUFFLEdBQUcsSUFBSSxjQUFjLE9BQU8sTUFBTSxDQUFDLENBQUM7b0JBQ2xFLENBQUM7Z0JBQ0gsQ0FBQyxDQUFDO1lBQ0osQ0FBQztZQUNELE9BQU8sRUFBRSxDQUFDO1FBQ1osQ0FBQztLQUNGO0lBQ0QsT0FBTyxFQUFFLEVBQUU7Q0FDWixDQUFDLENBQUMifQ==