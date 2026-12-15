import {
  comingSoonNotes,
  cooldownApplies,
  DEFAULT_OPTIONS,
  isRoleAllowedForMode,
  isTierEnough,
  maxPlayers,
  requiredTier,
} from '../plans';

describe('plans (mirror of private.required_tier / private.max_players)', () => {
  it('the default options fit the free plan', () => {
    expect(requiredTier(DEFAULT_OPTIONS)).toBe('free');
  });

  it('Standard unlocks Party/Move/Sneaky/Duel, intensity 2-3 and 2-3 hours', () => {
    expect(requiredTier({ ...DEFAULT_OPTIONS, mode: 'party' })).toBe('standard');
    expect(requiredTier({ ...DEFAULT_OPTIONS, mode: 'duel' })).toBe('standard');
    expect(requiredTier({ ...DEFAULT_OPTIONS, intensity: 3 })).toBe('standard');
    expect(requiredTier({ ...DEFAULT_OPTIONS, duration: '3h' })).toBe('standard');
  });

  it('Premium unlocks Extreme, Couple, full day, weekend, "I decide" and "I run the game"', () => {
    expect(requiredTier({ ...DEFAULT_OPTIONS, mode: 'extreme' })).toBe('premium');
    expect(requiredTier({ ...DEFAULT_OPTIONS, mode: 'couple' })).toBe('premium');
    expect(requiredTier({ ...DEFAULT_OPTIONS, duration: 'weekend' })).toBe('premium');
    expect(requiredTier({ ...DEFAULT_OPTIONS, frequency: 'admin' })).toBe('premium');
    expect(requiredTier({ ...DEFAULT_OPTIONS, adminRole: 'controls' })).toBe('premium');
    expect(requiredTier({ ...DEFAULT_OPTIONS, mode: 'party', duration: 'full_day' })).toBe('premium');
  });

  it('compares plans', () => {
    expect(isTierEnough('free', 'free')).toBe(true);
    expect(isTierEnough('standard', 'free')).toBe(false);
    expect(isTierEnough('standard', 'premium')).toBe(true);
    expect(isTierEnough('premium', 'standard')).toBe(false);
  });

  it('participants: 4 free, 10 paid, exactly 2 in Couple', () => {
    expect(maxPlayers('free', 'chill')).toBe(4);
    expect(maxPlayers('standard', 'party')).toBe(10);
    expect(maxPlayers('premium', 'couple')).toBe(2);
  });

  it('in Couple mode the admin has to play', () => {
    expect(isRoleAllowedForMode('controls', 'couple')).toBe(false);
    expect(isRoleAllowedForMode('plays', 'couple')).toBe(true);
    expect(isRoleAllowedForMode('controls', 'party')).toBe(true);
  });

  it('has no option left that is not ready (milestone 6)', () => {
    expect(comingSoonNotes(DEFAULT_OPTIONS)).toEqual([]);
    for (const mode of ['party', 'move', 'sneaky', 'duel', 'extreme', 'couple'] as const) {
      expect(comingSoonNotes({ ...DEFAULT_OPTIONS, mode })).toEqual([]);
    }
    expect(comingSoonNotes({ ...DEFAULT_OPTIONS, mode: 'couple', frequency: 'admin' })).toEqual([]);
    expect(comingSoonNotes({ ...DEFAULT_OPTIONS, adminRole: 'controls' })).toEqual([]);
    expect(comingSoonNotes({ ...DEFAULT_OPTIONS, adminRole: 'plays_and_sends' })).toEqual([]);
  });

  it('the cooldown exists only when the admin plays and buzzes (Standard to change it)', () => {
    expect(cooldownApplies('0_30', 'plays')).toBe(false);
    expect(cooldownApplies('0_30', 'plays_and_sends')).toBe(true);
    expect(cooldownApplies('admin', 'plays')).toBe(true);
    expect(cooldownApplies('admin', 'controls')).toBe(false);
    const sends = { ...DEFAULT_OPTIONS, adminRole: 'plays_and_sends' as const };
    expect(requiredTier(sends)).toBe('free');
    expect(requiredTier({ ...sends, adminCooldown: 0 })).toBe('standard');
    expect(requiredTier({ ...DEFAULT_OPTIONS, adminCooldown: 0 })).toBe('free');
  });
});
