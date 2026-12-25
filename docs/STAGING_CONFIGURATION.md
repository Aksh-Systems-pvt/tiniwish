# TiniWish isolated staging acceptance (2026-12-25)

**Project:** `tiniwish-staging`, reference `cqxwhqbkohfocwsaovly`. Never target the existing production project. This reference is an identifier, not a credential.

## Live database bootstrap (completed)
- Starting state: 0 public tables, 0 Auth users. All versioned schema migrations through `20261225100100_restrict_platform_rls_helper` executed in the Supabase SQL Editor in explicit transactions, with original SHA-256 migration checksums and matching records in `public._prisma_migrations`. RLS and private grants also protect migration history. Because no privileged terminal DB connection was available, migration history was recorded only inside the successful SQL transactions; confirm with normal Prisma migrate status before the next migration, using an independent migration-owner connection.
- Security Advisor: 0 errors and 0 warnings; one intentional informational suggestion for owner-only Prisma migration history with no RLS policy. Platform event-trigger helper EXECUTE revoked for anon, authenticated and service_role; the trigger remains enabled.
- All 27 application tables plus migration history have RLS. Browser roles have no commerce or rate-limit table/column grants; service_role commerce access is also revoked (Auth administration uses its separate Auth API). Four validated integrity constraints; dedicated role policy on 27 application tables.
- `tiniwish_app` is NOLOGIN, not superuser, not BYPASSRLS. A rolled-back probe using its role verified order read and rate-limit insert/update; no fixture rows retained. The temporary postgres SET/INHERIT grant was rolled back, leaving only the creator's ADMIN option.
- `tiniwish_runtime` exists as NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS with membership in `tiniwish_app`. Do not enable login until a unique strong password is safely provisioned.

## Provision the staging runtime connection
Use a trusted local psql session with the staging **migration owner** credentials obtained from the Supabase dashboard Connect dialog. Use the session endpoint (not transaction pooling) and TLS; never paste DB passwords into SQL Editor or chat, committed files, or shell history. In psql:
```sql
\password tiniwish_runtime
ALTER ROLE tiniwish_runtime LOGIN;
```
Use a random password manager-generated value at the hidden prompts. Verify login and role membership, then check the actual connection's current_user, rolsuper, rolbypassrls, and zero-row read/write permissions. Do not place the migration-owner connection into the Vercel runtime environment.

## Deploy on dedicated staging/branch-specific Vercel Preview only
Set these variables in the staging deployment environment, **not Production**:
- `APP_ENV=staging`
- `EXPECTED_SUPABASE_PROJECT_REF=cqxwhqbkohfocwsaovly`
- `NEXT_PUBLIC_SUPABASE_URL=https://cqxwhqbkohfocwsaovly.supabase.co`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: staging publishable/anon key from dashboard
- `SUPABASE_SERVICE_ROLE_KEY`: staging secret/service-role key from dashboard, server only
- `DATABASE_URL`: stage runtime login transaction pooler (port 6543; `?pgbouncer=true&sslmode=require`), using username `tiniwish_runtime.<staging-project-reference>`, or a supported direct endpoint with TLS
- `DIRECT_URL`: same staging runtime login using session pooler (port 5432) or direct endpoint; deploy-time app must never receive migration-owner credentials
- `RATE_LIMIT_SECRET`: independent random 32+ characters, generated via password manager or `openssl rand -hex 32`, identical across staging replicas
- `PHONEPE_ENV=sandbox`, `AKSHPAY_ENV=sandbox`, `USE_MEDUSA_CATALOG=false`
- `NEXT_PUBLIC_APP_URL`: exact isolated staging origin
- Do not inherit production environment variables: leave live PSP, Shiprocket, Resend, Paytm and Google OAuth secrets absent. The guard intentionally blocks all those credentials before the sandbox provider contract is accepted. Staging uses no real payments, shipment, or email provider keys; test with synthetic data only.

Configure Supabase Authentication URL Configuration Site URL and allowed redirect URLs to the exact staging deployment URL; avoid wildcard domains or production origins. Verify email confirmation and disable anonymous auth unless explicitly needed. Use staging-specific test accounts, not copied production customers.

The guard rejects Vercel previews without explicit staging settings, foreign project URLs, DB owner runtime credentials, non-TLS and live-sandbox combinations. Legacy JWT keys are checked for project reference; opaque keys must be independently verified in the dashboard. Some network hosts/ports are project-region specific; use values shown by Supabase Connect, not guessed endpoints.

## Auth abuse and MFA acceptance
- Shared PostgreSQL atomic authentication budgets, hashed identifiers, per-route and per-account limits; failure to reach DB fails closed. Global budget is deliberately conservative and can temporarily affect legitimate users; tune only with staging traffic data. Supabase direct Auth rate limits remain necessary because users can call Auth APIs directly. The application has not bypassed Supabase's built-in limits. Set `RATE_LIMIT_SECRET` before merging/deploying; otherwise affected auth APIs fail closed.
- All staff role-based API access and admin page require AAL2. Staff MFA page only challenges pre-enrolled verified TOTP factors; enrollment is intentionally not self-serve for already privileged accounts. Provision and verify staff factors through a controlled operator-assisted enrollment ceremony before granting staff role (verify identity; never share TOTP secrets or codes; remove privileges until enrollment is verified). Unenrolled staff are denied administrative access. Live test with verified staging staff and customer accounts remains required.
- Enforced baseline CSP protects against object embedding, base URL changes, framing and external form actions. Script policy is report-only pending Next.js hydration testing and strict nonce/hash rollout; do not claim full XSS protection.

## Checkout containment
The checkout order path now persists an order and inventory reservation before claiming its UPI payment row atomically; only the claim winner can invoke the PSP. Replays must match the owner and persisted immutable order intent. Replays do not clear carts or save addresses again. Provider timeouts leave the intent INITIATED for reconciliation (no blind retry). The alternate, currently test-only payment service initiation path and recovery worker still need consolidation. These tests use mocked PSP responses and an in-memory fixture; concurrent native PostgreSQL checkout, durable webhook retry/recovery, inventory release/fulfillment, and real sandbox contract remain mandatory. Checkout stays test-only.

## Release gates
Run `npx prisma migrate status` with the separate migration-owner credentials against staging, compare history checksums, and run `tests/database/assert-security.sql`. Verify actual runtime login and PostgREST with staging test accounts and anonymous keys. Perform live staging auth flows, role MFA, checkout/stock concurrent transactions, durable PSP initiation/reconciliation and webhook retries, provider sandbox contract, test guest ownership, strict CSP, monitoring/backup restore, branch protection, and deploy smoke testing. Checkout remains disabled in all deployed environments. Never merge this PR or migrate production merely because staging SQL succeeds; first configure runtime secrets, test and schedule production rollout.
