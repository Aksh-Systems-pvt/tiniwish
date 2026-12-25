import { z } from "zod";
import { getAuthUser } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { ForbiddenError, BadRequestError } from "@/lib/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { validateRequestBody } from "@/lib/validation";
import { isAllowedMutationOrigin } from "@/lib/request-origin";
import { consumeRateLimit } from "@/lib/rate-limit";

async function staffSession() {
  // Cookie-only session; never allow a bearer/cookie identity mismatch.
  const user = await getAuthUser();
  if (!user || user.role === "CUSTOMER") throw new ForbiddenError("Staff access required");
  return user;
}

export async function GET() {
  try {
    await staffSession();
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error || !data) throw new BadRequestError("Unable to retrieve MFA factors");
    return apiSuccess(data.totp.filter(f => f.status === "verified").map(f => ({ id: f.id, name: f.friendly_name || "Authenticator" })));
  } catch (error) { return handleApiError(error); }
}

const schema = z.object({ factorId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) });
export async function POST(request: Request) {
  try {
    if (!isAllowedMutationOrigin(request)) throw new ForbiddenError("Invalid request origin");
    await consumeRateLimit("staff-mfa", "global", 120, 300);
    const user = await staffSession();
    await consumeRateLimit("staff-mfa", user.id, 10, 300);
    const input = await validateRequestBody(request, schema);
    const supabase = await createServerSupabaseClient();
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError || !factors?.totp.some(f => f.id === input.factorId && f.status === "verified")) {
      throw new ForbiddenError("Verified authenticator required");
    }
    const { error } = await supabase.auth.mfa.challengeAndVerify(input);
    if (error) throw new ForbiddenError("Authenticator code could not be verified");
    return apiSuccess(null, "Multi-factor authentication verified");
  } catch (error) { return handleApiError(error); }
}
