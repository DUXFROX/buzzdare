import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TextInputInstance } from 'react-native';

import { TextField } from './ui/text-field';

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string) {
  return EMAIL_PATTERN.test(email.trim());
}

/** Email + password fields with live validation, shared by sign-up and sign-in. */
export function useEmailPassword(initialEmail = '') {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const emailOk = isValidEmail(email);
  const passwordOk = password.length >= MIN_PASSWORD_LENGTH;
  return { email, setEmail, password, setPassword, touched, setTouched, emailOk, passwordOk, valid: emailOk && passwordOk };
}

type FormProps = {
  form: ReturnType<typeof useEmailPassword>;
  mode: 'signUp' | 'signIn';
  onSubmit: () => void;
};

export function EmailPasswordFields({ form, mode, onSubmit }: FormProps) {
  const { t } = useTranslation();
  const passwordRef = useRef<TextInputInstance>(null);

  return (
    <>
      <TextField
        testID="email-input"
        label={t('auth.email')}
        placeholder={t('auth.emailPlaceholder')}
        value={form.email}
        onChangeText={form.setEmail}
        onBlur={() => form.email && form.setTouched(true)}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType={mode === 'signUp' ? 'username' : 'emailAddress'}
        returnKeyType="next"
        // Keep the keyboard open while moving to the password field ("blurAndSubmit"
        // closed it and the password field never got the focus on iOS).
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={form.touched && form.email && !form.emailOk ? t('auth.invalidEmail') : null}
      />
      <TextField
        ref={passwordRef}
        testID="password-input"
        label={t('auth.password')}
        value={form.password}
        onChangeText={form.setPassword}
        password
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
        textContentType={mode === 'signUp' ? 'newPassword' : 'password'}
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        hint={mode === 'signUp' ? t('auth.passwordHint') : undefined}
        error={
          mode === 'signUp' && form.password.length > 0 && !form.passwordOk ? t('auth.passwordTooShort') : null
        }
      />
    </>
  );
}
