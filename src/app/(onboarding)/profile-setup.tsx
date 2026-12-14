import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';

import { AgeCheckForm, useAgeCheck } from '@/components/age-check-form';
import { AvatarPicker } from '@/components/avatar-picker';
import { LegalLinksText } from '@/components/legal-links-text';
import { ProfileFields } from '@/components/profile-fields';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { resolveLanguage } from '@/i18n';
import { PermissionDeniedError, type PickedImage, uploadAvatar } from '@/lib/avatar';
import { errorKey } from '@/lib/errors';
import { normalizePseudo, validatePseudo } from '@/lib/pseudo';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
import type { Gender } from '@/types/database';

/**
 * Last sign-up step: (date of birth if not given yet) → pseudo, gender, optional photo, consent.
 * The server re-checks the age and validates everything (complete_onboarding).
 */
export default function ProfileSetup() {
  const { t } = useTranslation();
  const { session, signupDraft, setSignupDraft, blockForAge, refreshProfile, signOut, language } = useAuth();
  const ageCheck = useAgeCheck();

  const [step, setStep] = useState<'age' | 'profile'>(signupDraft ? 'profile' : 'age');
  const [pseudo, setPseudo] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showError = (e: unknown) =>
    setError(e instanceof PermissionDeniedError ? t('errors.permissionDenied') : t(errorKey(e)));

  const continueFromAge = async () => {
    const outcome = ageCheck.evaluate();
    if (outcome.kind === 'invalid') return;
    if (outcome.kind === 'underage') {
      Keyboard.dismiss();
      setSaving(true);
      // The account already exists here: the server checks the date and deletes it.
      await blockForAge(ageCheck.parsedIsoDate ?? undefined);
      return;
    }
    setSignupDraft({ birthDate: outcome.isoDate, adultConfirmed: true });
    setStep('profile');
  };

  const finish = async () => {
    setShowErrors(true);
    if (!signupDraft || !session || saving) return;
    if (validatePseudo(pseudo) || !gender || !termsAccepted) return;

    setError(null);
    Keyboard.dismiss();
    setSaving(true);
    try {
      const { data: result, error: rpcError } = await supabase.rpc('complete_onboarding', {
        p_birth_date: signupDraft.birthDate,
        p_adult_confirmed: signupDraft.adultConfirmed,
        p_terms_accepted: termsAccepted,
        p_pseudo: normalizePseudo(pseudo),
        p_gender: gender,
        p_locale: resolveLanguage(language),
      });
      if (rpcError) throw rpcError;

      if (result === 'underage') {
        await blockForAge(signupDraft.birthDate);
        return;
      }

      if (photo) {
        try {
          await uploadAvatar(session.user.id, photo);
        } catch {
          // The profile exists: a failed photo upload must not block the player.
          setError(t('errors.uploadFailed'));
        }
      }
      setSignupDraft(null);
      // The app moves to the home screen by itself once the profile is loaded.
      if (!(await refreshProfile())) {
        setError(t('errors.network'));
        setSaving(false);
      }
    } catch (e) {
      showError(e);
      setSaving(false);
    }
  };

  if (step === 'age') {
    return (
      <Screen
        topBar={<TopBar kind="close" onLeftPress={() => void signOut()} />}
        footer={
          <Button
            testID="onboarding-age-continue"
            title={t('common.continue')}
            disabled={!ageCheck.canContinue}
            loading={saving}
            onPress={() => void continueFromAge()}
          />
        }
      >
        <AppText variant="title" accessibilityRole="header">
          {t('onboarding.ageTitle')}
        </AppText>
        <AppText variant="muted">{t('onboarding.ageSubtitle')}</AppText>
        <AgeCheckForm check={ageCheck} />
      </Screen>
    );
  }

  const canFinish = !validatePseudo(pseudo) && gender !== null && termsAccepted;

  return (
    <Screen
      topBar={<TopBar kind="close" onLeftPress={() => void signOut()} />}
      footer={
        <>
          <Checkbox
            testID="terms-accept"
            checked={termsAccepted}
            onChange={setTermsAccepted}
            accessibilityLabel={t('settings.terms')}
          >
            <LegalLinksText i18nKey="onboarding.acceptTerms" variant="small" />
          </Checkbox>
          <Button
            testID="onboarding-finish"
            title={t('onboarding.finish')}
            loading={saving}
            disabled={!canFinish}
            onPress={() => void finish()}
          />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('onboarding.profileTitle')}
      </AppText>
      <AppText variant="muted">{t('onboarding.profileSubtitle')}</AppText>
      {error ? <Banner message={error} /> : null}

      <View style={{ alignItems: 'center', gap: 8 }}>
        <AvatarPicker
          pseudo={pseudo}
          localUri={photo?.uri}
          onPicked={setPhoto}
          onRemove={() => setPhoto(null)}
          onError={showError}
        />
        <AppText variant="caption">{t('onboarding.photoOptional')}</AppText>
      </View>

      <ProfileFields
        pseudo={pseudo}
        onPseudoChange={setPseudo}
        gender={gender}
        onGenderChange={setGender}
        showErrors={showErrors}
      />

    </Screen>
  );
}
