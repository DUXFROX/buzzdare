import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';

import type { BirthDateParts } from '@/lib/age';
import { colors, radius, spacing, touch, typography } from '@/theme/tokens';

import { AppText } from './ui/app-text';

type BirthDateInputProps = {
  value: BirthDateParts;
  onChange: (value: BirthDateParts) => void;
  error?: string | null;
};

/**
 * Three number boxes (day / month / year). Starts empty on purpose:
 * no pre-filled date that would "suggest" an age (neutral age gate).
 */
export function BirthDateInput({ value, onChange, error }: BirthDateInputProps) {
  const { t } = useTranslation();
  const monthRef = useRef<TextInputInstance>(null);
  const yearRef = useRef<TextInputInstance>(null);
  const dayRef = useRef<TextInputInstance>(null);

  const update = (field: keyof BirthDateParts, raw: string, maxLength: number, next?: TextInputInstance | null) => {
    const digits = raw.replace(/\D/g, '').slice(0, maxLength);
    onChange({ ...value, [field]: digits });
    if (digits.length === maxLength) next?.focus();
  };

  const fields = [
    {
      key: 'day' as const,
      label: t('ageGate.day'),
      placeholder: t('ageGate.dayPlaceholder'),
      max: 2,
      ref: dayRef,
      onChangeText: (text: string) => update('day', text, 2, monthRef.current),
      onBackspace: undefined,
      flex: 1,
    },
    {
      key: 'month' as const,
      label: t('ageGate.month'),
      placeholder: t('ageGate.monthPlaceholder'),
      max: 2,
      ref: monthRef,
      onChangeText: (text: string) => update('month', text, 2, yearRef.current),
      onBackspace: () => dayRef.current?.focus(),
      flex: 1,
    },
    {
      key: 'year' as const,
      label: t('ageGate.year'),
      placeholder: t('ageGate.yearPlaceholder'),
      max: 4,
      ref: yearRef,
      onChangeText: (text: string) => update('year', text, 4),
      onBackspace: () => monthRef.current?.focus(),
      flex: 1.6,
    },
  ];

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        {fields.map((field) => (
          <View key={field.key} style={[styles.field, { flex: field.flex }]}>
            <AppText variant="label">{field.label}</AppText>
            <TextInput
              ref={field.ref}
              testID={`birth-${field.key}`}
              value={value[field.key]}
              onChangeText={field.onChangeText}
              onKeyPress={({ nativeEvent }) => {
                if (nativeEvent.key === 'Backspace' && value[field.key] === '') field.onBackspace?.();
              }}
              placeholder={field.placeholder}
              placeholderTextColor={colors.textSubtle}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={field.max}
              accessibilityLabel={field.label}
              selectionColor={colors.primary}
              maxFontSizeMultiplier={1.3}
              style={[styles.input, error ? styles.inputError : null]}
            />
          </View>
        ))}
      </View>
      {error ? <AppText variant="error">{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  field: { gap: spacing.sm },
  input: {
    height: touch.inputHeight + 8,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    textAlign: 'center',
    ...typography.heading,
    fontFamily: undefined,
    fontWeight: '700',
  },
  inputError: { borderColor: colors.danger },
});
