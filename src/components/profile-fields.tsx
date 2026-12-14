import { useTranslation } from 'react-i18next';

import { normalizePseudo, PSEUDO_MAX, validatePseudo } from '@/lib/pseudo';
import type { Gender } from '@/types/database';

import { ChoiceGroup } from './ui/choice-group';
import { TextField } from './ui/text-field';

export const GENDERS: Gender[] = ['male', 'female', 'unspecified'];

type ProfileFieldsProps = {
  pseudo: string;
  onPseudoChange: (value: string) => void;
  gender: Gender | null;
  onGenderChange: (value: Gender) => void;
  showErrors: boolean;
};

/** Pseudo + gender, used when creating and when editing the profile. */
export function ProfileFields({ pseudo, onPseudoChange, gender, onGenderChange, showErrors }: ProfileFieldsProps) {
  const { t } = useTranslation();
  const problem = validatePseudo(pseudo);
  const pseudoError = problem && (showErrors || normalizePseudo(pseudo).length > 0) ? t(`pseudoErrors.${problem}`) : null;

  return (
    <>
      <TextField
        testID="pseudo-input"
        label={t('onboarding.pseudo')}
        placeholder={t('onboarding.pseudoPlaceholder')}
        value={pseudo}
        onChangeText={onPseudoChange}
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="nickname"
        textContentType="nickname"
        maxLength={PSEUDO_MAX + 10}
        hint={t('onboarding.pseudoHint')}
        error={pseudoError}
      />
      <ChoiceGroup
        label={t('onboarding.gender')}
        hint={t('onboarding.genderHint')}
        testIDPrefix="gender"
        value={gender}
        onChange={onGenderChange}
        choices={GENDERS.map((value) => ({ value, label: t(`gender.${value}`) }))}
      />
    </>
  );
}
