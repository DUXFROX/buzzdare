import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/theme/tokens';

import { AppText } from './ui/app-text';

const RULES: { key: string; icon: ComponentProps<typeof Ionicons>['name']; color: string }[] = [
  { key: 'welcome.ruleAdults', icon: 'person-circle', color: colors.primary },
  { key: 'welcome.ruleSafe', icon: 'shield-checkmark', color: colors.success },
  { key: 'welcome.ruleRespect', icon: 'hand-left', color: colors.accent },
  { key: 'welcome.ruleSkip', icon: 'play-skip-forward', color: colors.textMuted },
];

/** The first-launch safety rules (also reachable from Settings). */
export function SafetyRules() {
  const { t } = useTranslation();
  return (
    <View style={styles.list}>
      {RULES.map((rule) => (
        <View key={rule.key} style={styles.item}>
          <View style={[styles.icon, { borderColor: rule.color }]}>
            <Ionicons name={rule.icon} size={24} color={rule.color} />
          </View>
          <AppText style={styles.text}>{t(rule.key)}</AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
