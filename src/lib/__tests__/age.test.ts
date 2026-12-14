import { ageOn, isAdult, localIsoDate, parseBirthDate } from '../age';

const today = new Date(2026, 11, 14); // 14 December 2026 (months start at 0)

describe('parseBirthDate', () => {
  it('accepts a real date and pads it', () => {
    expect(parseBirthDate({ day: '5', month: '3', year: '2000' }, today)).toEqual({ ok: true, isoDate: '2000-03-05' });
  });
  it('waits until the three fields are filled', () => {
    expect(parseBirthDate({ day: '5', month: '', year: '2000' }, today)).toEqual({ ok: false, reason: 'incomplete' });
    expect(parseBirthDate({ day: '5', month: '3', year: '200' }, today)).toEqual({ ok: false, reason: 'incomplete' });
  });
  it('refuses dates that do not exist', () => {
    expect(parseBirthDate({ day: '31', month: '2', year: '2000' }, today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate({ day: '29', month: '2', year: '2001' }, today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate({ day: '0', month: '1', year: '2000' }, today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate({ day: '1', month: '13', year: '2000' }, today)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('accepts 29 February in a leap year', () => {
    expect(parseBirthDate({ day: '29', month: '2', year: '2004' }, today)).toEqual({ ok: true, isoDate: '2004-02-29' });
  });
  it('refuses future dates and very old years', () => {
    expect(parseBirthDate({ day: '15', month: '12', year: '2026' }, today)).toEqual({ ok: false, reason: 'future' });
    expect(parseBirthDate({ day: '1', month: '1', year: '1899' }, today)).toEqual({ ok: false, reason: 'tooOld' });
  });
});

describe('age checks', () => {
  it('counts full years only', () => {
    expect(ageOn('2008-12-14', today)).toBe(18);
    expect(ageOn('2008-12-15', today)).toBe(17);
    expect(ageOn('1990-01-01', today)).toBe(36);
  });
  it('lets someone play on their 18th birthday, not the day before', () => {
    expect(isAdult('2008-12-14', today)).toBe(true);
    expect(isAdult('2008-12-15', today)).toBe(false);
  });
  it('formats the local date', () => {
    expect(localIsoDate(today)).toBe('2026-12-14');
  });
});
