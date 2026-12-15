import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, fonts, typography } from '@/theme/tokens';

export type TextVariant =
  'hero' | 'title' | 'heading' | 'body' | 'muted' | 'small' | 'caption' | 'label' | 'link' | 'error';

type AppTextProps = TextProps & { variant?: TextVariant; center?: boolean };

/**
 * All text in the app goes through this component, so sizes and colors stay consistent.
 * Weights are separate font files (custom fonts ignore fontWeight on Android): pick a
 * variant, or a `fonts.*` family, never fontWeight.
 */
export function AppText({ variant = 'body', center, style, ...props }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...props}
      style={[styles.base, styles[variant], center && styles.center, style]}
    />
  );
}

const styles = StyleSheet.create({
  base: { color: colors.text, ...typography.body },
  hero: { ...typography.hero, color: colors.text },
  title: { ...typography.title, color: colors.text },
  heading: { ...typography.heading, color: colors.text },
  body: { ...typography.body },
  muted: { ...typography.body, color: colors.textMuted },
  small: { ...typography.small, color: colors.textMuted },
  caption: { ...typography.caption, color: colors.textSubtle },
  label: { ...typography.label, color: colors.text },
  link: { fontFamily: fonts.semi, color: colors.primary, textDecorationLine: 'underline' },
  error: { ...typography.small, fontFamily: fonts.medium, color: colors.danger },
  center: { textAlign: 'center' },
});
