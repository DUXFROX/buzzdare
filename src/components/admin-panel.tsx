import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/chip-group';
import { ActionSheet, Banner } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/text-field';
import { COOLDOWN_CHOICES, type LobbyGame, type LobbyPlayer, secondsLeft, WRITTEN_DARE_MAX } from '@/lib/games';
import { colors, radius, spacing } from '@/theme/tokens';

type AdminPanelProps = {
  game: LobbyGame;
  players: LobbyPlayer[];
  me: string;
  clockOffsetMs: number;
  busy: boolean;
  /** Last server error (shown in the writing box while it is open). */
  error: string | null;
  /** Sends a surprise dare (no text) or a written one; true when it went through. */
  onSend: (player: LobbyPlayer, text?: string) => Promise<boolean>;
  onCooldown: (minutes: number) => void;
};

type CooldownValue = `${(typeof COOLDOWN_CHOICES)[number]}`;

function formatWait(total: number): string {
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The admin's tools when they send dares ("I decide", or the roles that send):
 * buzz a chosen player with a surprise dare or, when allowed, a dare they write.
 * The server checks everything again (who may send, cooldown, the text).
 */
export function AdminPanel({ game, players, me, clockOffsetMs, busy, error, onSend, onCooldown }: AdminPanelProps) {
  const { t } = useTranslation();
  const [choosing, setChoosing] = useState<LobbyPlayer | null>(null);
  const [writing, setWriting] = useState<LobbyPlayer | null>(null);
  const [text, setText] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const playing = players.filter((p) => p.isPlaying);
  const waiting = playing.some((p) => secondsLeft(p.availableAt, clockOffsetMs, now) > 0);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const buzz = (player: LobbyPlayer) => {
    if (game.adminCanWrite && player.userId !== me) setChoosing(player);
    else void onSend(player);
  };

  const sendWritten = async () => {
    if (!writing) return;
    if (await onSend(writing, text.trim())) {
      setWriting(null);
      setText('');
    }
  };

  const cooldownChoices = COOLDOWN_CHOICES.map((minutes) => ({
    value: String(minutes) as CooldownValue,
    label: minutes === 0 ? t('admin.cooldownNone') : t('admin.cooldownMinutes', { count: minutes }),
  }));

  return (
    <View style={styles.panel} testID="admin-panel">
      <AppText variant="heading">{t('admin.title')}</AppText>
      <AppText variant="muted">{game.frequency === 'admin' ? t('admin.bodyDecide') : t('admin.bodyExtra')}</AppText>

      {playing.map((player) => {
        const wait = secondsLeft(player.availableAt, clockOffsetMs, now);
        const status = player.paused
          ? t('admin.paused')
          : player.busy
            ? t('admin.busy')
            : wait > 0
              ? t('admin.cooldown', { time: formatWait(wait) })
              : t('admin.ready');
        const blocked = player.paused || player.busy === true || wait > 0;
        return (
          <View key={player.userId} style={styles.row} testID={`admin-player-${player.pseudo}`}>
            <Avatar pseudo={player.pseudo} path={player.avatarPath} size={36} />
            <View style={styles.flex}>
              <AppText numberOfLines={1}>
                {player.userId === me ? t('admin.you', { pseudo: player.pseudo }) : player.pseudo}
              </AppText>
              <AppText variant="caption">{status}</AppText>
            </View>
            <Button
              testID={`admin-buzz-${player.pseudo}`}
              title={t('admin.buzz')}
              icon="flash"
              size="compact"
              disabled={blocked || busy}
              onPress={() => buzz(player)}
            />
          </View>
        );
      })}

      <ChipGroup<CooldownValue>
        label={t('admin.cooldownLabel')}
        choices={cooldownChoices}
        value={String(game.adminCooldownMinutes) as CooldownValue}
        onChange={(value) => onCooldown(Number(value))}
        testIDPrefix="admin-cooldown"
      />

      <ActionSheet
        visible={choosing !== null}
        title={choosing ? t('admin.chooseTitle', { pseudo: choosing.pseudo }) : undefined}
        actions={
          choosing
            ? [
                { key: 'surprise', label: t('admin.surprise'), onPress: () => void onSend(choosing) },
                { key: 'write', label: t('admin.write'), onPress: () => setWriting(choosing) },
              ]
            : []
        }
        onClose={() => setChoosing(null)}
      />

      <Modal visible={writing !== null} transparent animationType="fade" onRequestClose={() => setWriting(null)}>
        {/* Near the top of the screen: the keyboard never covers the box. */}
        <View style={styles.backdrop}>
          <View style={styles.dialog} accessibilityViewIsModal testID="admin-write">
            <AppText variant="heading">{t('admin.writeTitle', { pseudo: writing?.pseudo ?? '' })}</AppText>
            <TextField
              testID="admin-write-text"
              label={t('admin.writeLabel')}
              hint={t('admin.writeHint')}
              placeholder={t('admin.writePlaceholder')}
              value={text}
              onChangeText={setText}
              maxLength={WRITTEN_DARE_MAX}
              multiline
              autoFocus
              style={styles.input}
            />
            <AppText variant="caption" style={styles.counter}>
              {text.trim().length}/{WRITTEN_DARE_MAX}
            </AppText>
            {error ? <Banner message={error} testID="admin-write-error" /> : null}
            <Button
              testID="admin-write-send"
              title={t('admin.send')}
              icon="send"
              loading={busy}
              disabled={text.trim().length < 5}
              onPress={() => void sendWritten()}
            />
            <Button title={t('common.cancel')} variant="ghost" disabled={busy} onPress={() => setWriting(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-start',
    paddingHorizontal: spacing.xl,
    paddingTop: 72,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  input: { minHeight: 88, textAlignVertical: 'top' },
  counter: { textAlign: 'right' },
});
