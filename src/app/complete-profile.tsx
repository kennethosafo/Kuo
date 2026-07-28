import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { SchoolPicker } from '@/components/ui/school-picker';
import { TextField } from '@/components/ui/text-field';
import { YearLevelPicker } from '@/components/ui/year-level-picker';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export default function CompleteProfileScreen() {
  const theme = useTheme();
  const { session, refreshProfile, signOut } = useAuth();
  const [fullName, setFullName] = useState('');
  const [yearLevel, setYearLevel] = useState<string | null>(null);
  const [school, setSchool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSave() {
    if (!session) return;
    setError(null);

    if (!fullName.trim() || !yearLevel || !school) {
      setError('Add your name, year/level, and school to continue');
      return;
    }

    setIsSubmitting(true);
    const { error: insertError } = await supabase.from('profiles').insert({
      id: session.user.id,
      full_name: fullName.trim(),
      year_level: yearLevel,
      school,
    });
    setIsSubmitting(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    await refreshProfile();
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <ThemedText type="title">Set up your profile</ThemedText>
            <ThemedText type="default" themeColor="textSecondary">
              This is how you&apos;ll show up on non-anonymous Kasa
            </ThemedText>
          </View>

          <View style={styles.form}>
            <TextField
              label="Full name"
              placeholder="Ama Serwaa"
              value={fullName}
              onChangeText={setFullName}
              returnKeyType="done"
            />

            <View style={styles.chipSection}>
              <ThemedText type="small" themeColor="textSecondary">
                Year / level
              </ThemedText>
              <YearLevelPicker value={yearLevel} onChange={setYearLevel} />
            </View>

            <View style={styles.chipSection}>
              <ThemedText type="small" themeColor="textSecondary">
                School
              </ThemedText>
              <SchoolPicker value={school} onChange={setSchool} />
            </View>

            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}

            <Button label="Continue" onPress={handleSave} loading={isSubmitting} />

            <Pressable onPress={signOut} style={styles.logOutRow}>
              <Ionicons name="log-out-outline" size={18} color={theme.danger} />
              <ThemedText type="default" themeColor="danger">
                Log out
              </ThemedText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    gap: Spacing.five,
  },
  header: {
    gap: Spacing.two,
  },
  form: {
    gap: Spacing.three,
  },
  chipSection: {
    gap: Spacing.two,
  },
  logOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
});
