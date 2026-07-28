import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export interface KuoMessageSearchResult {
  id: string;
  parent_message_id: string | null;
  sender_display_name: string | null;
  sender_avatar_url: string | null;
  content: string | null;
  created_at: string;
}

// Same underlying mechanism as the Kasa search (Postgres full-text
// search over a generated search_vector column, see 0040_search.sql)
// — scoped to one Kuo's own message history. Queries the raw table
// directly rather than a view: Kuo chat was never anonymous to begin
// with, and kuo_messages_select_member RLS already restricts this to
// members of that specific community, so there's nothing extra to
// redact or gate here.
export function useKuoMessageSearch(communityId: string, query: string) {
  const [results, setResults] = useState<KuoMessageSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    // `ignore` guards against a slower earlier response overwriting a
    // faster later one — see use-post-search.ts for the full
    // rationale (same fix, same race, same React-recommended pattern).
    let ignore = false;
    const timeout = setTimeout(async () => {
      const { data, error: fetchError } = await supabase
        .from('kuo_messages')
        .select('id, parent_message_id, sender_display_name, sender_avatar_url, content, created_at')
        .eq('community_id', communityId)
        .textSearch('search_vector', trimmed, { type: 'websearch', config: 'english' })
        .order('created_at', { ascending: false })
        .limit(30);

      if (ignore) return;
      if (fetchError) {
        setError(fetchError.message);
      } else {
        setError(null);
        setResults(data ?? []);
      }
      setIsLoading(false);
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timeout);
    };
  }, [communityId, query]);

  return { results, isLoading, error };
}

export interface DmSearchResult {
  id: string;
  conversation_id: string;
  content: string | null;
  created_at: string;
  otherUserId: string | null;
  otherUserName: string;
  otherUserAvatarUrl: string | null;
}

// Scoped to "my own conversations" purely via RLS
// (messages_select_participant) — no explicit filter needed, a match
// in a conversation the caller isn't part of simply can't be selected
// in the first place. messages itself doesn't carry the other
// participant's name/avatar (only conversations_with_preview does), so
// results are merged with a second, cheap lookup against that view.
export function useDmMessageSearch(query: string) {
  const [results, setResults] = useState<DmSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    // `ignore` guards against a slower earlier response overwriting a
    // faster later one — see use-post-search.ts for the full
    // rationale (same fix, same race, same React-recommended pattern).
    let ignore = false;
    const timeout = setTimeout(async () => {
      const [
        { data: matches, error: matchesError },
        { data: previews, error: previewsError },
      ] = await Promise.all([
        supabase
          .from('messages')
          .select('id, conversation_id, content, created_at')
          .textSearch('search_vector', trimmed, { type: 'websearch', config: 'english' })
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('conversations_with_preview')
          .select('conversation_id, other_user_id, other_user_name, other_user_avatar_url'),
      ]);

      if (ignore) return;

      const fetchError = matchesError ?? previewsError;
      if (fetchError) {
        setError(fetchError.message);
        setIsLoading(false);
        return;
      }
      setError(null);

      const previewByConversation = new Map((previews ?? []).map((p) => [p.conversation_id, p]));

      setResults(
        (matches ?? []).map((m) => {
          const preview = previewByConversation.get(m.conversation_id);
          return {
            id: m.id,
            conversation_id: m.conversation_id,
            content: m.content,
            created_at: m.created_at,
            otherUserId: preview?.other_user_id ?? null,
            otherUserName: preview?.other_user_name ?? 'Someone',
            otherUserAvatarUrl: preview?.other_user_avatar_url ?? null,
          };
        })
      );
      setIsLoading(false);
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timeout);
    };
  }, [query]);

  return { results, isLoading, error };
}
