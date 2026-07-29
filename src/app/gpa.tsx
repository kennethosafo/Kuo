import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useGpaCourses } from '@/hooks/use-gpa-courses';
import { useTheme } from '@/hooks/use-theme';
import { computeCwa, computeGpa4, GPA4_LETTERS, type Gpa4Letter } from '@/lib/gpa';
import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import type { GpaCourse, GradingSystem } from '@/types/database';

// One list row is either a semester header or a course — flattened
// sections so a plain FlatList can render the grouping.
type ListItem = { kind: 'header'; semester: string } | { kind: 'course'; course: GpaCourse };

export default function GpaScreen() {
  const theme = useTheme();
  const { session, profile, refreshProfile } = useAuth();
  const { courses, isLoading, error, add, update, remove } = useGpaCourses();

  const [system, setSystem] = useState<GradingSystem>(
    profile?.grading_system === 'cwa' ? 'cwa' : 'gpa4'
  );
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('');
  const [semester, setSemester] = useState('Semester 1');
  const [letter, setLetter] = useState<Gpa4Letter>('A');
  const [score, setScore] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const summary = system === 'gpa4' ? computeGpa4(courses) : computeCwa(courses);

  // The toggle saves immediately (same pattern as hidden-categories):
  // this is a one-value preference, not a form with a submit action.
  async function selectSystem(next: GradingSystem) {
    setSystem(next);
    if (!session) return;
    const { error: saveError } = await supabase
      .from('profiles')
      .update({ grading_system: next })
      .eq('id', session.user.id);
    if (!saveError) await refreshProfile();
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setCredits('');
    setSemester('Semester 1');
    setLetter('A');
    setScore('');
    setFormError(null);
  }

  function startEdit(course: GpaCourse) {
    setEditingId(course.id);
    setName(course.name);
    setCredits(String(course.credit_hours));
    setSemester(course.semester);
    if ((GPA4_LETTERS as readonly string[]).includes(course.grade)) setLetter(course.grade as Gpa4Letter);
    setScore(course.grade);
    setFormError(null);
    setShowForm(true);
  }

  async function handleSave() {
    const parsedCredits = Number(credits);
    if (!name.trim()) {
      setFormError('Give the course a name');
      return;
    }
    if (!Number.isFinite(parsedCredits) || parsedCredits <= 0 || parsedCredits > 30) {
      setFormError('Credit hours must be more than 0 and at most 30');
      return;
    }
    if (system === 'cwa') {
      const parsedScore = Number(score.trim());
      if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        setFormError('Score must be between 0 and 100');
        return;
      }
    }

    setIsSaving(true);
    setFormError(null);
    const input = {
      name,
      credit_hours: parsedCredits,
      grade: system === 'gpa4' ? letter : score.trim(),
      semester,
    };
    const { error: saveError } = editingId ? await update(editingId, input) : await add(input);
    setIsSaving(false);
    if (saveError) {
      setFormError(saveError.message);
      return;
    }
    resetForm();
    setShowForm(false);
  }

  // Semester headers follow the summary's first-seen ordering, but the
  // list itself shows EVERY stored course (the summary silently skips
  // grades that don't parse under the active system — those rows still
  // need to be visible so the user can fix or delete them).
  const semesterOrder: string[] = [];
  for (const course of courses) {
    if (!semesterOrder.includes(course.semester)) semesterOrder.push(course.semester);
  }
  const listData: ListItem[] = semesterOrder.flatMap((sem) => [
    { kind: 'header' as const, semester: sem },
    ...courses.filter((c) => c.semester === sem).map((course) => ({ kind: 'course' as const, course })),
  ]);

  const header = (
    <View style={styles.headerContent}>
      <View style={[styles.toggle, { backgroundColor: theme.surface }]}>
        {(
          [
            { value: 'gpa4', label: 'GPA (4.0)' },
            { value: 'cwa', label: 'CWA (0–100)' },
          ] as { value: GradingSystem; label: string }[]
        ).map((option) => {
          const selected = system === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => selectSystem(option.value)}
              style={[styles.toggleOption, selected && { backgroundColor: theme.accent }]}>
              <ThemedText type="smallBold" style={selected ? { color: theme.accentText } : undefined}>
                {option.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.resultCard, { backgroundColor: theme.surface }]}>
        <ThemedText type="title" style={styles.resultValue}>
          {summary.cumulative === null ? '—' : summary.cumulative.toFixed(2)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {system === 'gpa4' ? 'Cumulative GPA' : 'Cumulative CWA'} · {summary.totalCredits} credits
        </ThemedText>
        {summary.semesters.map((sem) => (
          <View key={sem.semester} style={styles.semesterLine}>
            <ThemedText type="default">{sem.semester}</ThemedText>
            <ThemedText type="smallBold" themeColor="accentStrong">
              {sem.value === null ? '—' : sem.value.toFixed(2)}
            </ThemedText>
          </View>
        ))}
      </View>

      {showForm ? (
        <View style={styles.form}>
          <TextField label="Course name" value={name} onChangeText={setName} maxLength={80} />
          <View style={styles.formRow}>
            <View style={styles.formField}>
              <TextField
                label="Credit hours"
                value={credits}
                onChangeText={setCredits}
                keyboardType="decimal-pad"
              />
            </View>
            <View style={styles.formField}>
              <TextField label="Semester" value={semester} onChangeText={setSemester} maxLength={40} />
            </View>
          </View>

          {system === 'gpa4' ? (
            <View style={styles.gradeSection}>
              <ThemedText type="small" themeColor="textSecondary">
                Grade
              </ThemedText>
              <View style={styles.chipRow}>
                {GPA4_LETTERS.map((option) => {
                  const selected = letter === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setLetter(option)}
                      style={[
                        styles.chip,
                        { backgroundColor: selected ? theme.accent : theme.surface, borderColor: theme.border },
                      ]}>
                      <ThemedText type="smallBold" style={selected ? { color: theme.accentText } : undefined}>
                        {option}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            <TextField
              label="Score (0–100)"
              value={score}
              onChangeText={setScore}
              keyboardType="decimal-pad"
              maxLength={5}
            />
          )}

          {formError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {formError}
            </ThemedText>
          ) : null}

          <View style={styles.formActions}>
            <View style={styles.formField}>
              <Button
                label={editingId ? 'Save changes' : 'Add course'}
                onPress={handleSave}
                loading={isSaving}
                disabled={!name.trim()}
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
        <Button label="Add a course" onPress={() => setShowForm(true)} />
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => safeBack('/(tabs)/profile')} hitSlop={8}>
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <ThemedText type="heading">GPA calculator</ThemedText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <ActivityIndicator color={theme.accent} style={styles.loading} />
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => (item.kind === 'header' ? `header-${item.semester}` : item.course.id)}
          ListHeaderComponent={header}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <ThemedText type="default" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                {error ? 'Couldn’t load your courses.' : 'Add your courses and grades to see your standing.'}
              </ThemedText>
            </View>
          }
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.semesterHeader}>
                {item.semester}
              </ThemedText>
            ) : (
              <Pressable
                onPress={() => startEdit(item.course)}
                style={[styles.row, { backgroundColor: theme.surface }]}>
                <View style={styles.rowBody}>
                  <ThemedText type="default" numberOfLines={1}>
                    {item.course.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.course.credit_hours} credits · {item.course.grade}
                  </ThemedText>
                </View>
                <Pressable onPress={() => remove(item.course.id)} hitSlop={8}>
                  <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
                </Pressable>
              </Pressable>
            )
          }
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
  toggle: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: Spacing.one,
  },
  toggleOption: {
    flex: 1,
    alignItems: 'center',
    borderRadius: Radius.pill,
    paddingVertical: Spacing.two,
  },
  resultCard: {
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  resultValue: {
    textAlign: 'center',
  },
  semesterLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  form: {
    gap: Spacing.three,
  },
  formRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  formField: {
    flex: 1,
  },
  gradeSection: {
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  formActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  semesterHeader: {
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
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
