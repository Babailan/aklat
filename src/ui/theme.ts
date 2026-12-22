import type { TextStyle } from 'react-native';

import type { HighlightColor } from '../data/schema';
import type { FontKey, PageStyle } from '../engines/bridge';

export const colors = {
  background: '#09090B',
  card: '#111113',
  border: '#27272A',
  muted: '#27272A',
  text: '#FAFAFA',
  textMuted: '#A1A1AA',
  primary: '#FAFAFA',
  onPrimary: '#18181B',
  destructive: '#EF4444',
  destructiveButton: '#DC2626',
  scrim: 'rgba(0,0,0,0.6)',
};

export const highlightColors: Record<HighlightColor, string> = {
  yellow: '#FACC15',
  green: '#4ADE80',
  blue: '#60A5FA',
  pink: '#F472B6',
};

const geist = 'Geist_400Regular';
const medium = 'Geist_500Medium';
const semibold = 'Geist_600SemiBold';

export const type = {
  display: { fontFamily: semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, color: colors.text },
  heading: { fontFamily: semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.text },
  title: { fontFamily: medium, fontSize: 15, lineHeight: 20, color: colors.text },
  body: { fontFamily: geist, fontSize: 14, lineHeight: 20, color: colors.text },
  label: { fontFamily: medium, fontSize: 14, lineHeight: 20, color: colors.text },
  caption: { fontFamily: geist, fontSize: 12, lineHeight: 16, color: colors.textMuted },
} satisfies Record<string, TextStyle>;

export type ThemeKey = 'dark' | 'black' | 'sepia' | 'light';
export type ReaderSettings = {
  theme: ThemeKey;
  font: FontKey;
  fontSize: number;
  spacing: 'compact' | 'normal' | 'relaxed';
  flow: PageStyle['flow'];
};

export const defaultSettings: ReaderSettings = {
  theme: 'dark',
  font: 'literata',
  fontSize: 18,
  spacing: 'normal',
  flow: 'paginated',
};

type PageColors = Pick<PageStyle, 'background' | 'text' | 'link' | 'dark' | 'publisherColors'>;
export const pageThemes: Record<ThemeKey, PageColors & { label: string }> = {
  dark: { label: 'Dark', background: '#0C0C0E', text: '#D4D4D8', link: '#93C5FD', dark: true, publisherColors: false },
  black: { label: 'Black', background: '#000000', text: '#A1A1AA', link: '#93C5FD', dark: true, publisherColors: false },
  sepia: { label: 'Sepia', background: '#F3E9D2', text: '#3B2F22', link: '#8A4B14', dark: false, publisherColors: false },
  light: { label: 'Light', background: '#FFFFFF', text: '#18181B', link: '#1D4ED8', dark: false, publisherColors: true },
};

export const pageFonts: { key: FontKey; label: string; family: string }[] = [
  { key: 'literata', label: 'Literata', family: 'Literata_400Regular' },
  { key: 'lora', label: 'Lora', family: 'Lora_400Regular' },
  { key: 'merriweather', label: 'Merriweather', family: 'Merriweather_400Regular' },
  { key: 'geist', label: 'Geist', family: geist },
];

const lineHeights = { compact: 1.4, normal: 1.6, relaxed: 1.85 };

export const toPageStyle = ({ theme, font, fontSize, spacing, flow }: ReaderSettings): PageStyle => {
  const { label, ...page } = pageThemes[theme];
  return { ...page, font, fontSize, flow, lineHeight: lineHeights[spacing] };
};
