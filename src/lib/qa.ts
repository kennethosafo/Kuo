import { supabase } from '@/lib/supabase';

// Asking is a plain table insert — the questions_insert_as_self RLS
// policy (0098) enforces asker_id = auth.uid(), no self-questions, and
// the ban check, so the client only has to pass the ids honestly.
// There is no asker-stamping trigger (unlike posts), so asker_id is
// passed explicitly; the policy rejects anything but the caller's own.
export async function askQuestionRequest(recipientId: string, content: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) {
    return { data: null, error: new Error('Not signed in') };
  }
  return supabase.from('questions').insert({
    recipient_id: recipientId,
    asker_id: session.user.id,
    content: content.trim(),
  });
}

// Answering is RPC-only (0098): it publishes the answer as an
// attributed Kasa post and stamps answered_at in one definer call.
export function answerQuestionRequest(questionId: string, content: string) {
  return supabase.rpc('answer_question', {
    target_question_id: questionId,
    answer_content: content.trim(),
  });
}

// The ONLY read path for questions — the raw table has no SELECT
// policy and this view has no asker column to begin with (0098).
// Ordered newest-first by the view itself.
export function fetchInbox() {
  return supabase.from('questions_inbox').select('*');
}

// Same reason delete_post is an RPC (0089): questions has no SELECT
// policy, so a raw .delete() would silently affect 0 rows — the
// definer RPC does the recipient check itself.
export function deleteQuestionRequest(questionId: string) {
  return supabase.rpc('delete_question', { target_question_id: questionId });
}
