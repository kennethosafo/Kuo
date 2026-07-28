import type { PostCategory } from '@/types/database';

export interface CategoryMeta {
  value: PostCategory;
  label: string;
  placeholder: string;
  forcesAnonymous: boolean;
}

// Single source of truth for the category system — composer chips,
// placeholder copy, forced-anonymity behavior, and feed filter tabs
// all read from this list rather than hardcoding values separately.
export const POST_CATEGORIES: CategoryMeta[] = [
  {
    value: 'general',
    label: 'General',
    placeholder: "What's happening on campus?",
    forcesAnonymous: false,
  },
  {
    value: 'lost_and_found',
    label: 'Lost & Found',
    placeholder: 'Lost something? Found something? Describe it...',
    forcesAnonymous: false,
  },
  {
    value: 'confession',
    label: 'Confession',
    placeholder: 'Share anonymously...',
    forcesAnonymous: true,
  },
  {
    value: 'hot_take',
    label: 'Hot Take',
    placeholder: "What's your unpopular opinion...",
    forcesAnonymous: false,
  },
  {
    value: 'anonymous_advice',
    label: 'Advice',
    placeholder: 'Ask for advice, anonymously...',
    forcesAnonymous: true,
  },
];

export function getCategoryMeta(category: PostCategory): CategoryMeta {
  return POST_CATEGORIES.find((c) => c.value === category) ?? POST_CATEGORIES[0];
}
