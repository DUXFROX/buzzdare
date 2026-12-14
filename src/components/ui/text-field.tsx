import Ionicons from '@expo/vector-icons/Ionicons';
import { type Ref, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radius, spacing, touch, typography } from '@/theme/tokens';

import { AppText } from './app-text';

type TextFieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string | null;
  /** Adds an eye button to show/hide a password. */
  password?: boolean;
  ref?: Ref<TextInputInstance>;
};

export function TextField({ label, hint, error, password, ref, style, onFocus, onBlur, ...inputProps }: TextFieldProps) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);

  return (
    <View style={styles.wrapper}>
      <AppText variant="label">{label}</AppText>
      <View
        style={[
          styles.box,
          focused && styles.boxFocused,
          error ? styles.boxError : null,
        ]}
      >
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          secureTextEntry={password ? hidden : inputProps.secureTextEntry}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          maxFontSizeMultiplier={1.4}
          {...inputProps}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, style]}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('auth.showPassword') : t('auth.hidePassword')}
            onPress={() => setHidden((value) => !value)}
            hitSlop={12}
            style={styles.eye}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <AppText variant="error">{error}</AppText> : hint ? <AppText variant="caption">{hint}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  box: {
    minHeight: touch.inputHeight,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  boxFocused: { borderColor: colors.primary },
  boxError: { borderColor: colors.danger },
  input: {
    flex: 1,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
  },
  // alignSelf 'stretch' (not height: '100%'): the percentage made the password box
  // grow to several times its height on iOS.
  eye: { paddingHorizontal: spacing.lg, alignSelf: 'stretch', justifyContent: 'center' },
});
