import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTimetable } from '@/hooks/use-timetable';
import { safeBack } from '@/lib/navigation';
import { TIMETABLE_COLORS, timetableColorHex, WEEKDAY_LABELS } from '@/lib/timetable';
import type { TimetableEntry, TimetableEntryColor } from '@/types/database';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

// A Date carrying only the clock time — the picker's native shape;
// the DB `time` column takes 'HH:MM' on save.
function toTimeString(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

// Postgres returns 'HH:MM:SS'.
function parseDbTime(value: string): Date {
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date;
}

function displayTime(value: string): string {
  return value.slice(0, 5);
}

// JS getDay() is 0 = Sunday; timetable day_of_week is 0 = Monday
// (0099_student_tools.sql).
function todayDayOfWeek(): number {
  return (new Date().getDay() + 6) % 7;
}

export default function TimetableScreen() {
  const theme = useTheme();
  const { entries, isLoading, error, add, update, remove } = useTimetable();

  const [selectedDay, setSelectedDay] = useState(todayDayOfWeek);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [courseName, setCourseName] = useState('');
  const [formDay, setFormDay] = useState(todayDayOfWeek);
  const [startTime, setStartTime] = useState(() => parseDbTime('08:00:00'));
  const [endTime, setEndTime] = useState(() => parseDbTime('09:00:00'));
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [location, setLocation] = useState('');
  const [color, setColor] = useState<TimetableEntryColor>('blue');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const dayEntries = entries.filter((entry) => entry.day_of_week === selectedDay);

  function resetForm() {
    setEditingId(null);
    setCourseName('');
    setFormDay(selectedDay);
    setStartTime(parseDbTime('08:00:00'));
    setEndTime(parseDbTime('09:00:00'));
    setActivePicker(null);
    setLocation('');
    setColor('blue');
    setFormError(null);
  }

  function startEdit(entry: TimetableEntry) {
    setEditingId(entry.id);
    setCourseName(entry.course_name);
    setFormDay(entry.day_of_week);
    setStartTime(parseDbTime(entry.start_time));
    setEndTime(parseDbTime(entry.end_time));
    setActivePicker(null);
    setLocation(entry.location ?? '');
    setColor((entry.color as TimetableEntryColor) ?? 'blue');
    setFormError(null);
    setShowForm(true);
  }

  function handlePickerChange(target: 'start' | 'end', date: Date | undefined) {
    // Android's dialog dismisses itself on pick; iOS' inline spinner
    // stays open (same handling as create-event.tsx).
    setActivePicker(Platform.OS === 'ios' ? activePicker : null);
    if (!date) return;
    if (target === 'start') {
      setStartTime(date);
    } else {
      setEndTime(date);
    }
  }

  async function handleSave() {
    if (!courseName.trim()) {
      setFormError('Give the class a name');
      return;
    }
    if (toTimeString(endTime) <= toTimeString(startTime)) {
      setFormError('End time must be after the start time');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    const input = {
      course_name: courseName,
      day_of_week: formDay,
      start_time: toTimeString(startTime),
      end_time: toTimeString(endTime),
      location,
      color,
    };
    const { error: saveError } = editingId ? await update(editingId, input) : await add(input);
    setIsSaving(false);
    if (saveError) {
      setFormError(saveError.message);
      return;
    }
    setSelectedDay(formDay);
    resetForm();
    setShowForm(false);
  }

  const header = (
    <View style={styles.headerContent}>
      <View style={styles.dayTabs}>
        {WEEKDAY_LABELS.map((label, day) => {
          const selected = day === selectedDay;
          return (
            <Pressable
              key={label}
              onPress={() => setSelectedDay(day)}
              style={[
                styles.dayTab,
                { backgroundColor: selected ? theme.accent : theme.surface, borderColor: theme.border },
              ]}>
              <ThemedText type="smallBold" style={selected ? { color: theme.accentText } : undefined}>
                {label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {showForm ? (
        <View style={styles.form}>
          <TextField label="Course name" value={courseName} onChangeText={setCourseName} maxLength={80} />

          <View style={styles.formSection}>
            <ThemedText type="small" themeColor="textSecondary">
              Day
            </ThemedText>
            <View style={styles.dayTabs}>
              {WEEKDAY_LABELS.map((label, day) => {
                const selected = day === formDay;
                return (
                  <Pressable
                    key={label}
                    onPress={() => setFormDay(day)}
                    style={[
                      styles.dayTab,
                      { backgroundColor: selected ? theme.accent : theme.surface, borderColor: theme.border },
                    ]}>
                    <ThemedText type="smallBold" style={selected ? { color: theme.accentText } : undefined}>
                      {label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.timeRow}>
            <View style={styles.formField}>
              <ThemedText type="small" themeColor="textSecondary">
                Starts
              </ThemedText>
              <Pressable
                onPress={() => setActivePicker(activePicker === 'start' ? null : 'start')}
                style={[styles.timeButton, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Ionicons name="time-outline" size={16} color={theme.text} />
                <ThemedText type="default">{toTimeString(startTime)}</ThemedText>
              </Pressable>
            </View>
            <View style={styles.formField}>
              <ThemedText type="small" themeColor="textSecondary">
                Ends
              </ThemedText>
              <Pressable
                onPress={() => setActivePicker(activePicker === 'end' ? null : 'end')}
                style={[styles.timeButton, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Ionicons name="time-outline" size={16} color={theme.text} />
                <ThemedText type="default">{toTimeString(endTime)}</ThemedText>
              </Pressable>
            </View>
          </View>
          {activePicker ? (
            <DateTimePicker
              value={activePicker === 'start' ? startTime : endTime}
              mode="time"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(_event, date) => handlePickerChange(activePicker, date)}
            />
          ) : null}

          <TextField label="Location (optional)" value={location} onChangeText={setLocation} maxLength={80} />

          <View style={styles.formSection}>
            <ThemedText type="small" themeColor="textSecondary">
              Color
            </ThemedText>
            <View style={styles.colorRow}>
              {TIMETABLE_COLORS.map((option) => {
                const selected = color === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setColor(option.value)}
                    accessibilityLabel={`Color ${option.value}`}
                    style={[
                      styles.colorDot,
                      { backgroundColor: option.hex },
                      selected && { borderColor: theme.text },
                    ]}>
                    {selected ? <Ionicons name="checkmark" size={14} color="#ffffff" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {formError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {formError}
            </ThemedText>
          ) : null}

          <View style={styles.formActions}>
            <View style={styles.formField}>
              <Button
                label={editingId ? 'Save changes' : 'Add class'}
                onPress={handleSave}
                loading={isSaving}
                disabled={!courseName.trim()}
              />
            </View>
            <View style={styles.formField}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => {
                  resetForm();
                  setShowForm(false);
                }}
              />
            </View>
          </View>
        </View>
      ) : (
        <Button
          label="Add a class"
          onPress={() => {
            resetForm();
            setShowForm(true);
          }}
        />
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">Timetable</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={dayEntries}
          keyExtractor={(entry) => entry.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error ? 'Couldn’t load your timetable.' : `No classes on ${WEEKDAY_LABELS[selectedDay]} yet.`}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => startEdit(item)} style={[styles.row, { backgroundColor: theme.surface }]}>
              <View style={[styles.entryDot, { backgroundColor: timetableColorHex(item.color) }]} />
              <View style={styles.rowBody}>
                <ThemedText type="default" numberOfLines={1}>
                  {item.course_name}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {displayTime(item.start_time)} – {displayTime(item.end_time)}
                  {item.location ? ` · ${item.location}` : ''}
                </ThemedText>
              </View>
              <Pressable onPress={() => remove(item.id)} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
              </Pressable>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
        />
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
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
  },
  headerContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  dayTabs: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  dayTab: {
    flex: 1,
    alignItems: 'center',
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingVertical: Spacing.two,
  },
  form: {
    gap: Spacing.three,
  },
  formSection: {
    gap: Spacing.two,
  },
  formField: {
    flex: 1,
    gap: Spacing.two,
  },
  timeRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  timeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  colorRow: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  formActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  entryDot: {
    width: 12,
    height: 12,
    borderRadius: Radius.pill,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  emptyState: {
    paddingHorizontal: Spacing.five,
    paddingTop: Spacing.six,
    alignItems: 'center',
  },
});
