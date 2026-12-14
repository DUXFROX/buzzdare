/**
 * Date-of-birth helpers for the age gate. The server checks the age again
 * (complete_onboarding): this file only gives fast, friendly feedback.
 */

export const MINIMUM_AGE = 18;

export type BirthDateParts = { day: string; month: string; year: string };

export type BirthDateResult =
  | { ok: true; isoDate: string }
  | { ok: false; reason: 'incomplete' | 'invalid' | 'future' | 'tooOld' };

const pad = (value: number) => String(value).padStart(2, '0');

/** Today's date on the phone, as YYYY-MM-DD. */
export function localIsoDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Turns the three inputs into a real calendar date (YYYY-MM-DD), or says why not. */
export function parseBirthDate(parts: BirthDateParts, now: Date = new Date()): BirthDateResult {
  const { day, month, year } = parts;
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) {
    return { ok: false, reason: 'incomplete' };
  }
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (m < 1 || m > 12 || d < 1 || d > 31) return { ok: false, reason: 'invalid' };

  // Reject dates that do not exist (e.g. 31/02): the Date object would roll over.
  const candidate = new Date(Date.UTC(y, m - 1, d));
  if (candidate.getUTCFullYear() !== y || candidate.getUTCMonth() !== m - 1 || candidate.getUTCDate() !== d) {
    return { ok: false, reason: 'invalid' };
  }

  const isoDate = `${y}-${pad(m)}-${pad(d)}`;
  if (y < 1900) return { ok: false, reason: 'tooOld' };
  if (isoDate > localIsoDate(now)) return { ok: false, reason: 'future' };
  return { ok: true, isoDate };
}

/** Full years between the birth date and today (phone's local date). */
export function ageOn(isoBirthDate: string, now: Date = new Date()): number {
  const [by, bm, bd] = isoBirthDate.split('-').map(Number);
  const ty = now.getFullYear();
  const tm = now.getMonth() + 1;
  const td = now.getDate();
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export function isAdult(isoBirthDate: string, now: Date = new Date()): boolean {
  return ageOn(isoBirthDate, now) >= MINIMUM_AGE;
}
