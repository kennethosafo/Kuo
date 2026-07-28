<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

Notably: the `middleware.ts` file convention is gone as of v16 — it's `proxy.ts` now (`export default function proxy(request)`, not `middleware`). See `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.
<!-- END:nextjs-agent-rules -->

# This app has no service-role key, ever

Every read and write to Supabase happens through the signed-in admin's own session JWT, never a service-role key. Privileged access is enforced by SECURITY DEFINER RPCs on the database side (see `supabase/migrations/0074_admin_moderation_dashboard.sql` in the repo root) that check the `admin_users` table internally — not by anything in this app's code. Do not add `SUPABASE_SERVICE_ROLE_KEY` here under any circumstance, including for "just this one background task." If a legitimate need for one ever comes up, treat it as a deliberate, reviewed exception, not a default.

Every server action and route handler still calls `verifyAdmin()` (`lib/dal.ts`) itself before doing anything — the RPCs are the real boundary, but redundant checks here are cheap and catch mistakes before they ever reach the database.
