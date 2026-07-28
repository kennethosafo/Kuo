import { showActionSheet } from '@/components/ui/action-sheet';
import { showPrompt } from '@/components/ui/prompt';
import { showToast } from '@/components/ui/toast';
import { submitReport } from '@/lib/reports';
import type { FeedPost } from '@/types/database';

const REPORT_REASONS = ['Spam', 'Harassment', 'Inappropriate content', 'Other'];

async function handleReport(postId: string, reason: string) {
  const { error } = await submitReport(postId, reason);
  showToast(
    error
      ? { message: 'Could not submit your report, please try again.', tone: 'danger' }
      : { message: "Reported — we'll take a look." }
  );
}

function openReportSheet(postId: string) {
  showActionSheet({
    title: 'Report Kasa',
    message: 'Why are you reporting this?',
    options: REPORT_REASONS.map((reason) => ({
      label: reason,
      onPress: () =>
        reason === 'Other'
          ? showPrompt({
              title: 'Tell us more',
              placeholder: "What's the issue?",
              submitLabel: 'Report',
              onSubmit: (detail) => handleReport(postId, detail),
            })
          : handleReport(postId, reason),
    })),
  });
}

function openDeleteConfirm(onDelete: () => void) {
  showActionSheet({
    title: 'Delete Kasa',
    message: "This can't be undone.",
    options: [{ label: 'Delete', destructive: true, onPress: onDelete }],
  });
}

// Shared "..." menu behavior used by every screen that renders a
// PostCard: mute/unmute further comment notifications on this thread
// (available regardless of ownership — even your own post can get
// noisy), plus delete (own posts) or report (everyone else's).
// Centralized here so the feed, search, and post-detail screens don't
// each reimplement the same flow. Uses our own action sheet rather
// than Alert.alert for the reason picker because Alert.alert reliably
// supports only ~3 buttons on Android.
export function showPostMenu(
  post: FeedPost,
  handlers: { onDelete: () => void; onToggleMute: () => void; onEdit: () => void }
) {
  const muteOption = {
    label: post.is_thread_muted ? 'Unmute this Kasa' : 'Mute this Kasa',
    onPress: handlers.onToggleMute,
  };

  if (post.is_mine) {
    showActionSheet({
      title: 'Kasa options',
      options: [
        muteOption,
        { label: 'Edit', onPress: handlers.onEdit },
        { label: 'Delete', destructive: true, onPress: () => openDeleteConfirm(handlers.onDelete) },
      ],
    });
    return;
  }

  showActionSheet({
    title: 'Kasa options',
    options: [muteOption, { label: 'Report', destructive: true, onPress: () => openReportSheet(post.id) }],
  });
}
