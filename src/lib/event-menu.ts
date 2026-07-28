import { showActionSheet } from '@/components/ui/action-sheet';
import { showPrompt } from '@/components/ui/prompt';
import { showToast } from '@/components/ui/toast';
import { blockUser } from '@/lib/blocks';
import { reportEvent } from '@/lib/reports';
import type { Event } from '@/types/database';

const REPORT_REASONS = ['Spam', 'Harassment', 'Inappropriate content', 'Other'];

async function handleReport(eventId: string, reason: string) {
  const { error } = await reportEvent(eventId, reason);
  showToast(
    error
      ? { message: 'Could not submit your report, please try again.', tone: 'danger' }
      : { message: "Reported — we'll take a look." }
  );
}

function openReportSheet(eventId: string) {
  showActionSheet({
    title: 'Report event',
    message: 'Why are you reporting this?',
    options: REPORT_REASONS.map((reason) => ({
      label: reason,
      onPress: () =>
        reason === 'Other'
          ? showPrompt({
              title: 'Tell us more',
              placeholder: "What's the issue?",
              submitLabel: 'Report',
              onSubmit: (detail) => handleReport(eventId, detail),
            })
          : handleReport(eventId, reason),
    })),
  });
}

async function handleBlock(creatorId: string, creatorName: string, onBlocked?: () => void) {
  const { error } = await blockUser(creatorId);
  showToast(
    error
      ? { message: 'Could not block this account, please try again.', tone: 'danger' }
      : { message: `Blocked ${creatorName}.` }
  );
  if (!error) onBlocked?.();
}

function openBlockConfirm(creatorId: string, creatorName: string, onBlocked?: () => void) {
  showActionSheet({
    title: `Block ${creatorName}?`,
    message: 'They won’t be able to see your Kasa, message you, or find you in search.',
    options: [{ label: 'Block', destructive: true, onPress: () => handleBlock(creatorId, creatorName, onBlocked) }],
  });
}

// Same "own events can be deleted, everyone else's can be reported"
// posture as showPostMenu — events also expose creator_id (unlike
// anonymous-capable posts), so Block is safe to offer here directly.
export function showEventMenu(event: Event, handlers: { onDelete: () => void; onBlocked?: () => void }) {
  if (event.is_mine) {
    showActionSheet({
      title: 'Delete event',
      message: "This can't be undone.",
      options: [{ label: 'Delete', destructive: true, onPress: handlers.onDelete }],
    });
    return;
  }

  showActionSheet({
    title: 'Event options',
    options: [
      { label: 'Report', onPress: () => openReportSheet(event.id) },
      {
        label: 'Block this person',
        destructive: true,
        onPress: () => openBlockConfirm(event.creator_id, event.creator_display_name, handlers.onBlocked),
      },
    ],
  });
}
