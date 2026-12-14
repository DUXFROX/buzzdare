/**
 * Design tokens — the single source of truth for colors, spacing and type.
 * Buzzdare is dark-first: it is played at parties, often at night.
 */

export const colors = {
  background: '#0B0B12',
  surface: '#16161F',
  surfaceRaised: '#20202C',
  border: '#2C2C3B',
  borderStrong: '#45455A',

  text: '#F5F5F7',
  textMuted: '#A9A9BC',
  textSubtle: '#6F6F85',

  /** "Buzz" yellow: primary actions, highlights. */
  primary: '#FFD60A',
  primaryPressed: '#E6C000',
  onPrimary: '#121212',

  /** "Dare" pink: accents, playful details. */
  accent: '#FF2E93',

  success: '#2ED47A',
  danger: '#FF5A5F',
  dangerSurface: '#3A1518',
  infoSurface: '#14243A',

  /** Fallback avatar: black circle with the first letter (spec 3). */
  avatarFallback: '#000000',
  avatarRing: '#3A3A4C',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  pill: 999,
} as const;

/** Fredoka (rounded, playful) for display text and buttons; system font for body text. */
export const fonts = {
  display: 'Fredoka_700Bold',
  displaySemi: 'Fredoka_600SemiBold',
  displayMedium: 'Fredoka_500Medium',
} as const;

export const typography = {
  hero: { fontFamily: fonts.display, fontSize: 46, lineHeight: 52 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 22, lineHeight: 28 },
  button: { fontFamily: fonts.displaySemi, fontSize: 19, lineHeight: 24 },
  body: { fontSize: 17, lineHeight: 24 },
  small: { fontSize: 15, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18 },
} as const;

/** Minimum touch target: big buttons for one-hand use at a party. */
export const touch = {
  buttonHeight: 60,
  buttonHeightCompact: 48,
  inputHeight: 56,
} as const;
