import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";

// Server-only — this file is never imported by a Client Component.
// The anon key is the same one already shipped inside the mobile
// app bundle (not a secret), but keeping the fetch server-side means
// it never has to be bundled into browser JS for this page either.
export const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_ANON_KEY!
);

export interface PublicEventShare {
  id: string;
  title: string;
  description: string | null;
  photo_url: string | null;
  location: string;
  start_time: string;
  end_time: string | null;
  interested_count: number;
  primary_media_url: string | null;
  primary_media_type: "image" | "video" | null;
  primary_media_thumbnail_url: string | null;
}

// Same rule as the app's cards: a video's thumbnail stands in for it,
// never the raw video file — this page has never played video and
// still doesn't, it only ever shows a static banner image. Falls back
// to the old photo_url for pre-migration events that predate
// event_media (see 0050_event_media.sql's backfill — in practice this
// fallback shouldn't ever be needed since every such event was
// backfilled, but it costs nothing to keep as a safety net).
export function primaryShareImageUrl(event: PublicEventShare): string | null {
  if (event.primary_media_type === "video") return event.primary_media_thumbnail_url;
  return event.primary_media_url ?? event.photo_url;
}

// Wrapped in React cache() so generateMetadata and the page component
// share one fetch per request instead of hitting Supabase twice.
export const getPublicEventShare = cache(
  async (id: string): Promise<PublicEventShare | null> => {
    const { data, error } = await supabase
      .from("public_event_shares")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    // Distinguish "no such event" (null → the page 404s) from "couldn't
    // load" (throw → the route's error boundary), so a Supabase outage
    // doesn't masquerade as a missing event.
    if (error) {
      throw new Error(`Failed to load public event share ${id}: ${error.message}`);
    }
    return data;
  }
);

// public_qa_profiles exposes ONLY id + full_name to the anon role
// (0098, same minimization posture as public_event_shares) — the Q&A
// share page renders just the recipient's first name from it.
export interface PublicQaProfile {
  id: string;
  full_name: string;
}

export const getPublicQaProfile = cache(
  async (userId: string): Promise<PublicQaProfile | null> => {
    const { data, error } = await supabase
      .from("public_qa_profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    // Same null-vs-throw split as getPublicEventShare above.
    if (error) {
      throw new Error(`Failed to load public Q&A profile ${userId}: ${error.message}`);
    }
    return data;
  }
);
