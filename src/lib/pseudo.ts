/**
 * Pseudo rules — the same as the database (private.is_valid_pseudo):
 * 2 to 20 characters once trimmed, emoji and accents welcome, but no control
 * characters, no invisible/filler characters or right-to-left overrides (blank or
 * fake-looking names), no 3+ stacked accents, and at least one visible character.
 */

export const PSEUDO_MIN = 2;
export const PSEUDO_MAX = 20;

export type PseudoProblem = 'tooShort' | 'tooLong' | 'invalidCharacters';

/** Trim both ends and turn every run of whitespace (incl. line breaks) into one space. */
export function normalizePseudo(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Length in characters as Postgres counts them (code points: an emoji counts as 1 or 2, never 4). */
export function pseudoLength(pseudo: string): number {
  return Array.from(pseudo).length;
}

const CONTROL = /[\u0001-\u001f\u007f-\u009f]/;
const INVISIBLE_OR_BIDI =
  /[­͏؜ᅟᅠ឴឵᠎​‎‏‪-‮⁠-⁤⁦-⁩⠀ㅤ﻿ﾠ]/;
const COMBINING = '\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f';
const STACKED_MARKS = new RegExp(`[${COMBINING}]{3}`);
// Joiners, variation selectors and marks are fine inside emoji or accented letters, but are not visible alone.
const NOT_VISIBLE_ALONE = new RegExp(`[\\s\\u200c\\u200d\\ufe00-\\ufe0f${COMBINING}]`, 'g');

export function validatePseudo(raw: string): PseudoProblem | null {
  const pseudo = normalizePseudo(raw);
  if (CONTROL.test(pseudo) || INVISIBLE_OR_BIDI.test(pseudo) || STACKED_MARKS.test(pseudo)) {
    return 'invalidCharacters';
  }
  const length = pseudoLength(pseudo);
  if (length < PSEUDO_MIN) return 'tooShort';
  if (length > PSEUDO_MAX) return 'tooLong';
  if (pseudo.replace(NOT_VISIBLE_ALONE, '') === '') return 'invalidCharacters';
  return null;
}

/** First character for the fallback avatar ("M" for "max"). */
export function avatarInitial(pseudo: string | null | undefined): string {
  const first = Array.from(normalizePseudo(pseudo ?? ''))[0];
  return first ? first.toLocaleUpperCase() : '?';
}
