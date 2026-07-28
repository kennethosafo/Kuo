import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import "server-only";

import type { Database } from "./types";

// For Server Components, Server Actions, and Route Handlers. Reads
// and writes the Supabase auth session through Next's cookies() API,
// scoped to whichever admin is signed in — this client's every query
// runs as that admin's own `authenticated` session, never a
// service-role key (see AGENTS.md at the repo root of this app).
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component that can't set cookies
            // (no response to attach them to) — harmless as long as
            // proxy.ts is also refreshing the session on every
            // request, which it is.
          }
        },
      },
    }
  );
}
