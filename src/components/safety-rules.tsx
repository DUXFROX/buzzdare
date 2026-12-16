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
      {RULES.map((rule, index) => (
        <View key={rule.key} style={[styles.item, index > 0 && styles.divider]}>
          <View style={[styles.icon, { backgroundColor: rule.color }]}>
            <Ionicons name={rule.icon} size={22} color={colors.ink} />
          </View>
          <AppText style={styles.text}>{t(rule.key)}</AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
