import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { config } from '@/lib/config';
import { errorKey } from '@/lib/errors';
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES } from '@/i18n/languages';
import type { LanguagePreference } from '@/lib/local-flags';
import { useAuth } from '@/providers/auth-provider';
import { colors, radius, spacing } from '@/theme/tokens';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </AppText>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={colors.textMuted} />
      <AppText style={styles.rowLabel}>{label}</AppText>
      <Ionicons name="chevron-forward" size={20} color={colors.textSubtle} />
    </Pressable>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const { session, language, setLanguage, signOut, deleteAccount } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAccount(); // the app goes back to the start screen by itself
    } catch (e) {
      const key = errorKey(e);
      setDeleteError(t(key === 'errors.generic' ? 'errors.deleteFailed' : key));
      setDeleting(false);
    }
  };

  return (
    <Screen topBar={<TopBar title={t('settings.title')} />}>
      <Section title={t('settings.account')}>
        {session?.user.email ? (
          <AppText variant="small" style={styles.cardText}>
            {t('settings.signedInAs', { email: session.user.email })}
          </AppText>
        ) : null}
        <Row
          testID="settings-edit-profile"
          icon="person-outline"
          label={t('settings.editProfile')}
          onPress={() => router.push('/profile')}
        />
      </Section>

      <Section title={t('settings.subscription')}>
        <Row
          testID="settings-plans"
          icon="sparkles-outline"
          label={t('settings.plans')}
          onPress={() => router.push('/plans')}
        />
      </Section>

      <Section title={t('settings.language')}>
        <View style={styles.cardPadding}>
          <ChoiceGroup<LanguagePreference>
            label={t('settings.language')}
            hideLabel
            value={language}
            onChange={(value) => void setLanguage(value)}
            testIDPrefix="language"
            choices={[
              { value: 'system', label: t('settings.languageSystem') },
              ...SUPPORTED_LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] })),
            ]}
          />
        </View>
      </Section>

      <Section title={t('settings.safetyLegal')}>
        <Row icon="shield-checkmark-outline" label={t('settings.safetyRules')} onPress={() => router.push('/safety')} />
        <Row
          testID="settings-blocked"
          icon="ban-outline"
          label={t('safety.blockedTitle')}
          onPress={() => router.push('/blocked-players')}
        />
        <Row icon="lock-closed-outline" label={t('settings.privacy')} onPress={() => router.push('/legal/privacy')} />
        <Row icon="document-text-outline" label={t('settings.terms')} onPress={() => router.push('/legal/terms')} />
        <AppText variant="caption" style={styles.cardText}>
          {t('settings.contact', { email: config.supportEmail })}
        </AppText>
      </Section>

      <Button
        testID="settings-sign-out"
        title={t('settings.signOut')}
        variant="secondary"
        icon="log-out-outline"
        loading={signingOut}
        onPress={async () => {
          setSigningOut(true);
          await signOut();
        }}
      />

      <Section title={t('settings.dangerZone')}>
        <View style={styles.cardPadding}>
          <Button
            testID="settings-delete-account"
            title={t('settings.deleteAccount')}
            variant="danger"
            icon="trash-outline"
            onPress={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          />
        </View>
      </Section>

      <AppText variant="caption" center>
        {t('settings.version', { version: Constants.expoConfig?.version ?? '?' })}
      </AppText>

      <ConfirmDialog
        visible={confirmOpen}
        title={t('settings.deleteTitle')}
        message={t('settings.deleteBody')}
        confirmLabel={t('settings.deleteConfirm')}
        destructive
        loading={deleting}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setConfirmOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionTitle: { color: colors.textMuted, marginLeft: spacing.xs },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  cardText: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  cardPadding: { padding: spacing.lg },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowLabel: { flex: 1 },
  pressed: { backgroundColor: colors.surfaceRaised },
});
