import { View } from 'react-native';

import { showActionSheet } from '@/components/ui/action-sheet';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import type { ConnectionStatus } from '@/hooks/use-connection-status';

// The one Connect button, every state a Connections relationship can
// be in. `pending_received` shows two actions (Accept/Decline) rather
// than a single toggle — the recipient of a request needs an actual
// choice, not a button that silently does the opposite of whatever
// it currently says.
export function ConnectButton({
  status,
  isMutating,
  onConnect,
  onAccept,
  onDecline,
  onCancelOrRemove,
}: {
  status: ConnectionStatus | null;
  isMutating: boolean;
  onConnect: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onCancelOrRemove: () => void;
}) {
  if (status === null) return null;

  if (status === 'none') {
    return <Button label="Connect" onPress={onConnect} loading={isMutating} />;
  }

  if (status === 'pending_received') {
    return (
      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <View style={{ flex: 1 }}>
          <Button label="Accept" onPress={onAccept} loading={isMutating} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Decline" variant="secondary" onPress={onDecline} loading={isMutating} />
        </View>
      </View>
    );
  }

  if (status === 'pending_sent') {
    return (
      <Button
        label="Requested"
        variant="secondary"
        loading={isMutating}
        onPress={() =>
          showActionSheet({
            title: 'Cancel request?',
            options: [{ label: 'Cancel request', destructive: true, onPress: onCancelOrRemove }],
          })
        }
      />
    );
  }

  return (
    <Button
      label="Connected"
      variant="secondary"
      loading={isMutating}
      onPress={() =>
        showActionSheet({
          title: 'Remove connection?',
          options: [{ label: 'Remove connection', destructive: true, onPress: onCancelOrRemove }],
        })
      }
    />
  );
}
