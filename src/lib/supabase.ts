import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';

import { largeSecureStore } from '@/lib/large-secure-store';
import type { Database } from '@/types/database';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Check .env.local.'
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: largeSecureStore,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Currently unused by any screen — domain-gated signup was disabled in
// migration 0003 in favor of open signup + a required school field.
// Kept here (and the matching app_config row/trigger function kept in
// the database) in case per-campus domain verification gets
// reintroduced later.
export const UNIVERSITY_EMAIL_DOMAIN = process.env.EXPO_PUBLIC_UNIVERSITY_EMAIL_DOMAIN ?? '';
