import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { EventMediaCarousel } from '@/components/event-media-carousel';
import { ThemedText } from '@/components/themed-text';
import { showActionSheet } from '@/components/ui/action-sheet';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { deleteEventRequest, toggleEventInterestRequest } from '@/lib/events';
import { showEventMenu } from '@/lib/event-menu';
import { formatEventDateTime } from '@/lib/format-time';
import { safeBack } from '@/lib/navigation';
import { formatEventShareText } from '@/lib/share-text';
import { supabase } from '@/lib/supabase';
import type { Event } from '@/types/database';

export default function EventDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [event, setEvent] = useState<Event | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    supabase
      .from('events_feed')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (isMounted) {
          setEvent(data);
          setIsLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  async function handleToggleInterest() {
    if (!session || !event) return;
    const wasInterested = event.interested_by_me;

    setEvent({
      ...event,
      interested_by_me: !wasInterested,
      interested_count: event.interested_count + (wasInterested ? -1 : 1),
    });

    const { error } = await toggleEventInterestRequest(event.id, session.user.id, wasInterested);
    if (error) {
      setEvent((current) =>
        current
          ? { ...current, interested_by_me: wasInterested, interested_count: current.interested_count + (wasInterested ? 1 : -1) }
          : current
      );
    }
  }

  async function handleShare() {
    if (!event) return;
    await Share.share({ message: formatEventShareText(event) });
  }

  // Same two-option share sheet as post-card.tsx: a Kuo DM (renders as
  // a tappable preview card, see share-to-dm.tsx) or the native OS
  // share sheet (formatted text, unchanged).
  function handleSharePress() {
    if (!event) return;
    showActionSheet({
      title: 'Share event',
      options: [
        {
          label: 'Send to a Kuo DM',
          onPress: () => router.push({ pathname: '/share-to-dm', params: { eventId: event.id } }),
        },
        {
          label: 'Share via…',
          onPress: handleShare,
        },
      ],
    });
  }

  function handleMenuPress() {
    if (!event) return;
    showEventMenu(event, {
      onDelete: async () => {
        await deleteEventRequest(event.id);
        safeBack('/events');
      },
      onBlocked: () => safeBack('/events'),
    });
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/events')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.topBarIcons}>
          <Pressable onPress={handleSharePress} hitSlop={8}>
            <Ionicons name="share-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable onPress={handleMenuPress} hitSlop={8}>
            <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {isLoading || !event ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <View style={styles.content}>
          {event.media.length > 0 ? (
            <View style={styles.carouselWrap}>
              <EventMediaCarousel items={event.media} />
            </View>
          ) : (
            <View style={[styles.photo, styles.photoPlaceholder, { backgroundColor: theme.surfaceSelected }]}>
              <Ionicons name="ticket-outline" size={36} color={theme.textSecondary} />
            </View>
          )}

          <ThemedText type="title">{event.title}</ThemedText>

          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={16} color={theme.accent} />
            <ThemedText type="defaultBold" themeColor="accentStrong">
              {formatEventDateTime(event.start_time)}
              {event.end_time ? ` – ${formatEventDateTime(event.end_time)}` : ''}
            </ThemedText>
          </View>

          <View style={styles.metaRow}>
            <Ionicons name="school-outline" size={16} color={theme.textSecondary} />
            <ThemedText type="default" themeColor="textSecondary">
              {event.school}
            </ThemedText>
          </View>

          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={16} color={theme.textSecondary} />
            <ThemedText type="default" themeColor="textSecondary">
              {event.location}
            </ThemedText>
          </View>

          <View style={styles.creatorRow}>
            <Avatar url={event.creator_avatar_url} label={event.creator_display_name.charAt(0).toUpperCase()} size={28} />
            <ThemedText type="small" themeColor="textSecondary">
              Hosted by {event.creator_display_name}
            </ThemedText>
          </View>

          {event.description ? <ThemedText type="default">{event.description}</ThemedText> : null}

          {event.registration_url ? (
            <Pressable onPress={() => Linking.openURL(event.registration_url!)} style={styles.registrationRow}>
              <Ionicons name="link-outline" size={16} color={theme.accent} />
              <ThemedText type="defaultBold" themeColor="accentStrong">
                Register / get tickets
              </ThemedText>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleToggleInterest}
            style={[
              styles.interestButton,
              {
                backgroundColor: event.interested_by_me ? theme.surfaceSelected : theme.accent,
                borderColor: event.interested_by_me ? theme.border : theme.accent,
              },
            ]}>
            <Ionicons
              name={event.interested_by_me ? 'checkmark-circle' : 'star-outline'}
              size={18}
              color={event.interested_by_me ? theme.text : theme.accentText}
            />
            <ThemedText type="smallBold" style={{ color: event.interested_by_me ? theme.text : theme.accentText }}>
              {event.interested_by_me ? 'Interested' : "I'm interested"}
            </ThemedText>
          </Pressable>

          {event.interested_count > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {event.interested_count} {event.interested_count === 1 ? 'person' : 'people'} interested
            </ThemedText>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  topBarIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
  },
  carouselWrap: {
    marginBottom: Spacing.two,
  },
  photo: {
    width: '100%',
    height: 200,
    borderRadius: Radius.large,
    marginBottom: Spacing.two,
  },
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  registrationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  interestButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingVertical: Spacing.three,
    marginTop: Spacing.three,
  },
});
