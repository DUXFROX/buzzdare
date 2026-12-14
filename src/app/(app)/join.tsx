import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { errorKey } from '@/lib/errors';
import { joinGame, sanitizeCode } from '@/lib/games';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

/** Join a game with the admin's 4-digit code (also opened by buzzdare://join?code=1234). */
export default function Join() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(() => sanitizeCode(typeof params.code === 'string' ? params.code : ''));
  const [message, setMessage] = useState<string | null>(null);
  const [otherGameId, setOtherGameId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (code.length !== 4 || loading) return;
    Keyboard.dismiss();
    setLoading(true);
    setMessage(null);
    setOtherGameId(null);
    try {
      const result = await joinGame(code);
      switch (result.status) {
        case 'joined':
        case 'already_member':
          router.replace({ pathname: '/game/[id]', params: { id: result.gameId } });
          return;
        case 'in_other_game':
          setOtherGameId(result.gameId);
          setMessage(t('join.inOtherGame'));
          break;
        case 'not_found':
          setMessage(t('join.notFound'));
          break;
        case 'removed':
          setMessage(t('join.removed'));
          break;
        case 'started':
          setMessage(t('join.started'));
          break;
        case 'full':
          setMessage(t('join.full', { max: result.maxPlayers }));
          break;
        case 'too_many_attempts':
          setMessage(t('join.tooMany', { minutes: Math.max(1, Math.ceil(result.retryAfterSeconds / 60)) }));
          break;
      }
    } catch (e) {
      setMessage(t(errorKey(e)));
    }
    setLoading(false);
  };

  return (
    <Screen
      topBar={<TopBar />}
      footer={
        <>
          {otherGameId ? (
            <Button
              testID="join-go-to-game"
              title={t('join.goToMyGame')}
              variant="secondary"
              onPress={() => router.replace({ pathname: '/game/[id]', params: { id: otherGameId } })}
            />
          ) : null}
          <Button
            testID="join-submit"
            title={t('join.submit')}
            icon="enter-outline"
            disabled={code.length !== 4}
            loading={loading}
            onPress={submit}
          />
        </>
      }
    >
      <AppText variant="title" accessibilityRole="header">
        {t('join.title')}
      </AppText>
      <AppText variant="muted">{t('join.subtitle')}</AppText>

      <View style={styles.field}>
        <AppText variant="label">{t('join.codeLabel')}</AppText>
        <TextInput
          testID="join-code"
          accessibilityLabel={t('join.codeLabel')}
          value={code}
          onChangeText={(text) => {
            setCode(sanitizeCode(text));
            setMessage(null);
          }}
          onSubmitEditing={submit}
          keyboardType="number-pad"
          autoFocus
          autoComplete="off"
          autoCorrect={false}
          placeholder="0000"
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          style={styles.code}
        />
      </View>

      {message ? <Banner message={message} testID="join-message" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  code: {
    height: 88,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 44,
    letterSpacing: 16,
    textAlign: 'center',
  },
});
