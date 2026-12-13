/**
 * Accessible, high-contrast theme designed for older and vision-impaired users.
 * Targets WCAG AAA contrast ratios, large typography, and generous touch targets.
 */
export const Colors = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  border: '#CBD5E1',
  borderStrong: '#475569',

  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#475569',
  textOnDark: '#FFFFFF',

  primary: '#1D4ED8',
  primaryLight: '#DBEAFE',
  primaryBorder: '#1E40AF',

  taken: '#047857',
  takenLight: '#D1FAE5',
  takenBorder: '#065F46',

  snooze: '#B45309',
  snoozeLight: '#FEF3C7',
  snoozeBorder: '#92400E',

  skipped: '#334155',
  skippedLight: '#E2E8F0',
  skippedBorder: '#1E293B',

  danger: '#B91C1C',
  dangerLight: '#FEE2E2',
  dangerBorder: '#991B1B',

  offlineBg: '#ECFDF5',
  offlineText: '#065F46',
  offlineBorder: '#059669',
} as const;

export const Typography = {
  pageTitle: 28,
  sectionTitle: 22,
  cardTitle: 21,
  bodyLarge: 18,
  body: 17,
  caption: 15,
  statValue: 34,
} as const;

export const Spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  touchTargetMin: 56,
  actionButtonHeight: 62,
  borderRadius: 14,
} as const;
