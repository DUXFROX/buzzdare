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

type Tones = { face: string; text: string; edge: string | null; border?: string };

const palette: Record<Variant, Tones> = {
  // The buzzer: yellow face on a pink edge, like the app icon.
  primary: { face: colors.primary, text: colors.onPrimary, edge: colors.accent },
  secondary: { face: colors.surfaceRaised, text: colors.text, edge: colors.ink },
  ghost: { face: 'transparent', text: colors.textMuted, edge: null },
  danger: { face: colors.dangerSurface, text: colors.danger, edge: colors.ink, border: colors.danger },
};

const inactiveTones: Tones = { face: colors.surface, text: colors.textSubtle, edge: colors.ink };

/**
 * Big, thumb-friendly button. Primary and secondary buttons sit on a hard edge and sink
 * into it when pressed, like an arcade buzzer. Primary buttons give a light haptic tap.
 */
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
  const inactive = disabled || loading;
  const tones = disabled && !loading && variant !== 'ghost' ? inactiveTones : palette[variant];
  const height = size === 'large' ? touch.buttonHeight : touch.buttonHeightCompact;
  const depth = tones.edge ? (size === 'large' ? touch.buttonDepth : touch.buttonDepth - 1) : 0;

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
      style={[styles.root, { height: height + depth }, style]}
    >
      {({ pressed }) => {
        const sunk = pressed && !inactive;
        return (
          <>
            {tones.edge ? <View style={[styles.edge, { top: depth, backgroundColor: tones.edge }]} /> : null}
            <View
              style={[
                styles.face,
                {
                  height,
                  backgroundColor: tones.face,
                  borderColor: tones.border ?? 'transparent',
                  transform: [{ translateY: sunk ? depth - 1 : 0 }],
                },
                sunk && !tones.edge && styles.ghostPressed,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={tones.text} />
              ) : (
                <View style={styles.row}>
                  {icon ? <Ionicons name={icon} size={size === 'large' ? 22 : 19} color={tones.text} /> : null}
                  <AppText
                    style={[styles.label, size === 'compact' && styles.labelCompact, { color: tones.text }]}
                    numberOfLines={1}
                  >
                    {title}
                  </AppText>
                </View>
              )}
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch' },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: radius.md },
  face: {
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { ...typography.button },
  labelCompact: { fontSize: 16, lineHeight: 20 },
  ghostPressed: { opacity: 0.6 },
});
