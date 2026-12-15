import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { type MyChallenge, secondsLeft } from '@/lib/games';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

type DareCardProps = {
  dare: MyChallenge | null;
  /** The game's mode: secret missions (Sneaky) and duels read differently. */
  mode: GameMode;
  clockOffsetMs: number;
  jokerAvailable: boolean;
  busy: boolean;
  onOpen: () => void;
  onAnswer: (accept: boolean) => void;
  onJoker: () => void;
  onReport: (done: boolean) => void;
  /** Report a dare the admin wrote (the server cancels it if not finished). */
  onReportWritten?: () => void;
};

/** Re-renders every second while a countdown is shown. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds} s`;
}

/** The player's dare: waiting, buzzed, revealed (60 s), accepted, waiting for a confirmation. */
export function DareCard({
  dare,
  mode,
  clockOffsetMs,
  jokerAvailable,
  busy,
  onOpen,
  onAnswer,
  onJoker,
  onReport,
  onReportWritten,
}: DareCardProps) {
  const { t } = useTranslation();
  const ticking = dare?.status === 'sent' || dare?.status === 'opened';
  const now = useNow(ticking);

  if (!dare) {
    return (
      <View style={styles.card} testID="dare-waiting">
        <Ionicons name="hourglass-outline" size={32} color={colors.textMuted} />
        <AppText variant="heading" center>
          {t('play.nextSoon')}
        </AppText>
        <AppText variant="muted" center>
          {t('play.keepPhone')}
        </AppText>
      </View>
    );
  }

  if (dare.status === 'sent') {
    const left = secondsLeft(dare.openDeadline, clockOffsetMs, now);
    return (
      <View style={[styles.card, styles.buzz]} testID="dare-buzzed">
        <Ionicons name="flash" size={44} color={colors.primary} />
        <AppText variant="title" center>
          {t('play.buzzed')}
        </AppText>
        {dare.duel ? (
          <AppText variant="heading" center style={styles.partner} testID="dare-duel-buzz">
            {t('play.duelBuzz')}
          </AppText>
        ) : null}
        {dare.fromAdmin ? <AppText variant="label">{t('play.fromAdmin')}</AppText> : null}
        <Button testID="dare-open" title={t('play.open')} icon="eye" loading={busy} onPress={onOpen} />
        <AppText variant="caption" center>
          {t('play.openWithin', { time: formatSeconds(left) })}
        </AppText>
      </View>
    );
  }

  const text = (
    <AppText testID="dare-text" style={styles.dareText}>
      {dare.text ?? ''}
    </AppText>
  );
  const secret = mode === 'sneaky' && dare.target !== null && !dare.duel;
  const partner = dare.target ? (
    <AppText variant="label" style={styles.partner} testID="dare-partner">
      {dare.duel
        ? t('play.duelAgainst', { pseudo: dare.target.pseudo })
        : secret
          ? t('play.secretTarget', { pseudo: dare.target.pseudo })
          : t('play.withPlayer', { pseudo: dare.target.pseudo })}
    </AppText>
  ) : dare.written ? (
    <View style={styles.written}>
      <AppText variant="label" style={styles.partner} testID="dare-written">
        {t('play.written')}
      </AppText>
      {onReportWritten ? (
        <Button
          testID="dare-report-written"
          title={t('safety.reportDare')}
          icon="flag-outline"
          variant="ghost"
          size="compact"
          onPress={onReportWritten}
        />
      ) : null}
    </View>
  ) : null;
  const secretHint =
    secret && dare.target ? (
      <AppText variant="muted" center>
        {t('play.secretHint', { pseudo: dare.target.pseudo })}
      </AppText>
    ) : null;

  if (dare.status === 'opened') {
    const left = secondsLeft(dare.answerDeadline, clockOffsetMs, now);
    const over = left === 0;
    return (
      <View style={[styles.card, styles.buzz]} testID="dare-opened">
        {partner}
        {text}
        {secretHint}
        <AppText testID="dare-timer" style={[styles.timer, left <= 10 && styles.timerUrgent]}>
          {over ? t('play.timeUp') : t('play.timeLeft', { seconds: left })}
        </AppText>
        <Button
          testID="dare-accept"
          title={t('play.accept')}
          icon="checkmark-circle"
          disabled={over}
          loading={busy}
          onPress={() => onAnswer(true)}
        />
        <Button
          testID="dare-decline"
          title={t('play.decline')}
          variant="secondary"
          disabled={busy}
          onPress={() => onAnswer(false)}
        />
        {jokerAvailable && !over ? (
          <Button
            testID="dare-joker"
            title={t('play.joker')}
            icon="shuffle"
            variant="ghost"
            size="compact"
            disabled={busy}
            onPress={onJoker}
          />
        ) : null}
      </View>
    );
  }

  if (dare.status === 'accepted' && dare.duel && dare.target) {
    // Duel: both players say who won; the opponent must have accepted the duel first.
    const ready = dare.duel.opponentStatus === 'accepted' || dare.duel.opponentStatus === 'awaiting_validation';
    return (
      <View style={styles.card} testID="dare-duel">
        {partner}
        {text}
        <AppText variant="heading" center>
          {t('play.duelWho')}
        </AppText>
        {dare.duel.opponentAnswered ? (
          <AppText variant="muted" center>
            {t('play.duelOpponentAnswered', { pseudo: dare.target.pseudo })}
          </AppText>
        ) : null}
        {!ready ? (
          <AppText variant="muted" center testID="dare-duel-wait">
            {t('play.duelWaitOpponent', { pseudo: dare.target.pseudo })}
          </AppText>
        ) : null}
        <Button
          testID="dare-duel-won"
          title={t('play.duelWon')}
          icon="trophy"
          disabled={!ready}
          loading={busy}
          onPress={() => onReport(true)}
        />
        <Button
          testID="dare-duel-lost"
          title={t('play.duelLost')}
          variant="secondary"
          disabled={!ready || busy}
          onPress={() => onReport(false)}
        />
        <AppText variant="caption" center>
          {t('play.duelRules')}
        </AppText>
      </View>
    );
  }

  if (dare.status === 'accepted') {
    return (
      <View style={styles.card} testID="dare-accepted">
        {partner}
        {text}
        <AppText variant="heading" center>
          {t('play.didYouDoIt')}
        </AppText>
        <Button testID="dare-done" title={t('play.done')} icon="trophy" loading={busy} onPress={() => onReport(true)} />
        <Button
          testID="dare-failed"
          title={t('play.notDone')}
          variant="secondary"
          disabled={busy}
          onPress={() => onReport(false)}
        />
      </View>
    );
  }

  // awaiting_validation
  return (
    <View style={styles.card} testID="dare-awaiting">
      {partner}
      {text}
      {dare.duel && dare.target ? (
        <>
          <AppText variant="heading" center>
            {dare.duel.myClaim ? t('play.duelYouSaidWon') : t('play.duelYouSaidLost')}
          </AppText>
          <AppText variant="muted" center>
            {t('play.duelWaitingAnswer', { pseudo: dare.target.pseudo })}
          </AppText>
        </>
      ) : (
        <AppText variant="muted" center>
          {dare.target
            ? t('play.waitingConfirmation', { pseudo: dare.target.pseudo })
            : dare.written
              ? t('play.waitingConfirmationAdmin')
              : t('play.waitingConfirmationAny')}
        </AppText>
      )}
    </View>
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
  buzz: { borderColor: colors.primary, borderWidth: 2 },
  dareText: { fontFamily: fonts.displaySemi, fontSize: 24, lineHeight: 31, textAlign: 'center', color: colors.text },
  partner: { color: colors.accent },
  written: { alignItems: 'center', gap: spacing.xs },
  timer: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: colors.primary },
  timerUrgent: { color: colors.danger },
});
