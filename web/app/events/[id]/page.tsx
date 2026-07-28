import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { Wordmark } from "@/components/Wordmark";
import { ClockIcon, LocationIcon, PeopleIcon, TicketIcon } from "@/components/icons";
import { getPublicEventShare, primaryShareImageUrl } from "@/lib/supabase";
import type { PublicEventShare } from "@/lib/supabase";
import { formatEventDateTime } from "@/lib/format";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;

  let event: PublicEventShare | null;
  try {
    // Cached (React cache()) — this is the same fetch the page below
    // makes, deduplicated to one Supabase call per request.
    event = await getPublicEventShare(id);
  } catch {
    // Backend unreachable — the page itself will render the error
    // state; metadata just falls back to the generic site title.
    return { title: "Kuo" };
  }

  if (!event) {
    return { title: "Event not found — Kuo" };
  }

  const description = event.description?.trim()
    ? event.description
    : `${formatEventDateTime(event.start_time, event.end_time)} · ${event.location}`;

  // The event's primary media item is always preferred (a video's
  // thumbnail stands in for it — this page has never played video and
  // still doesn't); only falls back to the generated branded image
  // (app/og-fallback/route.tsx) when there's no media at all.
  // Resolved against metadataBase automatically since this is a
  // relative path — a real media/thumbnail URL is already absolute
  // (Supabase storage), so it's untouched either way.
  const imageUrl = primaryShareImageUrl(event) ?? "/og-fallback";

  return {
    title: `${event.title} — Kuo`,
    description,
    openGraph: {
      title: event.title,
      description,
      type: "website",
      images: [{ url: imageUrl, width: 1200, height: 630, alt: event.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: event.title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function EventSharePage({ params }: Props) {
  const { id } = await params;
  const event = await getPublicEventShare(id);

  if (!event) notFound();

  // The same kuo:// scheme already used by the mobile app's own share
  // flow (src/lib/share-text.ts's formatEventShareText) — opening this
  // link on a device with Kuo installed hands off straight to the
  // event's detail screen in the app. No fallback yet for a device
  // without the app installed (there's no published app-store listing
  // to fall back to at this stage).
  const appDeepLink = `kuo://events/${event.id}`;
  const bannerImageUrl = primaryShareImageUrl(event);

  return (
    <main className="min-h-screen flex justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[480px]">
        <div className="rounded-[20px] bg-[var(--color-surface)] overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,0.06)]">
          {/* Photo banner, with the KUŌ mark overlaid top-left */}
          <div className="relative w-full aspect-[16/10] bg-[var(--color-surface-selected)]">
            {bannerImageUrl ? (
              <Image
                src={bannerImageUrl}
                alt=""
                fill
                sizes="480px"
                className="object-cover"
                priority
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <TicketIcon size={40} color="var(--color-text-secondary)" />
              </div>
            )}
            <div className="absolute top-3 left-3 rounded-full bg-black/40 px-3 py-1.5 backdrop-blur-sm">
              <Wordmark size={16} color="#ffffff" />
            </div>
          </div>

          <div className="flex flex-col gap-3 px-5 py-5">
            {/* Accent-blue date/time */}
            <div className="flex items-center gap-1.5 text-[var(--color-accent)] font-semibold text-sm">
              <ClockIcon size={15} color="var(--color-accent)" />
              {formatEventDateTime(event.start_time, event.end_time)}
            </div>

            {/* Title */}
            <h1 className="text-2xl font-semibold text-[var(--color-text)] leading-snug">
              {event.title}
            </h1>

            {/* Location */}
            <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)] text-sm">
              <LocationIcon size={15} color="var(--color-text-secondary)" />
              {event.location}
            </div>

            {/* Interest count */}
            {event.interested_count > 0 && (
              <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)] text-sm">
                <PeopleIcon size={15} color="var(--color-text-secondary)" />
                {event.interested_count} {event.interested_count === 1 ? "person" : "people"} interested
              </div>
            )}

            {/* Description */}
            {event.description && (
              <p className="text-[var(--color-text)] text-[15px] leading-relaxed mt-1">
                {event.description}
              </p>
            )}

            {/* Primary: Open in Kuo */}
            <a
              href={appDeepLink}
              className="mt-2 w-full rounded-full bg-[var(--color-accent)] text-[var(--color-accent-text)] font-bold text-center py-3 text-[15px]"
            >
              Open in Kuo
            </a>

            {/* Secondary: gated behind the app — same destination, framed
                around what you'll see once the app opens. */}
            <a
              href={appDeepLink}
              className="w-full rounded-full border border-[var(--color-border)] text-[var(--color-text)] font-semibold text-center py-3 text-[15px]"
            >
              See who&rsquo;s going · get updates
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
