import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, Platform, Share, StyleSheet, View } from 'react-native';

import { AdminPanel } from '@/components/admin-panel';
import { DareCard } from '@/components/dare-card';
import { IconBadge } from '@/components/icon-badge';
import { ModeTag } from '@/components/mode-tag';
import { PlayerList } from '@/components/player-list';
import { useSafetySheets } from '@/components/safety-sheets';
import { Scoreboard } from '@/components/scoreboard';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Banner, ConfirmDialog, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { TopBar } from '@/components/ui/top-bar';
import { errorKey } from '@/lib/errors';
import {
  adminSendChallenge,
  answerChallenge,
  cancelGame,
  isNotInGameError,
  leaveGame,
  type Lobby,
  type LobbyPlayer,
  openChallenge,
  playJoker,
  ranking,
  removePlayer,
  reportChallenge,
  secondsLeft,
  setPaused,
  startGame,
  type ToValidate,
  toTime,
  validateChallenge,
} from '@/lib/games';
import { enablePushNotifications, type PushStatus } from '@/lib/push';
import { useLobby } from '@/lib/use-lobby';
import { colors, fonts, radius, spacing, touch } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

type Confirm = { kind: 'leave' | 'cancel' | 'end' } | { kind: 'remove'; player: LobbyPlayer };

// Back to the home screen already under this one (no second copy of it).
const goHome = () => router.dismissTo('/home');

/** Runs one server action at a time, then reloads the game (the server decides everything). */
function useAction(refresh: () => Promise<void>) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>, after?: () => void): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (after) after();
      else await refresh();
      return true;
    } catch (e) {
      setError(t(errorKey(e)));
      await refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

/** One screen for the whole game: lobby, game in progress (dares, scores), results. */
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
    return <Results lobby={lobby} refresh={refresh} />;
  }
  return <GameView lobby={lobby} refresh={refresh} liveError={error} />;
}

function GameView({ lobby, refresh, liveError }: { lobby: Lobby; refresh: () => Promise<void>; liveError: unknown }) {
  const { t, i18n } = useTranslation();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const { busy, error: actionError, setError: setActionError, run } = useAction(refresh);
  const [push, setPush] = useState<PushStatus | null>(null);
  const pushBusy = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const safety = useSafetySheets({ gameId: lobby.game.id, run, onNotice: setNotice, busy });

  const { game, players, me, myChallenge, toValidate, clockOffsetMs } = lobby;
  const isAdmin = game.adminId === me;
  const running = game.status === 'running';
  const mePlayer = players.find((p) => p.userId === me);
  const admin = players.find((p) => p.isAdmin);
  const enough = players.length >= 2;
  const coupleOk = game.mode !== 'couple' || players.length === 2;

  // Dares arrive by notification: set them up when the player is in a game, and
  // again when they come back from the phone's settings.
  const setUpPush = async () => {
    if (pushBusy.current) return;
    pushBusy.current = true;
    try {
      setPush(await enablePushNotifications());
    } finally {
      pushBusy.current = false;
    }
  };
  useEffect(() => {
    void setUpPush();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void setUpPush();
    });
    return () => sub.remove();
  }, []);

  const onConfirm = async () => {
    if (!confirm) return;
    const done =
      confirm.kind === 'remove'
        ? await run(() => removePlayer(game.id, confirm.player.userId))
        : confirm.kind === 'leave'
          ? await run(() => leaveGame(game.id), goHome)
          : confirm.kind === 'cancel'
            ? await run(() => cancelGame(game.id), goHome)
            : await run(() => cancelGame(game.id)); // end a running game: the results show up
    if (done) setConfirm(null);
  };

  const dialog = confirm
    ? confirm.kind === 'remove'
      ? {
          title: t('lobby.removeConfirmTitle', {
            pseudo: confirm.player.pseudo,
          }),
          message: t('lobby.removeConfirmMessage', {
            pseudo: confirm.player.pseudo,
          }),
          label: t('lobby.removeConfirm'),
        }
      : confirm.kind === 'leave'
        ? {
            title: t('lobby.leaveConfirmTitle'),
            message: t('lobby.leaveConfirmMessage'),
            label: t('lobby.leave'),
          }
        : confirm.kind === 'cancel'
          ? {
              title: t('lobby.cancelConfirmTitle'),
              message: t('lobby.cancelConfirmMessage'),
              label: t('lobby.cancel'),
            }
          : {
              title: t('lobby.endConfirmTitle'),
              message: t('lobby.endConfirmMessage'),
              label: t('lobby.endGame'),
            }
    : null;

  const endsAt = game.endsAt
    ? new Date(toTime(game.endsAt)).toLocaleTimeString(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const footer = running ? (
    isAdmin ? (
      <Button
        testID="lobby-end"
        title={t('lobby.endGame')}
        variant="ghost"
        onPress={() => setConfirm({ kind: 'end' })}
      />
    ) : (
      <Button
        testID="lobby-leave"
        title={t('lobby.leave')}
        variant="ghost"
        onPress={() => setConfirm({ kind: 'leave' })}
      />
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
      <Button
        testID="lobby-cancel"
        title={t('lobby.cancel')}
        variant="ghost"
        onPress={() => setConfirm({ kind: 'cancel' })}
      />
    </>
  ) : (
    <>
      <AppText variant="caption" center testID="lobby-waiting">
        {t('lobby.waiting', { admin: admin?.pseudo ?? '' })}
      </AppText>
      <Button
        testID="lobby-leave"
        title={t('lobby.leave')}
        variant="ghost"
        onPress={() => setConfirm({ kind: 'leave' })}
      />
    </>
  );

  return (
    <Screen topBar={<TopBar title={running ? undefined : t('lobby.title')} onLeftPress={goHome} />} footer={footer}>
      {running ? (
        <>
          <View style={styles.header} testID="game-running">
            <AppText variant="title">{t('lobby.runningTitle')}</AppText>
            <View style={styles.headerMeta}>
              <ModeTag mode={game.mode} />
              {endsAt ? <AppText variant="small">{t('lobby.endsAt', { time: endsAt })}</AppText> : null}
            </View>
          </View>

          {push && push.state !== 'enabled' && Platform.OS !== 'web' && mePlayer?.isPlaying ? (
            <PushWarning status={push} onRetry={() => void setUpPush()} />
          ) : null}

          {mePlayer?.isPlaying && (!mePlayer.paused || myChallenge) ? (
            <DareCard
              dare={myChallenge}
              mode={game.mode}
              clockOffsetMs={clockOffsetMs}
              jokerAvailable={!mePlayer.jokerUsed}
              busy={busy}
              onOpen={() => myChallenge && void run(() => openChallenge(myChallenge.id))}
              onAnswer={(accept) => myChallenge && void run(() => answerChallenge(myChallenge.id, accept))}
              onJoker={() => myChallenge && void run(() => playJoker(myChallenge.id))}
              onReport={(done) => myChallenge && void run(() => reportChallenge(myChallenge.id, done))}
              onReportWritten={() => myChallenge && safety.openDare(myChallenge.id)}
            />
          ) : null}
          {mePlayer && !mePlayer.isPlaying ? <Banner tone="info" message={t('play.gameMaster')} /> : null}

          {/* Full-day and weekend games: each player can take a break. */}
          {game.canPause && mePlayer?.isPlaying ? (
            mePlayer.paused ? (
              <View style={styles.paused} testID="paused-card">
                <Ionicons name="pause-circle" size={44} color={colors.primary} />
                <AppText variant="heading" center>
                  {t('play.pausedTitle')}
                </AppText>
                <AppText variant="muted" center>
                  {t('play.pausedBody')}
                </AppText>
                <Button
                  testID="resume"
                  title={t('play.resume')}
                  icon="play"
                  loading={busy}
                  onPress={() => void run(() => setPaused(game.id, false))}
                />
              </View>
            ) : (
              <Button
                testID="pause"
                title={t('play.pause')}
                icon="pause"
                variant="ghost"
                size="compact"
                disabled={busy}
                onPress={() => void run(() => setPaused(game.id, true))}
              />
            )
          ) : null}

          <ValidationList
            items={toValidate}
            mode={game.mode}
            busy={busy}
            onAnswer={(id, ok) => void run(() => validateChallenge(id, ok))}
          />

          {game.adminCanSend ? (
            <AdminPanel
              game={game}
              players={players}
              me={me}
              clockOffsetMs={clockOffsetMs}
              busy={busy}
              error={actionError}
              onSend={async (player, text) => {
                const done = await run(() => adminSendChallenge(game.id, player.userId, text));
                if (done) setNotice(t('admin.sent', { pseudo: player.pseudo }));
                return done;
              }}
            />
          ) : null}
          {notice ? <Banner tone="info" message={notice} testID="admin-sent" /> : null}

          <AppText variant="label">{t('play.scores')}</AppText>
          <Scoreboard players={players} me={me} shared={game.mode === 'couple'} onMore={safety.openPlayer} />
          <AppText variant="caption" center>
            {t('play.rules')}
          </AppText>
        </>
      ) : (
        <>
          <View style={styles.card}>
            <AppText variant="label">{t('lobby.codeLabel')}</AppText>
            {/* One key per digit: easy to read out loud across the room. */}
            <View
              testID="lobby-code"
              style={styles.codeRow}
              accessible
              accessibilityRole="text"
              accessibilityLabel={game.code.split('').join(' ')}
            >
              {game.code.split('').map((digit, index) => (
                <View key={`${index}-${digit}`} style={styles.key}>
                  <View style={styles.keyEdge} />
                  <View style={styles.keyFace}>
                    <AppText style={styles.keyDigit} maxFontSizeMultiplier={1}>
                      {digit}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
            <Button
              testID="lobby-share"
              title={t('lobby.share')}
              icon="share-social"
              variant="secondary"
              size="compact"
              onPress={() =>
                void Share.share({
                  message: t('lobby.shareMessage', { code: game.code }),
                })
              }
            />
          </View>

          <View style={styles.tags}>
            <ModeTag mode={game.mode} />
            {[
              t('game.intensityShort', { value: game.intensity }),
              t(`game.durations.${game.duration}`),
              t(`game.frequencies.${game.frequency}`),
            ].map((tag) => (
              <View key={tag} style={styles.tag}>
                <AppText variant="caption">{tag}</AppText>
              </View>
            ))}
          </View>

          <AppText variant="label">
            {t('lobby.players', {
              count: players.length,
              max: game.maxPlayers,
            })}
          </AppText>
          <PlayerList
            players={players}
            me={me}
            onRemove={isAdmin ? (player) => setConfirm({ kind: 'remove', player }) : undefined}
            onMore={safety.openPlayer}
          />
          {notice ? <Banner tone="info" message={notice} testID="safety-notice" /> : null}
        </>
      )}

      {actionError && !confirm ? <Banner message={actionError} testID="lobby-action-error" /> : null}
      {liveError && !actionError ? <Banner tone="info" message={t(errorKey(liveError))} /> : null}
      {safety.sheets}

      <ConfirmDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message ?? ''}
        confirmLabel={dialog?.label ?? ''}
        destructive
        loading={busy}
        error={confirm ? actionError : null}
        onConfirm={() => void onConfirm()}
        onCancel={() => {
          setConfirm(null);
          setActionError(null);
        }}
      />
    </Screen>
  );
}

/** Without notifications the player only sees a dare by opening the app: say so, and how to fix it. */
function PushWarning({ status, onRetry }: { status: PushStatus; onRetry: () => void }) {
  const { t } = useTranslation();
  if (status.state === 'enabled') return null;
  const denied = status.state === 'denied';
  return (
    <View style={styles.pushWarning} testID="push-warning">
      <Banner tone="info" message={denied ? t('play.pushDenied') : t('play.pushUnavailable')} />
      {!denied && __DEV__ ? <AppText variant="caption">{status.reason}</AppText> : null}
      {denied ? (
        <Button
          testID="push-fix"
          title={status.canAsk ? t('play.pushEnable') : t('play.pushSettings')}
          icon="notifications"
          variant="secondary"
          size="compact"
          onPress={() => (status.canAsk ? onRetry() : void Linking.openSettings())}
        />
      ) : null}
    </View>
  );
}

function Results({ lobby, refresh }: { lobby: Lobby; refresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction(refresh);
  const [notice, setNotice] = useState<string | null>(null);
  const safety = useSafetySheets({ gameId: lobby.game.id, run, onNotice: setNotice, busy });
  const { game, myChallenge, toValidate, clockOffsetMs } = lobby;
  const couple = game.mode === 'couple';
  const ranked = ranking(lobby.players.filter((p) => p.isPlaying));
  const top = ranked[0];
  const tie = ranked.length > 1 && ranked[1].score === top?.score;

  // "Last call": a few minutes to report the dares accepted before the end and
  // to confirm the others'. The server refuses anything after that.
  const lastCallSeconds = secondsLeft(game.lastCallUntil, clockOffsetMs);
  const pendingDare =
    myChallenge && (myChallenge.status === 'accepted' || myChallenge.status === 'awaiting_validation')
      ? myChallenge
      : null;
  const lastCall = lastCallSeconds > 0 && (pendingDare !== null || toValidate.length > 0);

  // Refresh when the last call closes, so the final scores show without a tap.
  useEffect(() => {
    if (!lastCall) return undefined;
    const timer = setTimeout(() => void refresh(), (lastCallSeconds + 2) * 1000);
    return () => clearTimeout(timer);
  }, [lastCall, lastCallSeconds, refresh]);

  return (
    <Screen footer={<Button testID="game-home" title={t('lobby.home')} onPress={goHome} />}>
      <View style={styles.end} testID="game-results">
        <IconBadge icon="trophy" />
        <AppText variant="heading" center style={styles.endKicker}>
          {t('play.resultsTitle')}
        </AppText>
        {!couple && top && !lastCall ? (
          <AppText variant="hero" center style={styles.winner}>
            {tie ? t('play.tie') : t('play.winner', { pseudo: top.pseudo })}
          </AppText>
        ) : null}
      </View>

      {lastCall ? (
        <View style={styles.lastCall} testID="last-call">
          <Banner
            tone="info"
            message={t('play.lastCall', {
              minutes: Math.max(1, Math.ceil(lastCallSeconds / 60)),
            })}
          />
          {pendingDare ? (
            <DareCard
              dare={pendingDare}
              mode={lobby.game.mode}
              clockOffsetMs={clockOffsetMs}
              jokerAvailable={false}
              busy={busy}
              onOpen={() => undefined}
              onAnswer={() => undefined}
              onJoker={() => undefined}
              onReport={(done) => void run(() => reportChallenge(pendingDare.id, done))}
              onReportWritten={() => safety.openDare(pendingDare.id)}
            />
          ) : null}
          <ValidationList
            items={toValidate}
            mode={lobby.game.mode}
            busy={busy}
            onAnswer={(id, ok) => void run(() => validateChallenge(id, ok))}
          />
          {error ? <Banner message={error} testID="results-error" /> : null}
        </View>
      ) : null}

      <Scoreboard players={lobby.players} me={lobby.me} shared={couple} final onMore={safety.openPlayer} />
      {notice ? <Banner tone="info" message={notice} testID="safety-notice" /> : null}
      {error && !lastCall ? <Banner message={error} testID="results-error" /> : null}
      <AppText variant="caption" center>
        {t('play.rules')}
      </AppText>
      {safety.sheets}
    </Screen>
  );
}

/** Dares done with (or in front of) another player: someone else confirms them. */
function ValidationList({
  items,
  mode,
  busy,
  onAnswer,
}: {
  items: ToValidate[];
  mode: GameMode;
  busy: boolean;
  onAnswer: (id: string, success: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {items.map((item) => {
        // Sneaky: the target only learns about the mission now.
        const secret = mode === 'sneaky' && item.isTarget;
        return (
          <View key={item.id} style={styles.validation} testID="validation-card">
            <AppText variant="label">
              {secret
                ? t('play.validateSecretTitle', { performer: item.performer })
                : item.written
                  ? t('play.validateWrittenTitle', { performer: item.performer })
                  : t('play.validateTitle', { performer: item.performer })}
            </AppText>
            <AppText style={styles.validationText}>{item.text}</AppText>
            <AppText variant="muted">
              {secret
                ? t('play.validateSecretQuestion')
                : item.isTarget
                  ? t('play.validateQuestionTarget')
                  : t('play.validateQuestion')}
            </AppText>
            <View style={styles.row}>
              <Button
                testID="validate-yes"
                title={t('play.validateYes')}
                size="compact"
                disabled={busy}
                style={styles.flex}
                onPress={() => onAnswer(item.id, true)}
              />
              <Button
                testID="validate-no"
                title={t('play.validateNo')}
                size="compact"
                variant="secondary"
                disabled={busy}
                style={styles.flex}
                onPress={() => onAnswer(item.id, false)}
              />
            </View>
          </View>
        );
      })}
    </>
  );
}

function EndState({
  icon,
  title,
  body,
}: {
  icon: 'hand-left' | 'help-circle' | 'close-circle';
  title: string;
  body: string;
}) {
  const { t } = useTranslation();
  return (
    <Screen centered footer={<Button testID="game-home" title={t('lobby.home')} onPress={goHome} />}>
      <View style={styles.end} testID="game-end-state">
        <IconBadge icon={icon} size={84} />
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

const KEY = 64;

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  headerMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  card: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  // The join code: four buzzer keys.
  codeRow: { flexDirection: 'row', gap: spacing.sm },
  key: { width: KEY, height: KEY + touch.buttonDepth + 2 },
  keyEdge: {
    position: 'absolute',
    top: touch.buttonDepth + 2,
    width: KEY,
    height: KEY + 6,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  keyFace: {
    width: KEY,
    height: KEY + 6,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyDigit: { fontFamily: fonts.black, fontSize: 40, lineHeight: 46, color: colors.onPrimary },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  tag: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  // Someone's dare to confirm: a pink mark, it needs an answer.
  validation: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
  },
  validationText: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 25 },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  end: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl },
  endKicker: { color: colors.textMuted },
  winner: { color: colors.primary },
  lastCall: { gap: spacing.md },
  paused: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  pushWarning: { gap: spacing.sm },
});
