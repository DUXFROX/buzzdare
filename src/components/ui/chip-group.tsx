import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius, spacing, touch } from '@/theme/tokens';

import { AppText } from './app-text';
import type { Choice } from './choice-group';

type ChipGroupProps<T extends string> = {
  label: string;
  choices: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  onLockedPress?: (value: T) => void;
  testIDPrefix?: string;
};

/** Short options side by side (intensity, duration). Locked ones show a padlock. */
export function ChipGroup<T extends string>({
  label,
  choices,
  value,
  onChange,
  onLockedPress,
  testIDPrefix,
}: ChipGroupProps<T>) {
  return (
    <View style={styles.wrapper} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.row}>
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <Pressable
              key={choice.value}
              testID={testIDPrefix ? `${testIDPrefix}-${choice.value}` : undefined}
              accessibilityRole="radio"
              accessibilityLabel={[choice.label, choice.badge].filter(Boolean).join(', ')}
              accessibilityState={{ selected, checked: selected, disabled: Boolean(choice.locked) }}
              aria-checked={selected}
              onPress={() => (choice.locked ? onLockedPress?.(choice.value) : onChange(choice.value))}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                choice.locked && styles.chipLocked,
                pressed && styles.pressed,
              ]}
            >
              {choice.locked ? <Ionicons name="lock-closed" size={12} color={colors.textSubtle} /> : null}
              <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>{choice.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: touch.buttonHeightCompact,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.primary },
  chipLocked: { opacity: 0.55 },
  chipText: { fontFamily: fonts.medium, color: colors.textMuted },
  chipTextSelected: { fontFamily: fonts.bold, color: colors.onPrimary },
  pressed: { opacity: 0.8 },
});
