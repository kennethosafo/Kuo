import { redirect } from "next/navigation";

import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";
import { AddModeratorForm } from "./add-moderator-form";
import { ModeratorRow } from "./moderator-row";

export default async function ModeratorsPage() {
  const session = await verifyAdmin();
  if (session.role !== "owner") redirect("/reports");

  const supabase = await createClient();
  const { data: admins, error } = await supabase.rpc("get_admin_users");

  return (
    <>
      <Nav session={session} />
      <main className="max-w-4xl mx-auto w-full px-6 py-8 flex flex-col gap-4">
        <h1 className="text-lg font-bold">Moderators</h1>

        <AddModeratorForm />

        {error ? (
          <p className="text-sm text-[var(--color-danger)]">Couldn&apos;t load moderators: {error.message}</p>
        ) : null}

        {(admins ?? []).map((admin) => (
          <ModeratorRow
            key={admin.id}
            admin={admin}
            isSelf={admin.id === session.userId}
            ownerCount={(admins ?? []).filter((a) => a.role === "owner").length}
          />
        ))}
      </main>
    </>
  );
}
