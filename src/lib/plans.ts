/**
 * Plan rules, for display only (locks and badges on the game options).
 * The server is the authority: supabase/migrations/20261214150000_games_lobby.sql
 * (private.required_tier, private.max_players). Keep both in sync.
 */
import type { AdminRole, ChallengeFrequency, GameDuration, GameMode, PlanTier } from '@/types/database';

export const GAME_MODES: readonly GameMode[] = ['chill', 'party', 'move', 'sneaky', 'duel', 'extreme', 'couple'];
export const INTENSITIES: readonly (1 | 2 | 3)[] = [1, 2, 3];
export const DURATIONS: readonly GameDuration[] = ['1h', '2h', '3h', 'full_day', 'weekend'];
export const FREQUENCIES: readonly ChallengeFrequency[] = ['5_10', '0_30', '30_60', 'admin'];
export const ADMIN_ROLES: readonly AdminRole[] = ['plays', 'plays_and_sends', 'controls'];

export type GameOptions = {
  mode: GameMode;
  intensity: 1 | 2 | 3;
  duration: GameDuration;
  frequency: ChallengeFrequency;
  adminRole: AdminRole;
};

export const DEFAULT_OPTIONS: GameOptions = {
  mode: 'chill',
  intensity: 1,
  duration: '1h',
  frequency: '0_30',
  adminRole: 'plays',
};

/**
 * Options already in the menus whose content comes in a later milestone (shown with a
 * "coming soon" note so a test game is not left waiting for dares). Empty these sets as
 * milestones 5 (dares for every mode) and 6 (the admin sends dares) land.
 */
export const COMING_SOON = {
  /**
   * Every mode has dares (milestone 5). Duel still plays like a dare with another
   * player: both players notified and the winner scoring arrive in milestone 6.
   */
  modes: new Set<GameMode>(['duel']),
  /** The admin sending dares themselves (milestone 6). */
  frequencies: new Set<ChallengeFrequency>(['admin']),
  roles: new Set<AdminRole>(['plays_and_sends', 'controls']),
};

/** Notes for the chosen options that are not ready yet (i18n keys under create.soon). */
export function comingSoonNotes(options: GameOptions): ('mode' | 'frequency' | 'role')[] {
  const notes: ('mode' | 'frequency' | 'role')[] = [];
  if (COMING_SOON.modes.has(options.mode)) notes.push('mode');
  if (COMING_SOON.frequencies.has(options.frequency)) notes.push('frequency');
  if (COMING_SOON.roles.has(options.adminRole)) notes.push('role');
  return notes;
}

const RANK: Record<PlanTier, number> = { free: 0, standard: 1, premium: 2 };

export function isTierEnough(required: PlanTier, tier: PlanTier): boolean {
  return RANK[tier] >= RANK[required];
}

/** Lowest plan for one option on its own (for the badge next to it). */
export function tierForMode(mode: GameMode): PlanTier {
  if (mode === 'extreme' || mode === 'couple') return 'premium';
  return mode === 'chill' ? 'free' : 'standard';
}
export function tierForIntensity(intensity: number): PlanTier {
  return intensity > 1 ? 'standard' : 'free';
}
export function tierForDuration(duration: GameDuration): PlanTier {
  if (duration === 'full_day' || duration === 'weekend') return 'premium';
  return duration === '1h' ? 'free' : 'standard';
}
export function tierForFrequency(frequency: ChallengeFrequency): PlanTier {
  return frequency === 'admin' ? 'premium' : 'free';
}
export function tierForRole(role: AdminRole): PlanTier {
  return role === 'controls' ? 'premium' : 'free';
}

/** Lowest plan for a whole set of options (same rule as private.required_tier). */
export function requiredTier(options: GameOptions): PlanTier {
  const tiers = [
    tierForMode(options.mode),
    tierForIntensity(options.intensity),
    tierForDuration(options.duration),
    tierForFrequency(options.frequency),
    tierForRole(options.adminRole),
  ];
  return tiers.reduce<PlanTier>((max, t) => (RANK[t] > RANK[max] ? t : max), 'free');
}

/** Participants allowed, the admin included (same rule as private.max_players). */
export function maxPlayers(tier: PlanTier, mode: GameMode): number {
  if (mode === 'couple') return 2;
  return tier === 'free' ? 4 : 10;
}

/** Couple mode is for exactly two players: the admin has to play. */
export function isRoleAllowedForMode(role: AdminRole, mode: GameMode): boolean {
  return !(mode === 'couple' && role === 'controls');
}
