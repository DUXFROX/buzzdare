/**
 * Pseudo rules — the same as the database (private.is_valid_pseudo):
 * 2 to 20 characters once trimmed, emoji and accents welcome, no control characters.
 */

export const PSEUDO_MIN = 2;
export const PSEUDO_MAX = 20;

export type PseudoProblem = 'tooShort' | 'tooLong' | 'invalidCharacters';

/** Trim both ends and turn every run of whitespace (incl. line breaks) into one space. */
export function normalizePseudo(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Length in characters as Postgres counts them (code points, so an emoji counts as 1 or 2, never 4). */
export function pseudoLength(pseudo: string): number {
  return Array.from(pseudo).length;
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function validatePseudo(raw: string): PseudoProblem | null {
  const pseudo = normalizePseudo(raw);
  if (CONTROL_CHARACTERS.test(pseudo)) return 'invalidCharacters';
  const length = pseudoLength(pseudo);
  if (length < PSEUDO_MIN) return 'tooShort';
  if (length > PSEUDO_MAX) return 'tooLong';
  return null;
}

/** First character for the fallback avatar ("M" for "max"). */
export function avatarInitial(pseudo: string | null | undefined): string {
  const first = Array.from(normalizePseudo(pseudo ?? ''))[0];
  return first ? first.toLocaleUpperCase() : '?';
}
