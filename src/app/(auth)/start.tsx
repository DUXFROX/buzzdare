import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { DareDeck } from '@/components/dare-deck';
import { LegalLinksText } from '@/components/legal-links-text';
import { Logo } from '@/components/logo';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { useAuth } from '@/providers/auth-provider';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

/** Signed-out home: create an account (goes through the age gate) or sign in. */
export default function Start() {
  const { t } = useTranslation();
  const { setSignupDraft } = useAuth();

  return (
    <Screen
      centered
      footer={
        <>
          <Button testID="start-create" title={t('start.createAccount')} onPress={() => router.push('/age-gate')} />
          <Button
            testID="start-sign-in"
            title={t('start.haveAccount')}
            variant="secondary"
            onPress={() => {
              setSignupDraft(null); // an age answer belongs to a new account only
              router.push('/sign-in');
            }}
          />
          <LegalLinksText i18nKey="start.legal" variant="caption" center />
        </>
      }
    >
      <View style={styles.hero}>
        <Logo />
        <DareDeck />
        <AppText variant="title" center style={styles.tagline}>
          {t('app.tagline')}
        </AppText>
        <View style={styles.pill}>
          <AppText style={styles.pillText}>{t('app.adultsOnly')}</AppText>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.lg },
  tagline: { maxWidth: 320 },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  pillText: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink },
});
