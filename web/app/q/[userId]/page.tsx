import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Wordmark } from "@/components/Wordmark";
import { getPublicQaProfile } from "@/lib/supabase";
import type { PublicQaProfile } from "@/lib/supabase";

type Props = { params: Promise<{ userId: string }> };

// The view only exposes full_name (0098's minimization) — the page
// shows just the first name, NGL-style.
function firstNameOf(profile: PublicQaProfile): string {
  return profile.full_name.trim().split(/\s+/)[0] || "Someone";
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { userId } = await params;

  let profile: PublicQaProfile | null;
  try {
    // Cached (React cache()) — same fetch the page below makes.
    profile = await getPublicQaProfile(userId);
  } catch {
    // Backend unreachable — the page renders the error state; metadata
    // falls back to the generic site title.
    return { title: "Kuo" };
  }

  if (!profile) {
    return { title: "Q&A not found — Kuo" };
  }

  const title = `Ask ${firstNameOf(profile)} anything on Kuo`;
  const description = "Send an anonymous question — they’ll never know it was you.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export default async function QaSharePage({ params }: Props) {
  const { userId } = await params;
  const profile = await getPublicQaProfile(userId);

  if (!profile) notFound();

  const firstName = firstNameOf(profile);
  // Hands off to the ask composer in the app (src/app/ask/[userId].tsx)
  // on a device with Kuo installed — same kuo:// scheme the app's own
  // share flow (src/lib/share-text.ts's formatQaLinkShareText) emits.
  const appDeepLink = `kuo://ask/${profile.id}`;

  return (
    <main className="min-h-screen flex justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[480px]">
        <div className="rounded-[20px] bg-[var(--color-surface)] overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,0.06)]">
          <div className="flex flex-col gap-3 px-5 py-8 items-center text-center">
            <div className="rounded-full bg-black/5 px-3 py-1.5">
              <Wordmark size={16} color="var(--color-text)" />
            </div>

            <h1 className="text-2xl font-semibold text-[var(--color-text)] leading-snug">
              Ask {firstName} anything
            </h1>

            <p className="text-[var(--color-text-secondary)] text-[15px] leading-relaxed">
              Send an anonymous question on Kuo — {firstName} will never know it was you.
            </p>

            {/* Primary: straight into the app's ask composer */}
            <a
              href={appDeepLink}
              className="mt-2 w-full rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] font-bold text-center py-3 text-[15px]"
            >
              Ask {firstName} on Kuo
            </a>

            {/* Fallback for devices without the app installed (no
                published app-store listing to link to yet — same
                posture as the events share page). */}
            <p className="text-[var(--color-text-secondary)] text-sm">
              Get the app to get your own link.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
