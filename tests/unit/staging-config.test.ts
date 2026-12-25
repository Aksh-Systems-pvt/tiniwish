import { describe, expect, it } from "vitest";
import { assertStagingConfig } from "@/lib/staging-config";

const ref = "cqxwhqbkohfocwsaovly";
const valid = {
  APP_ENV: "staging", VERCEL_ENV: "preview", EXPECTED_SUPABASE_PROJECT_REF: ref,
  NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
  DATABASE_URL: `postgresql://tiniwish_runtime.${ref}:synthetic@aws-0-eu-central-2.pooler.supabase.com:6543/postgres?sslmode=require`,
  DIRECT_URL: `postgresql://tiniwish_runtime.${ref}:synthetic@aws-0-eu-central-2.pooler.supabase.com:5432/postgres?sslmode=require`,
  PHONEPE_ENV: "sandbox", USE_MEDUSA_CATALOG: "false",
  RATE_LIMIT_SECRET: "synthetic-fixture-not-a-real-secret",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-publishable",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-secret",
};
describe("staging isolation", () => {
  it("accepts approved project only", () => expect(() => assertStagingConfig(valid)).not.toThrow());
  it.each([
    {APP_ENV: undefined}, {EXPECTED_SUPABASE_PROJECT_REF:"production"},
    {NEXT_PUBLIC_SUPABASE_URL:"https://production.supabase.co"},
    {DATABASE_URL:valid.DATABASE_URL.replace(ref,"production")},
    {DATABASE_URL:valid.DATABASE_URL.replace("tiniwish_runtime","postgres")},
    {DIRECT_URL:valid.DIRECT_URL.replace("5432","6543")},
    {DIRECT_URL:valid.DIRECT_URL.replace("sslmode=require","sslmode=disable")},
    {PHONEPE_ENV:"production"}, {SHIPROCKET_PASSWORD:"synthetic"}, {USE_MEDUSA_CATALOG:"true"},
    {RATE_LIMIT_SECRET:"short"},
  ])("rejects unsafe preview settings %j", override =>
    expect(() => assertStagingConfig({...valid,...override})).toThrow());
  it("does not alter existing non-preview deployments", () => expect(() => assertStagingConfig({VERCEL_ENV:"production"})).not.toThrow());
});
