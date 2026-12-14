import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Platform, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, spacing, touch, typography } from '@/theme/tokens';

import { AppText } from './app-text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'large' | 'compact';
  icon?: ComponentProps<typeof Ionicons>['name'];
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const palette: Record<Variant, { background: string; text: string; border: string }> = {
  primary: { background: colors.primary, text: colors.onPrimary, border: colors.primary },
  secondary: { background: colors.surfaceRaised, text: colors.text, border: colors.borderStrong },
  ghost: { background: 'transparent', text: colors.textMuted, border: 'transparent' },
  danger: { background: colors.dangerSurface, text: colors.danger, border: colors.danger },
};

/** Big, thumb-friendly button. Primary buttons give a light haptic tap. */
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'large',
  icon,
  loading = false,
  disabled = false,
  testID,
  accessibilityHint,
  style,
}: ButtonProps) {
  const tones = palette[variant];
  const inactive = disabled || loading;

  const handlePress = () => {
    if (inactive) return;
    if (variant === 'primary' && Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    onPress?.();
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        {
          height: size === 'large' ? touch.buttonHeight : touch.buttonHeightCompact,
          backgroundColor: tones.background,
          borderColor: tones.border,
        },
        pressed && !inactive && styles.pressed,
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tones.text} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={22} color={tones.text} /> : null}
          <AppText style={[styles.label, { color: tones.text }]} numberOfLines={1}>
            {title}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'stretch',
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { ...typography.button },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  inactive: { opacity: 0.45 },
});
