import { avatarInitial, normalizePseudo, pseudoLength, validatePseudo } from '../pseudo';

describe('pseudo rules (same as the database)', () => {
  it('trims and collapses spaces and line breaks', () => {
    expect(normalizePseudo('  Max \n  la   Menace ')).toBe('Max la Menace');
  });
  it('accepts 2 to 20 characters', () => {
    expect(validatePseudo('Al')).toBeNull();
    expect(validatePseudo('x'.repeat(20))).toBeNull();
    expect(validatePseudo('A')).toBe('tooShort');
    expect(validatePseudo('   ')).toBe('tooShort');
    expect(validatePseudo('x'.repeat(21))).toBe('tooLong');
  });
  it('counts an emoji as one character, like Postgres', () => {
    expect(pseudoLength('Zoé 🎉')).toBe(5);
    expect(validatePseudo('🎉🎉')).toBeNull();
  });
  it('refuses control characters', () => {
    expect(validatePseudo('Max\u0001Power')).toBe('invalidCharacters');
    expect(validatePseudo('Max\u0085Power')).toBe('invalidCharacters');
  });
  it('refuses invisible, filler and right-to-left override characters', () => {
    expect(validatePseudo('\u200b\u200b')).toBe('invalidCharacters');
    expect(validatePseudo('\u3164\u3164')).toBe('invalidCharacters');
    expect(validatePseudo('Max\u202elive')).toBe('invalidCharacters');
    expect(validatePseudo('\u2800\u2800')).toBe('invalidCharacters');
  });
  it('refuses 3 stacked accents but keeps normal accents and emoji sequences', () => {
    expect(validatePseudo('Ma\u0301\u0301\u0301x')).toBe('invalidCharacters');
    expect(validatePseudo('Zoe\u0301')).toBeNull();
    expect(validatePseudo('👨\u200d👩\u200d👧 team')).toBeNull();
  });
  it('needs at least one visible character', () => {
    expect(validatePseudo('\u200d\u200d')).toBe('invalidCharacters');
  });
});

describe('avatarInitial', () => {
  it('uses the first character, in capitals', () => {
    expect(avatarInitial('max')).toBe('M');
    expect(avatarInitial('  élodie')).toBe('É');
    expect(avatarInitial('🎉 party')).toBe('🎉');
  });
  it('has a fallback when there is no pseudo yet', () => {
    expect(avatarInitial('')).toBe('?');
    expect(avatarInitial(null)).toBe('?');
  });
});
