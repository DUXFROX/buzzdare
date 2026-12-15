import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { config } from '@/lib/config';
import { colors, radius, spacing } from '@/theme/tokens';

import { AppText } from './ui/app-text';
import { Screen } from './ui/screen';
import { TopBar } from './ui/top-bar';

/**
 * Placeholder legal text. Before publishing: replace with the final documents
 * (reviewed by a professional) and also host them on a public web page —
 * both stores ask for a privacy policy URL.
 */
export function LegalDocument({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t } = useTranslation();
  const paragraphs = t(`legal.${kind}`, { returnObjects: true, email: config.supportEmail }) as unknown as string[];

  return (
    <Screen topBar={<TopBar kind="close" title={t(kind === 'privacy' ? 'legal.privacyTitle' : 'legal.termsTitle')} />}>
      <View style={styles.notice}>
        <AppText variant="small" style={{ color: colors.text }}>
          {t('legal.placeholder')}
        </AppText>
      </View>
      {Array.isArray(paragraphs)
        ? paragraphs.map((paragraph) => (
            <AppText key={paragraph} variant="body">
              {paragraph}
            </AppText>
          ))
        : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
    backgroundColor: colors.infoSurface,
  },
});
