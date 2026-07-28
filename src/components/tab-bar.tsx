import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useUnreadMessageCount } from '@/hooks/use-unread-message-count';
import { selectionHaptic } from '@/lib/haptics';

const ICONS: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
  index: { active: 'home', inactive: 'home-outline' },
  search: { active: 'search', inactive: 'search-outline' },
  communities: { active: 'people', inactive: 'people-outline' },
  messages: { active: 'chatbubbles', inactive: 'chatbubbles-outline' },
  profile: { active: 'person', inactive: 'person-outline' },
};

const LABELS: Record<string, string> = {
  index: 'Home',
  search: 'Search',
  communities: 'Communities',
  messages: 'Messages',
  profile: 'Profile',
};

// Five equal-weight icons, no center compose circle — composing now
// lives as a header icon on Home instead (matches the reference).
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const { count: unreadCount, refresh: refreshUnreadCount } = useUnreadMessageCount();

  // Refetch on every tab switch — cheap, and it's exactly the moment a
  // conversation was most likely just read (landing on Messages) or a
  // new one might have arrived elsewhere, so the badge doesn't lag
  // behind by a full interval tick.
  useEffect(() => {
    refreshUnreadCount();
  }, [state.index, refreshUnreadCount]);

  function renderTab(route: (typeof state.routes)[number], index: number) {
    const isFocused = state.index === index;
    const icons = ICONS[route.name] ?? ICONS.index;
    const badgeCount = route.name === 'messages' ? unreadCount : 0;

    function onPress() {
      selectionHaptic();
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(route.name);
      }
    }

    return (
      <Pressable
        key={route.key}
        onPress={onPress}
        style={styles.tab}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={
          badgeCount > 0
            ? `${LABELS[route.name] ?? route.name}, ${badgeCount} unread`
            : (LABELS[route.name] ?? route.name)
        }
        accessibilityState={{ selected: isFocused }}>
        <View>
          <Ionicons
            name={isFocused ? icons.active : icons.inactive}
            size={24}
            color={isFocused ? theme.accent : theme.textSecondary}
          />
          {badgeCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: theme.danger, borderColor: theme.surface }]}>
              <ThemedText type="small" style={styles.badgeText}>
                {badgeCount > 99 ? '99+' : badgeCount}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: theme.background }}>
      <View style={[styles.bar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {state.routes.map((route, index) => renderTab(route, index))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: Radius.large,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
});
