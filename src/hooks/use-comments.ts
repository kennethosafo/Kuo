import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { Comment } from '@/types/database';

const PAGE_SIZE = 30;

// Paging is ascending (oldest page first) on purpose: a reply always
// postdates its parent, so later pages can only contain replies whose
// parents are already loaded — the screen's parent/child grouping
// (post/[id].tsx) never sees an orphaned reply. created_at isn't
// unique, so every page orders by id as the tie-break and the cursor
// compares the (created_at, id) tuple.
export function useComments(postId: string) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('comments_feed')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(PAGE_SIZE);

    if (fetchError) {
      setError(fetchError.message);
    } else {
      const rows = data ?? [];
      setComments(rows);
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoading(false);
  }, [postId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  // Appends everything strictly after the cursor — used both for
  // load-more (bounded to one page) and by addComment below (unbounded
  // tail, usually just the one new row). Timestamps are quoted in the
  // or() filter because its grammar treats unquoted dots/colons as
  // syntax.
  async function fetchAfter(cursor: Comment, limit?: number): Promise<Comment[] | null> {
    let query = supabase
      .from('comments_feed')
      .select('*')
      .eq('post_id', postId)
      .or(`created_at.gt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.gt.${cursor.id})`)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    if (limit) query = query.limit(limit);

    const { data, error: fetchError } = await query;
    if (fetchError) {
      setError(fetchError.message);
      return null;
    }
    return data ?? [];
  }

  async function loadMore() {
    if (isLoading || isLoadingMore || !hasMore || comments.length === 0) return;
    setIsLoadingMore(true);
    const rows = await fetchAfter(comments[comments.length - 1], PAGE_SIZE);
    if (rows) {
      // Dedup so a just-posted comment spliced in by addComment can't
      // reappear when the next page overlaps the tail.
      setComments((current) => {
        const seen = new Set(current.map((c) => c.id));
        return [...current, ...rows.filter((c) => !seen.has(c.id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    }
    setIsLoadingMore(false);
  }

  async function addComment(
    content: string | null,
    parentCommentId?: string,
    voiceNote?: { audioUrl: string; durationSeconds: number }
  ): Promise<boolean> {
    const { error: insertError } = await supabase.from('comments').insert({
      post_id: postId,
      content,
      parent_comment_id: parentCommentId ?? null,
      audio_url: voiceNote?.audioUrl ?? null,
      audio_duration_seconds: voiceNote?.durationSeconds ?? null,
    });

    if (insertError) {
      setError(insertError.message);
      return false;
    }

    // Append only the new tail (the just-posted comment, plus any that
    // raced in) rather than reloading page 1 — a reload would reset
    // pagination and, on threads longer than one page, hide the comment
    // the user just posted behind the oldest pages.
    const newest = comments[comments.length - 1];
    if (!newest) {
      await loadComments();
      return true;
    }
    const rows = await fetchAfter(newest);
    if (rows) {
      setComments((current) => {
        const seen = new Set(current.map((c) => c.id));
        return [...current, ...rows.filter((c) => !seen.has(c.id))];
      });
    }
    return true;
  }

  async function deleteComment(commentId: string) {
    const previous = comments;
    setComments((current) => current.filter((comment) => comment.id !== commentId));

    const { error: deleteError } = await supabase.from('comments').delete().eq('id', commentId);
    if (deleteError) {
      setComments(previous);
    }
  }

  return { comments, isLoading, isLoadingMore, hasMore, error, loadMore, addComment, deleteComment, refresh: loadComments };
}
