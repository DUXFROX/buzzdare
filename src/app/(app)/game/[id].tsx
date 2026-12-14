import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';

import { PlayerList } from '@/components/player-list';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner, ConfirmDialog, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { errorKey } from '@/lib/errors';
import {
  cancelGame,
  isNotInGameError,
  leaveGame,
  type Lobby,
  type LobbyPlayer,
  removePlayer,
  startGame,
} from '@/lib/games';
import { useLobby } from '@/lib/use-lobby';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type Confirm = { kind: 'leave' | 'cancel' | 'end' } | { kind: 'remove'; player: LobbyPlayer };

const goHome = () => router.replace('/home');

/** Lobby (who joined, code to share, start) and, once started, the waiting screen of milestone 2. */
export default function GameScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const gameId = typeof id === 'string' ? id : undefined;
  const { lobby, error, loaded, refresh } = useLobby(gameId);

  if (!loaded) {
    return (
      <Screen topBar={<TopBar onLeftPress={goHome} />}>
        <LoadingView />
      </Screen>
    );
  }

  const notInGame = isNotInGameError(error);
  if (notInGame === 'removed') {
    return <EndState icon="hand-left" title={t('lobby.removedTitle')} body={t('lobby.removedBody')} />;
  }
  if (notInGame === 'gone' || !gameId) {
    return <EndState icon="help-circle" title={t('lobby.goneTitle')} body={t('lobby.goneBody')} />;
  }
  if (!lobby) {
    return (
      <Screen
        topBar={<TopBar onLeftPress={goHome} />}
        footer={<Button title={t('common.retry')} onPress={() => void refresh()} />}
      >
        <Banner message={t(errorKey(error))} testID="lobby-error" />
      </Screen>
    );
  }
  if (lobby.game.status === 'cancelled') {
    return <EndState icon="close-circle" title={t('lobby.cancelledTitle')} body={t('lobby.cancelledBody')} />;
  }
  if (lobby.game.status === 'finished') {
    return <EndState icon="trophy" title={t('lobby.finishedTitle')} body={t('lobby.finishedBody')} />;
  }
  return <LobbyView lobby={lobby} refresh={refresh} liveError={error} />;
}

function LobbyView({ lobby, refresh, liveError }: { lobby: Lobby; refresh: () => Promise<void>; liveError: unknown }) {
  const { t, i18n } = useTranslation();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { game, players, me } = lobby;
  const isAdmin = game.adminId === me;
  const running = game.status === 'running';
  const admin = players.find((p) => p.isAdmin);
  const enough = players.length >= 2;
  const coupleOk = game.mode !== 'couple' || players.length === 2;

  const run = async (action: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setConfirm(null);
      if (after) after();
      else await refresh();
    } catch (e) {
      setActionError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = () => {
    if (!confirm) return;
    if (confirm.kind === 'remove') void run(() => removePlayer(game.id, confirm.player.userId));
    else if (confirm.kind === 'leave') void run(() => leaveGame(game.id), goHome);
    else void run(() => cancelGame(game.id), goHome); // cancel (lobby) or end (running)
  };

  const dialog = confirm
    ? confirm.kind === 'remove'
      ? {
          title: t('lobby.removeConfirmTitle', { pseudo: confirm.player.pseudo }),
          message: t('lobby.removeConfirmMessage', { pseudo: confirm.player.pseudo }),
          label: t('lobby.removeConfirm'),
        }
      : confirm.kind === 'leave'
        ? { title: t('lobby.leaveConfirmTitle'), message: t('lobby.leaveConfirmMessage'), label: t('lobby.leave') }
        : confirm.kind === 'cancel'
          ? { title: t('lobby.cancelConfirmTitle'), message: t('lobby.cancelConfirmMessage'), label: t('lobby.cancel') }
          : { title: t('lobby.endConfirmTitle'), message: t('lobby.endConfirmMessage'), label: t('lobby.endGame') }
    : null;

  const endsAt = game.endsAt
    ? new Date(game.endsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
    : null;

  const footer = running ? (
    isAdmin ? (
      <Button testID="lobby-end" title={t('lobby.endGame')} variant="danger" onPress={() => setConfirm({ kind: 'end' })} />
    ) : (
      <Button testID="lobby-leave" title={t('lobby.leave')} variant="ghost" onPress={() => setConfirm({ kind: 'leave' })} />
    )
  ) : isAdmin ? (
    <>
      {!enough || !coupleOk ? (
        <AppText variant="caption" center>
          {!enough ? t('lobby.needMore') : t('lobby.coupleNeedsTwo')}
        </AppText>
      ) : null}
      <Button
        testID="lobby-start"
        title={t('lobby.start')}
        icon="flash"
        disabled={!enough || !coupleOk}
        loading={busy && !confirm}
        onPress={() => void run(() => startGame(game.id))}
      />
      <Button testID="lobby-cancel" title={t('lobby.cancel')} variant="ghost" onPress={() => setConfirm({ kind: 'cancel' })} />
    </>
  ) : (
    <>
      <AppText variant="caption" center testID="lobby-waiting">
        {t('lobby.waiting', { admin: admin?.pseudo ?? '' })}
      </AppText>
      <Button testID="lobby-leave" title={t('lobby.leave')} variant="ghost" onPress={() => setConfirm({ kind: 'leave' })} />
    </>
  );

  return (
    <Screen topBar={<TopBar title={running ? undefined : t('lobby.title')} onLeftPress={goHome} />} footer={footer}>
      {running ? (
        <View style={styles.card} testID="game-running">
          <Ionicons name="flash" size={36} color={colors.primary} />
          <AppText variant="title">{t('lobby.runningTitle')}</AppText>
          <AppText variant="muted">{t('lobby.runningBody')}</AppText>
          {endsAt ? <AppText variant="label">{t('lobby.endsAt', { time: endsAt })}</AppText> : null}
        </View>
      ) : (
        <View style={styles.card}>
          <AppText variant="label">{t('lobby.codeLabel')}</AppText>
          <AppText testID="lobby-code" style={styles.code} accessibilityLabel={game.code.split('').join(' ')}>
            {game.code}
          </AppText>
          <Button
            testID="lobby-share"
            title={t('lobby.share')}
            icon="share-social"
            variant="secondary"
            size="compact"
            onPress={() => void Share.share({ message: t('lobby.shareMessage', { code: game.code }) })}
          />
        </View>
      )}

      <View style={styles.tags}>
        {[
          t(`game.modes.${game.mode}.name`),
          t('game.intensityShort', { value: game.intensity }),
          t(`game.durations.${game.duration}`),
          t(`game.frequencies.${game.frequency}`),
        ].map((tag) => (
          <View key={tag} style={styles.tag}>
            <AppText variant="caption">{tag}</AppText>
          </View>
        ))}
      </View>

      <AppText variant="label">{t('lobby.players', { count: players.length, max: game.maxPlayers })}</AppText>
      <PlayerList
        players={players}
        me={me}
        onRemove={isAdmin && !running ? (player) => setConfirm({ kind: 'remove', player }) : undefined}
      />

      {actionError && !confirm ? <Banner message={actionError} testID="lobby-action-error" /> : null}
      {liveError && !actionError ? <Banner tone="info" message={t(errorKey(liveError))} /> : null}

      <ConfirmDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        confirmLabel={dialog?.label ?? ''}
        destructive
        loading={busy}
        error={confirm ? actionError : null}
        onConfirm={onConfirm}
        onCancel={() => {
          setConfirm(null);
          setActionError(null);
        }}
      />
    </Screen>
  );
}

function EndState({ icon, title, body }: { icon: 'hand-left' | 'help-circle' | 'close-circle' | 'trophy'; title: string; body: string }) {
  const { t } = useTranslation();
  return (
    <Screen centered footer={<Button testID="game-home" title={t('lobby.home')} onPress={goHome} />}>
      <View style={styles.end} testID="game-end-state">
        <Ionicons name={icon} size={56} color={colors.primary} />
        <AppText variant="title" center>
          {title}
        </AppText>
        <AppText variant="muted" center>
          {body}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  code: {
    fontFamily: fonts.display,
    fontSize: 56,
    lineHeight: 64,
    letterSpacing: 12,
    color: colors.primary,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  end: { alignItems: 'center', gap: spacing.lg },
});
