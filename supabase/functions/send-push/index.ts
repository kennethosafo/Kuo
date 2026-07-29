// Fans a new notifications/messages row out to Expo's push service.
// Called by Supabase Database Webhooks (INSERT on public.notifications
// and INSERT on public.messages) — NOT by the app — so there is no
// user JWT to scope anything to. Callers authenticate with a shared
// secret in the x-webhook-secret header instead (set via
// `supabase secrets set WEBHOOK_SECRET=...` and configured as a custom
// HTTP header on both webhooks in the dashboard).
//
// Unlike mint-livekit-token (which deliberately used the caller-scoped
// anon client), this function uses the SERVICE ROLE key: it must read
// other users' push_tokens rows, their push_muted_types preference,
// conversation_participants rows for people other than any caller, and
// actor profiles — none of which are readable through those tables'
// own RLS without a user context. This is server-to-server code; the
// service role key lives only in this function's environment and is
// never shipped to a client. (The project's no-service-role rule
// applies to the admin APP, not to server-side functions.)
//
// Errors from Expo's API (bad tokens, rate limits) are logged, never
// thrown back as a 5xx: a database webhook retries non-2xx responses,
// and a retry of a partially-successful fan-out would send DUPLICATE
// pushes to every token that already succeeded. Once the secret check
// has passed, this function always answers 200 — the payload either
// sent or it didn't, and re-sending is worse than dropping.
//
// iOS readiness: nothing here is platform-gated. The client only
// registers tokens on physical devices, and Expo Push routes to APNs
// automatically once an APNs key is uploaded to the Expo project — no
// code change needed on that day.

import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
};

interface NotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: string;
  post_id: string | null;
  comment_id: string | null;
  community_id: string | null;
  kuo_message_id: string | null;
  story_id: string | null;
  emoji: string | null;
}

interface MessageRecord {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  audio_url: string | null;
  media_path: string | null;
  media_type: string | null;
  shared_post_id: string | null;
  shared_event_id: string | null;
}

interface WebhookPayload {
  type: string;
  table: string;
  schema: string;
  record: Record<string, unknown>;
  old_record: Record<string, unknown> | null;
}

interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: Record<string, unknown>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// One-line stand-in for a DM body — mirrors describeMessage in
// src/app/message/[conversationId].tsx so the push text matches what
// the inbox/quote UI shows for the same row.
function describeMessage(record: MessageRecord): string {
  if (record.audio_url) return 'Voice note';
  if (record.shared_post_id) return 'Shared a Kasa';
  if (record.shared_event_id) return 'Shared an event';
  if (record.media_path) return record.media_type === 'video' ? 'Video' : 'Photo';
  return record.content?.trim() ? record.content : 'Message';
}

// Sends one batch to Expo and returns how many messages were handed
// off. Expo-side failures are logged, not propagated — see the header
// note on why a 5xx here would duplicate sends via webhook retries.
async function sendToExpo(messages: PushMessage[]): Promise<number> {
  if (messages.length === 0) return 0;
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      console.error('Expo push API error', res.status, JSON.stringify(body));
      return 0;
    }
    // Per-ticket errors (e.g. DeviceNotRegistered) come back in a 200
    // — log them for later token pruning, still not worth a retry.
    const tickets = body?.data ?? [];
    for (const ticket of tickets) {
      if (ticket?.status === 'error') {
        console.error('Expo push ticket error', JSON.stringify(ticket));
      }
    }
    return messages.length;
  } catch (err) {
    console.error('Expo push request failed', err);
    return 0;
  }
}

// Expo push tokens are the only tokens this function knows how to
// send to; anything else in the table is ignored rather than erroring.
async function tokensForUsers(
  supabase: ReturnType<typeof createClient>,
  userIds: string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (userIds.length === 0) return result;
  const { data, error } = await supabase
    .from('push_tokens')
    .select('user_id, token')
    .in('user_id', userIds);
  if (error) {
    console.error('push_tokens lookup failed', error);
    return result;
  }
  for (const row of data ?? []) {
    if (!row.token.startsWith('ExponentPushToken')) continue;
    result.set(row.user_id, [...(result.get(row.user_id) ?? []), row.token]);
  }
  return result;
}

async function handleNotification(
  supabase: ReturnType<typeof createClient>,
  record: NotificationRecord
): Promise<number> {
  const { data: recipient } = await supabase
    .from('profiles')
    .select('push_muted_types')
    .eq('id', record.recipient_id)
    .single();
  if (!recipient || (recipient.push_muted_types ?? []).includes(record.type)) return 0;

  let actorName = 'Someone';
  if (record.actor_id) {
    const { data: actor } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', record.actor_id)
      .single();
    actorName = actor?.full_name ?? actorName;
  }

  let communityName: string | null = null;
  if (record.community_id && (record.type === 'mention' || record.type === 'kuo_message')) {
    const { data: community } = await supabase
      .from('communities')
      .select('name')
      .eq('id', record.community_id)
      .single();
    communityName = community?.name ?? null;
  }

  // Copy mirrors describe() in src/app/notifications.tsx so the push
  // text matches what the in-app notifications list shows for the same
  // row. Title stays the app name — the body already says everything.
  let body: string;
  switch (record.type) {
    case 'like':
      body = `${actorName} liked your Kasa`;
      break;
    case 'comment':
      body = `${actorName} commented on your Kasa`;
      break;
    case 'reply':
      body = `${actorName} replied to your comment`;
      break;
    case 'mention':
      body = communityName ? `${actorName} mentioned you in ${communityName}` : `${actorName} mentioned you`;
      break;
    case 'kuo_message':
      body = `${actorName} sent a message in ${communityName ?? 'a Kuo'}`;
      break;
    case 'connection_request':
      body = `${actorName} wants to connect`;
      break;
    case 'connection_accepted':
      body = `${actorName} accepted your connection request`;
      break;
    case 'story_reaction':
      body = record.emoji
        ? `${actorName} reacted ${record.emoji} to your story`
        : `${actorName} reacted to your story`;
      break;
    default:
      console.error('Unknown notification type', record.type);
      return 0;
  }

  const tokens = await tokensForUsers(supabase, [record.recipient_id]);
  const messages: PushMessage[] = (tokens.get(record.recipient_id) ?? []).map((token) => ({
    to: token,
    title: 'Kuo',
    body,
    sound: 'default',
    // Deep-link fields for tap routing (see routePushData in
    // src/lib/push.ts): everything except 'dm' lands on /notifications,
    // the ids are included for future in-app deep links.
    data: {
      type: record.type,
      notificationId: record.id,
      actorId: record.actor_id,
      postId: record.post_id,
      commentId: record.comment_id,
      communityId: record.community_id,
      kuoMessageId: record.kuo_message_id,
      storyId: record.story_id,
    },
  }));
  return sendToExpo(messages);
}

async function handleMessage(
  supabase: ReturnType<typeof createClient>,
  record: MessageRecord
): Promise<number> {
  const { data: sender } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', record.sender_id)
    .single();
  const senderName = sender?.full_name ?? 'Someone';

  // DMs are 1:1 (0011_direct_messages.sql) but the fan-out is written
  // participant-count-agnostic — everyone in the conversation except
  // the sender, minus anyone who muted 'dm'.
  const { data: participants, error } = await supabase
    .from('conversation_participants')
    .select('user_id')
    .eq('conversation_id', record.conversation_id)
    .neq('user_id', record.sender_id);
  if (error || !participants?.length) return 0;

  const recipientIds = participants.map((p) => p.user_id);
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, push_muted_types')
    .in('id', recipientIds);
  const unmutedIds = (profiles ?? [])
    .filter((p) => !(p.push_muted_types ?? []).includes('dm'))
    .map((p) => p.id);

  const tokens = await tokensForUsers(supabase, unmutedIds);
  const body = describeMessage(record);
  const messages: PushMessage[] = [];
  for (const userId of unmutedIds) {
    for (const token of tokens.get(userId) ?? []) {
      messages.push({
        to: token,
        title: senderName,
        body,
        sound: 'default',
        // Tapped DMs route straight to the thread — otherUserName is
        // what src/app/message/[conversationId].tsx expects as a param.
        data: {
          type: 'dm',
          conversationId: record.conversation_id,
          otherUserId: record.sender_id,
          otherUserName: senderName,
        },
      });
    }
  }
  return sendToExpo(messages);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Shared-secret gate — the only caller is the database webhook, and
  // without this check anyone who found the function URL could push
  // arbitrary text to arbitrary users' devices.
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return json({ error: 'Unauthorized' }, 401);
  }

  try {
    const payload = (await req.json()) as WebhookPayload;
    if (payload?.type !== 'INSERT' || !payload.record) {
      return json({ error: 'Expected an INSERT webhook payload' }, 400);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    let sent = 0;
    if (payload.table === 'notifications') {
      sent = await handleNotification(supabase, payload.record as unknown as NotificationRecord);
    } else if (payload.table === 'messages') {
      sent = await handleMessage(supabase, payload.record as unknown as MessageRecord);
    }
    // Any other table just isn't wired to a webhook — 200 either way,
    // never a retry-worthy error (see header note).
    return json({ ok: true, sent });
  } catch (err) {
    // Malformed JSON or an unexpected bug — logged for the function
    // logs, but still a 200: a 5xx would make the webhook retry and
    // any tokens already sent would get duplicates.
    console.error(err);
    return json({ ok: false, error: 'Internal error' });
  }
});
