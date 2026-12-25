// Never infer the target from credentials alone: validate the explicitly known project.
type Env = Record<string, string | undefined>;

export function assertStagingConfig(env: Env = process.env): void {
  if (env.APP_ENV !== "staging" && env.VERCEL_ENV !== "preview") return;
  const ref = env.EXPECTED_SUPABASE_PROJECT_REF;
  const expectedStageRef = "cqxwhqbkohfocwsaovly";
  if (env.APP_ENV !== "staging" || ref !== expectedStageRef) {
    throw new Error("Preview must explicitly target the approved TiniWish staging project");
  }
  const invalid = () => { throw new Error("Staging configuration invalid: project identity, TLS or sandbox settings"); };
  try {
    const supabase = new URL(env.NEXT_PUBLIC_SUPABASE_URL || "");
    if (supabase.origin !== `https://${ref}.supabase.co` || supabase.pathname !== "/" || supabase.username || supabase.password || supabase.search || supabase.hash) invalid();
    for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
      const url = new URL(env[key] || "");
      const direct = url.hostname === `db.${ref}.supabase.co`;
      const pooled = url.hostname.endsWith(".pooler.supabase.com") && decodeURIComponent(url.username).endsWith("." + ref);
      if (!["postgresql:", "postgres:"].includes(url.protocol) || !(direct || pooled) || !url.password ||
          url.searchParams.get("sslmode") !== "require" || url.pathname !== "/postgres") invalid();
      if (key === "DIRECT_URL" && url.port === "6543") invalid();
      if (decodeURIComponent(url.username) !== (pooled ? `tiniwish_runtime.${ref}` : "tiniwish_runtime")) invalid();
    }
    if (env.PHONEPE_ENV !== "sandbox" || env.AKSHPAY_ENV && env.AKSHPAY_ENV !== "sandbox") invalid();
    if (env.USE_MEDUSA_CATALOG !== "false") invalid();
    // Never inherit live shipping, mail or PSP credentials into a preview.
    for (const key of ["SHIPROCKET_EMAIL","SHIPROCKET_PASSWORD","SHIPROCKET_WEBHOOK_SECRET","RESEND_API_KEY","RAZORPAY_KEY_SECRET","RAZORPAY_WEBHOOK_SECRET","PAYTM_MERCHANT_KEY","PHONEPE_MERCHANT_ID","PHONEPE_SALT_KEY","PHONEPE_WEBHOOK_SECRET","GOOGLE_CLIENT_SECRET"]) {
      if (env[key]) invalid();
    }
    if (!env.RATE_LIMIT_SECRET || env.RATE_LIMIT_SECRET.length < 32) invalid();
    if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) invalid();
    // Legacy JWT API keys include the source project ref. New opaque keys cannot be decoded;
    // verify ownership through the dashboard during provisioning.
    for (const key of [env.NEXT_PUBLIC_SUPABASE_ANON_KEY, env.SUPABASE_SERVICE_ROLE_KEY]) {
      if (!key) invalid();
      const parts = key!.split(".");
      if (parts.length === 3 && JSON.parse(Buffer.from(parts[1], "base64url").toString()).ref !== ref) invalid();
    }
  } catch { invalid(); }
}
