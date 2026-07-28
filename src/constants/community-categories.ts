import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { CommunityCategory } from '@/types/database';

export interface CommunityCategoryMeta {
  value: CommunityCategory;
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
}

// Single source of truth for Kuo categories — the category picker
// (create/edit) and the Discover filter chips both read from this
// list rather than hardcoding values separately, same pattern as
// POST_CATEGORIES.
export const COMMUNITY_CATEGORIES: CommunityCategoryMeta[] = [
  { value: 'academics', label: 'Academics', icon: 'school-outline' },
  { value: 'arts_and_culture', label: 'Arts & Culture', icon: 'color-palette-outline' },
  { value: 'sports_and_fitness', label: 'Sports & Fitness', icon: 'basketball-outline' },
  { value: 'tech_and_gaming', label: 'Tech & Gaming', icon: 'game-controller-outline' },
  { value: 'business_and_career', label: 'Business & Career', icon: 'briefcase-outline' },
  { value: 'social_and_hangout', label: 'Social & Hangout', icon: 'people-outline' },
  { value: 'faith_and_spirituality', label: 'Faith & Spirituality', icon: 'sparkles-outline' },
  { value: 'hall_and_hostel', label: 'Hall & Hostel', icon: 'home-outline' },
  { value: 'volunteering_and_causes', label: 'Volunteering & Causes', icon: 'heart-outline' },
  { value: 'other', label: 'Other', icon: 'ellipsis-horizontal-outline' },
];

export function getCommunityCategoryMeta(category: CommunityCategory | null): CommunityCategoryMeta | null {
  if (!category) return null;
  return COMMUNITY_CATEGORIES.find((c) => c.value === category) ?? null;
}
