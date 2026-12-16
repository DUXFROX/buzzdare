import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import type { Choice } from '@/components/ui/choice-group';
import { colors, fonts, modeColors, radius, spacing } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

type ModeGridProps = {
  label: string;
  choices: Choice<GameMode>[];
  onChange: (mode: GameMode) => void;
  onLockedPress?: (mode: GameMode) => void;
  /**
   * "select": a radio group (create a game): the chosen mode fills with its color.
   * "menu": every tile in its color, each one a way in (home).
   */
  variant?: 'select' | 'menu';
  value?: GameMode | null;
  testIDPrefix?: string;
};

/** The seven modes as tiles, two per row, each in its own color. */
export function ModeGrid({
  label,
  choices,
  onChange,
  onLockedPress,
  variant = 'select',
  value,
  testIDPrefix,
}: ModeGridProps) {
  const select = variant === 'select';
  return (
    <View style={styles.grid} accessibilityRole={select ? 'radiogroup' : undefined} accessibilityLabel={label}>
      {choices.map((choice, index) => {
        const selected = select && choice.value === value;
        const filled = !select || selected;
        const color = modeColors[choice.value];
        // An odd last tile takes the whole row.
        const wide = index === choices.length - 1 && choices.length % 2 === 1;
        const ink = filled ? colors.onPaper : colors.text;
        return (
          <Pressable
            key={choice.value}
            testID={testIDPrefix ? `${testIDPrefix}-${choice.value}` : undefined}
            accessibilityRole={select ? 'radio' : 'button'}
            accessibilityLabel={[choice.label, choice.description, choice.badge].filter(Boolean).join(', ')}
            accessibilityState={select ? { selected, checked: selected, disabled: Boolean(choice.locked) } : undefined}
            aria-checked={select ? selected : undefined}
            onPress={() => (choice.locked ? onLockedPress?.(choice.value) : onChange(choice.value))}
            style={({ pressed }) => [
              styles.tile,
              wide && styles.wide,
              filled ? { backgroundColor: color } : styles.idle,
              choice.locked && styles.locked,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.top}>
              {!filled ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
              <AppText style={[styles.name, { color: ink }]} numberOfLines={1}>
                {choice.label}
              </AppText>
              {choice.locked ? (
                <Ionicons name="lock-closed" size={15} color={ink} />
              ) : selected ? (
                <Ionicons name="checkmark-circle" size={20} color={ink} />
              ) : null}
            </View>
            {choice.description ? (
              <AppText style={[styles.desc, { color: ink }]} numberOfLines={3}>
                {choice.description}
              </AppText>
            ) : null}
            {choice.badge ? <AppText style={[styles.badge, { color: ink }]}>{choice.badge}</AppText> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    // Two per row: half the width minus half the gap.
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 104,
    padding: spacing.md,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  wide: { flexBasis: '100%', minHeight: 84 },
  idle: { backgroundColor: colors.surface },
  locked: { opacity: 0.55 },
  pressed: { transform: [{ scale: 0.97 }] },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { flex: 1, fontFamily: fonts.black, fontSize: 20, lineHeight: 24, letterSpacing: -0.3 },
  desc: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17, opacity: 0.85 },
  badge: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, marginTop: 'auto' },
});
