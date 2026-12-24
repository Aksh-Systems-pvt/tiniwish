import { loadEnv, defineConfig } from "@medusajs/framework/utils";

// Load environment variables based on NODE_ENV
loadEnv(process.env.NODE_ENV || "development", process.cwd());

const isProduction = process.env.NODE_ENV === "production";

if (isProduction) {
  for (const name of ["DATABASE_URL", "JWT_SECRET", "COOKIE_SECRET"]) {
    const value = process.env[name];
    if (!value || /placeholder|tiniwish_secret|dev_key/i.test(value) || (name !== "DATABASE_URL" && value.length < 32)) {
      throw new Error(`Missing or unsafe production configuration: ${name}`);
    }
  }
  if (process.env.JWT_SECRET === process.env.COOKIE_SECRET) throw new Error("Use distinct JWT and cookie secrets");
}

const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://tiniwish_admin:tiniwish_secret@localhost:5432/tiniwish_commerce";

const REDIS_URL = process.env.REDIS_URL || undefined;

const isRemoteDb =
  DATABASE_URL.includes("supabase.co") || DATABASE_URL.includes("sslmode=require");

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: DATABASE_URL,
    databaseDriverOptions: isRemoteDb
      ? { connection: { ssl: { rejectUnauthorized: true } } }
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
    vite: (config: any) => {
      const writePlugin = config.plugins?.find(
        (p: any) => p?.name === "medusa:write-static-files"
      );
      if (writePlugin && typeof writePlugin.buildStart === "function") {
        const origBuildStart = writePlugin.buildStart;
        writePlugin.buildStart = async function (...args: any[]) {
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
