import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";
import { BannedUserRow } from "./banned-user-row";

export default async function BannedUsersPage() {
  const session = await verifyAdmin();
  const supabase = await createClient();

  const { data: bannedUsers, error } = await supabase.rpc("get_banned_users");

  return (
    <>
      <Nav session={session} />
      <main className="max-w-4xl mx-auto w-full px-6 py-8 flex flex-col gap-4">
        <h1 className="text-lg font-bold">Banned users</h1>

        {error ? (
          <p className="text-sm text-[var(--color-danger)]">Couldn&apos;t load banned users: {error.message}</p>
        ) : null}

        {bannedUsers && bannedUsers.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">No one is currently banned.</p>
        ) : null}

        {(bannedUsers ?? []).map((user) => (
          <BannedUserRow key={user.id} user={user} />
        ))}
      </main>
    </>
  );
}
