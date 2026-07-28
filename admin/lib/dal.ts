import { cache } from "react";
import { redirect } from "next/navigation";
import "server-only";

import { createClient } from "./supabase/server";

export interface AdminSession {
  userId: string;
  role: "owner" | "moderator";
}

// The one real authorization boundary on this app's side (the RPCs
// enforce it independently too, but every page/action/route calls
// this first so a mistake here fails closed with a redirect, not a
// silent RPC error rendered as a blank page). cache() memoizes per
// request so multiple calls in one render pass only hit the database
// once — see Next's authentication.md DAL guidance.
export const verifyAdmin = cache(async (): Promise<AdminSession> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: role } = await supabase.rpc("current_admin_role");

  if (!role) {
    redirect("/login?error=not_admin");
  }

  return { userId: user.id, role };
});
