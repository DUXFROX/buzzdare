import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type BirthDateParts, isAdult, parseBirthDate } from '@/lib/age';

import { BirthDateInput } from './birth-date-input';
import { AppText } from './ui/app-text';
import { Checkbox } from './ui/checkbox';

export type AgeCheckOutcome = { kind: 'adult'; isoDate: string } | { kind: 'underage' } | { kind: 'invalid' };

/** State of the date-of-birth form, shared by the age gate and onboarding. */
export function useAgeCheck() {
  const [parts, setParts] = useState<BirthDateParts>({ day: '', month: '', year: '' });
  const [confirmed, setConfirmed] = useState(false);
  const [showError, setShowError] = useState(false);

  const parsed = parseBirthDate(parts);
  const complete = parts.day.length > 0 && parts.month.length > 0 && parts.year.length === 4;

  const evaluate = (): AgeCheckOutcome => {
    setShowError(true);
    if (!parsed.ok) return { kind: 'invalid' };
    if (!isAdult(parsed.isoDate)) return { kind: 'underage' };
    if (!confirmed) return { kind: 'invalid' };
    return { kind: 'adult', isoDate: parsed.isoDate };
  };

  return {
    parts,
    setParts: (next: BirthDateParts) => {
      setShowError(false);
      setParts(next);
    },
    confirmed,
    setConfirmed,
    parsedIsoDate: parsed.ok ? parsed.isoDate : null,
    errorReason: showError || (complete && !parsed.ok) ? (parsed.ok ? null : parsed.reason) : null,
    canContinue: complete && confirmed,
    evaluate,
  };
}

export type AgeCheck = ReturnType<typeof useAgeCheck>;

export function AgeCheckForm({ check }: { check: AgeCheck }) {
  const { t } = useTranslation();
  const errorText =
    check.errorReason && check.errorReason !== 'incomplete' ? t(`ageGate.${check.errorReason}`) : null;

  return (
    <>
      <BirthDateInput value={check.parts} onChange={check.setParts} error={errorText} />
      <Checkbox
        testID="age-confirm"
        checked={check.confirmed}
        onChange={check.setConfirmed}
        accessibilityLabel={t('ageGate.confirmAdult')}
      >
        <AppText>{t('ageGate.confirmAdult')}</AppText>
      </Checkbox>
    </>
  );
}
