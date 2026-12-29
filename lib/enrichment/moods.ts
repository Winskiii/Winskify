// Client-safe genre -> mood classification engine for Winskify Mood Swing Analytics.
import type { MoodCategory } from '@/lib/types/spotify-dto';

export interface MoodMeta {
  id: MoodCategory;
  label: string;
  shortLabel: string;
  color: string;
  description: string;
}

export const MOOD_ORDER: readonly MoodCategory[] = [
  'energetic',
  'introspective',
  'soulful',
  'driven',
  'raw',
  'cinematic',
];

export const MOOD_META: Record<MoodCategory, MoodMeta> = {
  energetic: {
    id: 'energetic',
    label: 'Energetic & Upbeat',
    shortLabel: 'Energetic',
    color: '#d97706', // Rich Amber (AA contrast on light & with white text)
    description: 'Pop, K-Pop, Dance, Electronic, Funk & upbeat rhythms',
  },
  introspective: {
    id: 'introspective',
    label: 'Introspective & Chill',
    shortLabel: 'Chill',
    color: '#2563eb', // Crisp Cobalt Blue
    description: 'Indie, Alternative, Singer-Songwriter, Folk, Acoustic & Pop Ballads',
  },
  soulful: {
    id: 'soulful',
    label: 'Soulful & Smooth',
    shortLabel: 'Soulful',
    color: '#7c3aed', // Deep Violet
    description: 'R&B/Soul, Jazz, Blues, Neo-Soul & warm grooves',
  },
  driven: {
    id: 'driven',
    label: 'Driven & Bold',
    shortLabel: 'Driven',
    color: '#ea580c', // Signal Burnt Orange
    description: 'Hip-Hop/Rap, Trap, Afrobeats & high-confidence beats',
  },
  raw: {
    id: 'raw',
    label: 'Raw & Intense',
    shortLabel: 'Raw',
    color: '#dc2626', // Crisp Crimson
    description: 'Rock, Punk, Metal, Grunge & guitar-driven energy',
  },
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic & Focus',
    shortLabel: 'Focus',
    color: '#0d9488', // Precision Teal
    description: 'Soundtrack, Classical, Instrumental, Ambient & World',
  },
};

const MOOD_RULES: ReadonlyArray<{ mood: MoodCategory; pattern: RegExp }> = [
  {
    mood: 'raw',
    pattern:
      /\b(rock|metal|punk|grunge|hardcore|emo|shoegaze|post-punk|britpop|garage|psychedelic)\b/i,
  },
  {
    mood: 'driven',
    pattern: /\b(hip-hop|hip hop|rap|trap|drill|grime|boom bap|afrobeat|urban)\b/i,
  },
  {
    mood: 'soulful',
    pattern: /\b(r&b|rnb|soul|jazz|blues|bossa|motown|gospel|quiet storm|lounge)\b/i,
  },
  {
    mood: 'cinematic',
    pattern:
      /\b(classical|soundtrack|score|anime|orchestral|instrumental|ambient|new age|piano|world)\b/i,
  },
  {
    mood: 'introspective',
    pattern:
      /\b(indie|alternative|singer\/songwriter|singer-songwriter|folk|acoustic|lo-fi|lofi|dream|bedroom|ballad|indo|mandopop|cantopop|country|americana)\b/i,
  },
  {
    mood: 'energetic',
    pattern:
      /\b(pop|k-pop|kpop|j-pop|jpop|dance|electronic|edm|house|techno|disco|funk|synth|club|latin|reggaeton|hyperpop)\b/i,
  },
];

export function classifyGenreMood(genre: string | null | undefined): MoodCategory {
  if (!genre) return 'introspective';
  const normalized = genre.trim();
  if (!normalized) return 'introspective';

  for (const rule of MOOD_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.mood;
    }
  }
  return 'introspective';
}

export function formatGenreLabel(genre: string): string {
  const cleaned = genre.trim();
  if (!cleaned) return 'Unclassified';
  if (/^r&b/i.test(cleaned)) return cleaned.replace(/^r&b/i, 'R&B');
  if (/^k-?pop$/i.test(cleaned)) return 'K-Pop';
  if (/^j-?pop$/i.test(cleaned)) return 'J-Pop';
  if (/^edm$/i.test(cleaned)) return 'EDM';
  return cleaned
    .split(/\s+/)
    .map((word) => (word.length > 0 ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(' ');
}
