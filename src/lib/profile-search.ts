import { supabase } from '@/lib/supabase';

export function searchProfiles(query: string) {
  return supabase
    .from('profiles_search')
    .select('*')
    .ilike('full_name', `%${query}%`)
    .order('full_name')
    .limit(30);
}
