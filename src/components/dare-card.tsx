import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { type MyChallenge, secondsLeft } from '@/lib/games';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type DareCardProps = {
  dare: MyChallenge | null;
  clockOffsetMs: number;
  jokerAvailable: boolean;
  busy: boolean;
  onOpen: () => void;
  onAnswer: (accept: boolean) => void;
  onJoker: () => void;
  onReport: (done: boolean) => void;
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
  clockOffsetMs,
  jokerAvailable,
  busy,
  onOpen,
  onAnswer,
  onJoker,
  onReport,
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
  const partner = dare.target ? (
    <AppText variant="label" style={styles.partner}>
      {t('play.withPlayer', { pseudo: dare.target.pseudo })}
    </AppText>
  ) : null;

  if (dare.status === 'opened') {
    const left = secondsLeft(dare.answerDeadline, clockOffsetMs, now);
    const over = left === 0;
    return (
      <View style={[styles.card, styles.buzz]} testID="dare-opened">
        {partner}
        {text}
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
      <AppText variant="muted" center>
        {dare.target ? t('play.waitingConfirmation', { pseudo: dare.target.pseudo }) : t('play.waitingConfirmationAny')}
      </AppText>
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
  timer: { fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: colors.primary },
  timerUrgent: { color: colors.danger },
});
