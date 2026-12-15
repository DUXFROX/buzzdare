import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { errorKey } from '@/lib/errors';
import { type BlockedPlayer, getMyBlocks, unblockPlayer } from '@/lib/safety';
import { colors, radius, spacing } from '@/theme/tokens';

/** Settings → Blocked players: who you will never play with again, and unblock. */
export default function BlockedPlayers() {
  const { t } = useTranslation();
  const [players, setPlayers] = useState<BlockedPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPlayers(await getMyBlocks());
    } catch (e) {
      setError(t(errorKey(e)));
      setPlayers((current) => current ?? []);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const unblock = async (player: BlockedPlayer) => {
    setBusy(player.userId);
    setError(null);
    try {
      await unblockPlayer(player.userId);
      await load();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen topBar={<TopBar title={t('safety.blockedTitle')} />}>
      <AppText variant="muted">{t('safety.blockedIntro')}</AppText>
      {error ? <Banner message={error} testID="blocked-error" /> : null}
      {players === null ? (
        <LoadingView />
      ) : players.length === 0 ? (
        <AppText variant="muted" center testID="blocked-empty">
          {t('safety.blockedEmpty')}
        </AppText>
      ) : (
        players.map((player) => (
          <View key={player.userId} style={styles.row} testID={`blocked-${player.pseudo}`}>
            <Avatar pseudo={player.pseudo} path={player.avatarPath} size={40} />
            <AppText style={styles.name} numberOfLines={1}>
              {player.pseudo}
            </AppText>
            <Button
              testID={`unblock-${player.pseudo}`}
              title={t('safety.unblock')}
              variant="secondary"
              size="compact"
              loading={busy === player.userId}
              onPress={() => void unblock(player)}
            />
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { flex: 1 },
});
