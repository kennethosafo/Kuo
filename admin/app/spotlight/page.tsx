import { verifyAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "../nav";
import { SpotlightPostRow } from "./spotlight-post-row";
import { SpotlightForm } from "./spotlight-form";

export default async function SpotlightPage() {
  const session = await verifyAdmin();
  const supabase = await createClient();

  const { data: posts, error } = await supabase.rpc("get_spotlight_posts");

  return (
    <>
      <Nav session={session} />
      <main className="max-w-4xl mx-auto w-full px-6 py-8 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-bold">Spotlight</h1>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Spotlighted posts pin to the top of every feed. Paste a post ID to pin it; unpin anytime.
          </p>
        </div>

        <SpotlightForm />

        {error ? (
          <p className="text-sm text-[var(--color-danger)]">Couldn&apos;t load spotlight posts: {error.message}</p>
        ) : null}

        {posts && posts.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">Nothing is spotlighted right now.</p>
        ) : null}

        {(posts ?? []).map((post) => (
          <SpotlightPostRow key={post.id} post={post} />
        ))}
      </main>
    </>
  );
}
