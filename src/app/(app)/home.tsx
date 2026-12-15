import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ModeGrid } from '@/components/mode-grid';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { IconButton } from '@/components/ui/top-bar';
import { type ActiveGame, getMyActiveGame } from '@/lib/games';
import { GAME_MODES } from '@/lib/plans';
import { useAuth } from '@/providers/auth-provider';
import { spacing } from '@/theme/tokens';

/** Signed-in home: create a game, join one with a code, or go back to your current game. */
export default function Home() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [active, setActive] = useState<ActiveGame | null>(null);

  // Each time the screen shows: is the player still in a game (lobby or running),
  // or did their last game end a few hours ago (results)?
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getMyActiveGame()
        .then((game) => {
          if (live) setActive(game);
        })
        .catch(() => {
          // Offline: keep what we knew; the buttons still work.
        });
      return () => {
        live = false;
      };
    }, []),
  );

  if (!profile) return null;

  const openGame = (gameId: string) => router.push({ pathname: '/game/[id]', params: { id: gameId } });
  const current = active && active.status !== 'finished' ? active : null;
  const lastGame = active && active.status === 'finished' ? active : null;

  return (
    <Screen
      footer={
        current ? (
          <>
            <AppText variant="label" center>
              {t('home.activeTitle')}
            </AppText>
            <Button
              testID="home-back-to-game"
              title={current.status === 'running' ? t('home.backToGame') : t('home.backToLobby')}
              icon="arrow-forward-circle"
              onPress={() => openGame(current.gameId)}
            />
          </>
        ) : (
          <>
            {lastGame ? (
              <Button
                testID="home-last-results"
                title={t('home.lastResults')}
                icon="trophy"
                variant="ghost"
                onPress={() => openGame(lastGame.gameId)}
              />
            ) : null}
            <Button
              testID="home-create"
              title={t('home.createGame')}
              icon="add-circle"
              onPress={() => router.push('/create-game')}
            />
            <Button
              testID="home-join"
              title={t('home.joinGame')}
              icon="keypad"
              variant="secondary"
              onPress={() => router.push('/join')}
            />
          </>
        )
      }
    >
      <View style={styles.header}>
        <Pressable
          testID="home-profile"
          accessibilityRole="button"
          accessibilityLabel={t('home.openProfile')}
          onPress={() => router.push('/profile')}
          style={styles.identity}
        >
          <Avatar pseudo={profile.pseudo} path={profile.avatarPath} size={52} />
          <AppText variant="heading" numberOfLines={1} style={styles.greeting}>
            {t('home.greeting', { pseudo: profile.pseudo })}
          </AppText>
        </Pressable>
        <IconButton
          testID="home-settings"
          icon="settings-outline"
          accessibilityLabel={t('home.openSettings')}
          onPress={() => router.push('/settings')}
        />
      </View>

      <View style={styles.hero}>
        <AppText variant="hero">{t('home.readyTitle')}</AppText>
        <AppText variant="muted">{t('home.readyBody')}</AppText>
      </View>

      {/* Each mode is a way in: it opens "Create a game" with that mode picked. */}
      {current ? null : (
        <View style={styles.modes}>
          <AppText variant="label">{t('home.pickMode')}</AppText>
          <ModeGrid
            variant="menu"
            label={t('home.pickMode')}
            choices={GAME_MODES.map((mode) => ({
              value: mode,
              label: t(`game.modes.${mode}.name`),
              description: t(`game.modes.${mode}.desc`),
            }))}
            onChange={(mode) => router.push({ pathname: '/create-game', params: { mode } })}
            testIDPrefix="home-mode"
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  greeting: { flex: 1 },
  hero: { marginTop: spacing.lg, gap: spacing.sm },
  modes: { gap: spacing.sm, marginTop: spacing.sm },
});
