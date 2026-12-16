/**
 * Design tokens — the single source of truth for colors, spacing and type.
 *
 * Buzzdare is played at parties, at night: a deep ultraviolet "blacklight" background
 * with fluorescent inks. Yellow is the buzzer (every main action), pink its edge, like
 * the app icon. Each game mode has its own fluorescent color, used wherever the mode shows.
 */
import type { GameMode } from '@/types/database';

export const colors = {
  /** UV night: the page. */
  background: '#170B33',
  /** Plum: panels, list rows. */
  surface: '#22124A',
  /** Grape: raised controls (secondary buttons, inputs). */
  surfaceRaised: '#2E1A60',
  border: '#3B2670',
  borderStrong: '#5A43A0',

  /** Paper white, a touch warm. */
  text: '#FFF6E6',
  textMuted: '#C9BEEA',
  textSubtle: '#9387C2',

  /** Buzzer yellow: primary actions, highlights. */
  primary: '#FFD21E',
  primaryPressed: '#F2C200',
  onPrimary: '#170B33',

  /** Dare pink: the buzzer's edge, accents. */
  accent: '#FF3D9A',

  success: '#3EE6A8',
  danger: '#FF5470',
  dangerSurface: '#3D1236',
  infoSurface: '#2A1A63',

  /** Deep ink: hard edges under buttons and cards, text on light fills. */
  ink: '#0E0621',
  /** The dare card: printed paper. */
  paper: '#FFF6E6',
  onPaper: '#170B33',
  /** Red that stays readable on paper (the last 10 seconds). */
  dangerOnPaper: '#C8102E',

  /** Fallback avatar: black circle with the first letter (spec 3). */
  avatarFallback: '#000000',
  avatarRing: '#4A3587',
} as const;

/** One fluorescent color per mode (cards, chips, the buzz screen). Dark ink text sits on all of them. */
export const modeColors: Record<GameMode, string> = {
  chill: '#6EF0C2',
  party: '#FFD21E',
  move: '#FF8A3D',
  sneaky: '#5CC8FF',
  duel: '#FF6A5C',
  extreme: '#FF3D9A',
  couple: '#C4A1FF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** Radii follow the hierarchy: chips are pills, controls 16-18, big panels and cards 28. */
export const radius = {
  sm: 12,
  md: 18,
  lg: 28,
  pill: 999,
} as const;

/** Bricolage Grotesque for everything: ExtraBold for display, Bold for headings and buttons. */
export const fonts = {
  regular: 'BricolageGrotesque_400Regular',
  medium: 'BricolageGrotesque_500Medium',
  semi: 'BricolageGrotesque_600SemiBold',
  bold: 'BricolageGrotesque_700Bold',
  black: 'BricolageGrotesque_800ExtraBold',
  /** Older names, kept for the screens that use them. */
  display: 'BricolageGrotesque_800ExtraBold',
  displaySemi: 'BricolageGrotesque_700Bold',
  displayMedium: 'BricolageGrotesque_600SemiBold',
} as const;

export const typography = {
  hero: { fontFamily: fonts.black, fontSize: 46, lineHeight: 48, letterSpacing: -1 },
  title: { fontFamily: fonts.black, fontSize: 32, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 27, letterSpacing: -0.2 },
  button: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.semi, fontSize: 15, lineHeight: 20 },
} as const;

/** Minimum touch target: big buttons for one-hand use at a party. */
export const touch = {
  buttonHeight: 58,
  buttonHeightCompact: 46,
  /** The hard edge under buttons (the "buzzer" depth); pressing sinks the face into it. */
  buttonDepth: 5,
  inputHeight: 56,
} as const;
