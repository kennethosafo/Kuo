"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { verifyAdmin } from "./dal";
import { createClient } from "./supabase/server";

// Every action re-verifies via verifyAdmin() even though the RPC it
// calls checks admin_users itself too — a Server Action is a public
// POST endpoint (see Next's server-actions.md security section), so
// this is a deliberate belt-and-suspenders check, not redundant dead
// code. The RPC is still the real boundary: this check just fails
// fast and gives a clean redirect instead of letting a rejected RPC
// call surface as a raw error.

export async function updateReportStatus(
  reportId: string,
  newStatus: "pending" | "reviewed" | "dismissed",
  reason: string | null
) {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_update_report_status", {
    target_report_id: reportId,
    new_status: newStatus,
    reason,
  });

  if (error) throw new Error(error.message);
  revalidatePath("/reports");
}

export async function banUser(userId: string, reason: string) {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_ban_user", { target_user_id: userId, reason });

  if (error) throw new Error(error.message);
  revalidatePath("/reports");
  revalidatePath("/banned");
}

export async function unbanUser(userId: string) {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_unban_user", { target_user_id: userId });

  if (error) throw new Error(error.message);
  revalidatePath("/reports");
  revalidatePath("/banned");
}

export async function addModerator(userId: string, role: "owner" | "moderator") {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_add_moderator", { target_user_id: userId, new_role: role });

  if (error) throw new Error(error.message);
  revalidatePath("/moderators");
}

export async function findUserIdByEmail(email: string): Promise<string | null> {
  await verifyAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("find_user_id_by_email", { target_email: email });

  if (error) throw new Error(error.message);
  return data;
}

export async function removeModerator(userId: string) {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_remove_moderator", { target_user_id: userId });

  if (error) throw new Error(error.message);
  revalidatePath("/moderators");
}

// One action for all four content-removal RPCs (0091) — the target
// type comes from the report row, and the reason flows through to the
// moderation_actions audit log on the database side.
export async function removeContent(
  targetType: "post" | "comment" | "kuo_message" | "event",
  targetId: string,
  reason: string | null
) {
  await verifyAdmin();
  const supabase = await createClient();

  const rpcByType = {
    post: "admin_delete_post",
    comment: "admin_delete_comment",
    kuo_message: "admin_delete_kuo_message",
    event: "admin_delete_event",
  } as const;

  const { error } = await supabase.rpc(rpcByType[targetType], { target: targetId, reason });

  if (error) throw new Error(error.message);
  revalidatePath("/reports");
}

// Spotlight curation (0104) — pin/unpin a post at the top of every
// feed, audited via moderation_actions on the database side.
export async function setSpotlight(postId: string, makeSpotlight: boolean, reason: string | null) {
  await verifyAdmin();
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_set_spotlight", {
    target: postId,
    make_spotlight: makeSpotlight,
    reason,
  });

  if (error) throw new Error(error.message);
  revalidatePath("/spotlight");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function signIn(_prevState: string | null, formData: FormData): Promise<string | null> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return error.message;

  redirect("/reports");
}
