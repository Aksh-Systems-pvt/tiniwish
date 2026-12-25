# Database security and staging acceptance
The application uses Supabase Auth for login and server-side Prisma for commerce
data. There is no browser-facing Supabase PostgREST commerce dependency in the
reviewed source. The security migration enables RLS on all 26 commerce models,
removes old policies, revokes public/browser table AND column grants, and
revokes browser execution of legacy privileged helpers. Do not let anonymous
or authenticated roles inherit the backend role. Supabase Auth schemas are not modified.

## Safe staging procedure
1. In Supabase, create or identify a **separate staging project**. Never use a
   production database connection for this exercise. Back up staging and document
   existing role grants, functions and policies, including custom views/RPCs
   that could expose commerce data. Staging needs only synthetic test data.
2. Review the additive schema reconciliation and access-control migrations.
   On staging, use a privileged migration connection through a direct or
   supported session-mode PostgreSQL endpoint. Confirm the project identity
   (in the Supabase dashboard) and migration history first. Existing installations
   that used db push need to reconcile their migration history explicitly; do not
   mark a migration applied unless its actual database state matches.
3. Prefer a dedicated backend database LOGIN with membership in a NOLOGIN
   role named `tiniwish_app` (provision this role **before** the lockdown migration).
   The role must not own tables, be superuser, have BYPASSRLS, or be granted to
   browser roles. Grant USAGE on public only and appropriate connect privilege.
   The migration creates explicit RLS policies and DML grants for this role if
   present. Store credentials in the deployment secret manager, not GitHub or
   chat. Use a separate restricted migration owner. Verify all policies using
   the actual runtime login. Existing owner connections still bypass RLS and
   should be replaced before launch.
4. Set DATABASE_URL/DIRECT_URL only in your trusted shell/secret manager and
   run `npx prisma migrate status`, review pending migrations, then
   `npx prisma migrate deploy` against the confirmed staging project.
   Never use `migrate reset` or `db push --accept-data-loss` on existing data.
5. Using the confirmed staging owner connection, run
   `psql -v ON_ERROR_STOP=1 -f tests/database/assert-security.sql`.
   The script reads metadata and runs zero-row permission probes in a rolled-back
   transaction. It reports invalid inventory/quantity/amount records without
   modifying them. Do not execute prepare-roles.sql or assert-disposable.sql on
   staging; those scripts are only for an empty disposable CI database.
6. After reviewing legacy data and resolving violations, explicitly validate
   the four NOT VALID constraints on staging:
   ```sql
   ALTER TABLE public."Inventory" VALIDATE CONSTRAINT inventory_nonnegative_reservation;
   ALTER TABLE public."CartItem" VALIDATE CONSTRAINT cart_item_positive_quantity;
   ALTER TABLE public."OrderItem" VALIDATE CONSTRAINT order_item_positive_quantity;
   ALTER TABLE public."Payment" VALIDATE CONSTRAINT payment_positive_amount;
   ```
7. Verify PostgREST with staging anon and two authenticated customers:
   direct table reads/writes must fail (including products, cost prices, payments,
   orders, roles and review flags). Storefront APIs must still work using server
   authorization. Test admin deactivation, email-link rejection, guest cookie
   migration (old insecure cookies will be discarded), session isolation,
   cart/wishlist/address DB downtime, and account order ownership. Review storage
   bucket policies and custom database views/functions, not covered by this migration.
8. Run payment sandbox and concurrent order acceptance separately, with no real
   funds. Checkout stays gated; no release or production deploy is authorized
   by successful database tests alone.

## CI / limitations
The GitHub workflow uses an ephemeral PostgreSQL 16 service and fictional
credentials; it does not access Supabase or deploy. Local tests used PGlite
(PostgreSQL WASM) with fabricated Supabase roles and intentionally permissive
legacy grants, applied the complete migration chain, and checked ACLs/RLS and
backend access. This proves the tested SQL behavior, not the user's actual
Supabase project configuration. The CI must pass on GitHub and the acceptance
steps must pass on the real staging project. Enable required checks and branch
protection via repository administration after verifying the workflow runs.
