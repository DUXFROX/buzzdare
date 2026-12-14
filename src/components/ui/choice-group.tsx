import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/theme/tokens';

import { AppText } from './app-text';

export type Choice<T extends string> = { value: T; label: string };

type ChoiceGroupProps<T extends string> = {
  label: string;
  choices: Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  hint?: string;
  testIDPrefix?: string;
  /** The label is still read by screen readers, but not shown (when a section title already says it). */
  hideLabel?: boolean;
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
}: ChoiceGroupProps<T>) {
  return (
    <View style={styles.wrapper} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {hideLabel ? null : <AppText variant="label">{label}</AppText>}
      <View style={styles.options}>
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <Pressable
              key={choice.value}
              testID={testIDPrefix ? `${testIDPrefix}-${choice.value}` : undefined}
              accessibilityRole="radio"
              accessibilityLabel={choice.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(choice.value)}
              style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}
            >
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <AppText style={styles.optionLabel}>{choice.label}</AppText>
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
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceRaised },
  pressed: { opacity: 0.85 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  optionLabel: { flex: 1 },
});
