import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme/tokens';

import { AppText } from './app-text';

export type Choice<T extends string> = {
  value: T;
  label: string;
  /** Second line, smaller. */
  description?: string;
  /** Small tag on the right (e.g. the plan needed). */
  badge?: string;
  /** Shown with a lock: tapping it calls onLockedPress instead of selecting it. */
  locked?: boolean;
  /** Not available at all (greyed out). */
  disabled?: boolean;
};

type ChoiceGroupProps<T extends string> = {
  label: string;
  choices: Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  hint?: string;
  testIDPrefix?: string;
  /** The label is still read by screen readers, but not shown (when a section title already says it). */
  hideLabel?: boolean;
  onLockedPress?: (value: T) => void;
};

/** Big tappable options (radio buttons), e.g. the gender choice. */
export function ChoiceGroup<T extends string>({
  label,
  choices,
  value,
  onChange,
  hint,
  testIDPrefix,
  hideLabel,
  onLockedPress,
}: ChoiceGroupProps<T>) {
  return (
    <View style={styles.wrapper} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {hideLabel ? null : <AppText variant="label">{label}</AppText>}
      <View style={styles.options}>
        {choices.map((choice) => {
          const selected = choice.value === value;
          const a11yLabel = [choice.label, choice.description, choice.badge].filter(Boolean).join(', ');
          return (
            <Pressable
              key={choice.value}
              testID={testIDPrefix ? `${testIDPrefix}-${choice.value}` : undefined}
              accessibilityRole="radio"
              accessibilityLabel={a11yLabel}
              accessibilityState={{ selected, checked: selected, disabled: Boolean(choice.disabled || choice.locked) }}
              aria-checked={selected}
              disabled={choice.disabled}
              onPress={() => (choice.locked ? onLockedPress?.(choice.value) : onChange(choice.value))}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                (choice.locked || choice.disabled) && styles.optionMuted,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {choice.locked ? (
                  <Ionicons name="lock-closed" size={12} color={colors.textSubtle} />
                ) : selected ? (
                  <Ionicons name="checkmark" size={15} color={colors.onPrimary} />
                ) : null}
              </View>
              <View style={styles.optionText}>
                <AppText style={selected ? styles.labelSelected : undefined}>{choice.label}</AppText>
                {choice.description ? <AppText variant="small">{choice.description}</AppText> : null}
              </View>
              {choice.badge ? (
                <View style={styles.badge}>
                  <AppText variant="caption" style={styles.badgeText}>
                    {choice.badge}
                  </AppText>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {hint ? <AppText variant="caption">{hint}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  options: { gap: spacing.sm },
  option: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceRaised },
  pressed: { backgroundColor: colors.surfaceRaised },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  optionText: { flex: 1, paddingVertical: spacing.sm, gap: 2 },
  labelSelected: { fontFamily: fonts.semi },
  optionMuted: { opacity: 0.6 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  badgeText: { color: colors.ink, fontFamily: fonts.bold },
});
