import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Buzzer } from '@/components/buzzer';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { type MyChallenge, secondsLeft } from '@/lib/games';
import { colors, fonts, modeColors, radius, spacing } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

type DareCardProps = {
  dare: MyChallenge | null;
  /** The game's mode: its color, and secret missions (Sneaky) and duels read differently. */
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

/** Seconds a player has to accept or pass, once the dare is open (server rule). */
const DECIDE_SECONDS = 60;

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

type IconName = ComponentProps<typeof Ionicons>['name'];

/** A line on the card saying who else is in it (partner, target, opponent, the admin). */
function CardTag({ icon, text, testID }: { icon: IconName; text: string; testID?: string }) {
  return (
    <View style={styles.tag}>
      <Ionicons name={icon} size={16} color={colors.onPaper} />
      <AppText style={styles.tagText} testID={testID} numberOfLines={2}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * The dare itself, printed on a card like a dare deck: the mode's color on top, the text
 * in big type, who else is involved, and an optional footer (the 60-second bar).
 */
function PaperCard({ mode, text, tag, footer }: { mode: GameMode; text: string; tag?: ReactNode; footer?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={styles.paper}>
      <View style={[styles.modeStrip, { backgroundColor: modeColors[mode] }]}>
        <AppText style={styles.modeName}>{t(`game.modes.${mode}.name`)}</AppText>
        <Ionicons name="flash" size={16} color={colors.onPaper} />
      </View>
      <View style={styles.paperBody}>
        {tag}
        <AppText testID="dare-text" style={styles.dareText}>
          {text}
        </AppText>
      </View>
      {footer}
    </View>
  );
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
      <View style={styles.waiting} testID="dare-waiting">
        <View style={styles.waitingIcon}>
          <Ionicons name="flash-outline" size={28} color={colors.textMuted} />
        </View>
        <View style={styles.waitingText}>
          <AppText variant="heading">{t('play.nextSoon')}</AppText>
          <AppText variant="small">{t('play.keepPhone')}</AppText>
        </View>
      </View>
    );
  }

  if (dare.status === 'sent') {
    const left = secondsLeft(dare.openDeadline, clockOffsetMs, now);
    return (
      <View style={[styles.buzz, { backgroundColor: modeColors[mode] }]} testID="dare-buzzed">
        <AppText style={styles.buzzTitle} accessibilityRole="header">
          {t('play.buzzed')}
        </AppText>
        {dare.duel ? (
          <AppText style={styles.buzzLine} testID="dare-duel-buzz">
            {t('play.duelBuzz')}
          </AppText>
        ) : null}
        {dare.fromAdmin ? <AppText style={styles.buzzLine}>{t('play.fromAdmin')}</AppText> : null}
        <Buzzer testID="dare-open" label={t('play.open')} loading={busy} onPress={onOpen} />
        <AppText style={styles.buzzCaption}>{t('play.openWithin', { time: formatSeconds(left) })}</AppText>
      </View>
    );
  }

  const secret = mode === 'sneaky' && dare.target !== null && !dare.duel;
  const tag = dare.target ? (
    <CardTag
      testID="dare-partner"
      icon={dare.duel ? 'flash' : secret ? 'eye-off' : 'people'}
      text={
        dare.duel
          ? t('play.duelAgainst', { pseudo: dare.target.pseudo })
          : secret
            ? t('play.secretTarget', { pseudo: dare.target.pseudo })
            : t('play.withPlayer', { pseudo: dare.target.pseudo })
      }
    />
  ) : dare.written ? (
    <View style={styles.writtenRow}>
      <CardTag testID="dare-written" icon="create" text={t('play.written')} />
      {onReportWritten ? (
        <Pressable
          testID="dare-report-written"
          accessibilityRole="button"
          accessibilityLabel={t('safety.reportDare')}
          onPress={onReportWritten}
          hitSlop={10}
          style={({ pressed }) => [styles.report, pressed && styles.reportPressed]}
        >
          <Ionicons name="flag-outline" size={15} color={colors.onPaper} />
          <AppText style={styles.reportText}>{t('safety.reportDare')}</AppText>
        </Pressable>
      ) : null}
    </View>
  ) : null;
  const secretHint =
    secret && dare.target ? (
      <AppText variant="small" center>
        {t('play.secretHint', { pseudo: dare.target.pseudo })}
      </AppText>
    ) : null;
  const text = dare.text ?? '';

  if (dare.status === 'opened') {
    const left = secondsLeft(dare.answerDeadline, clockOffsetMs, now);
    const over = left === 0;
    const urgent = left <= 10;
    const share = Math.max(0, Math.min(1, left / DECIDE_SECONDS));
    return (
      <View style={styles.stack} testID="dare-opened">
        <PaperCard
          mode={mode}
          text={text}
          tag={tag}
          footer={
            <View style={styles.timerRow}>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    { width: `${share * 100}%`, backgroundColor: urgent ? colors.danger : modeColors[mode] },
                  ]}
                />
              </View>
              <AppText testID="dare-timer" style={[styles.timer, urgent && styles.timerUrgent]}>
                {over ? t('play.timeUp') : t('play.timeLeft', { seconds: left })}
              </AppText>
            </View>
          }
        />
        {secretHint}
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
      <View style={styles.stack} testID="dare-duel">
        <PaperCard mode={mode} text={text} tag={tag} />
        <AppText variant="heading" center>
          {t('play.duelWho')}
        </AppText>
        {dare.duel.opponentAnswered ? (
          <AppText variant="small" center>
            {t('play.duelOpponentAnswered', { pseudo: dare.target.pseudo })}
          </AppText>
        ) : null}
        {!ready ? (
          <AppText variant="small" center testID="dare-duel-wait">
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
      <View style={styles.stack} testID="dare-accepted">
        <PaperCard mode={mode} text={text} tag={tag} />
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
    <View style={styles.stack} testID="dare-awaiting">
      <PaperCard mode={mode} text={text} tag={tag} />
      <View style={styles.awaiting}>
        <Ionicons name="time-outline" size={22} color={colors.textMuted} />
        <View style={styles.awaitingText}>
          {dare.duel && dare.target ? (
            <>
              <AppText variant="label">
                {dare.duel.myClaim ? t('play.duelYouSaidWon') : t('play.duelYouSaidLost')}
              </AppText>
              <AppText variant="small">{t('play.duelWaitingAnswer', { pseudo: dare.target.pseudo })}</AppText>
            </>
          ) : (
            <AppText variant="small">
              {dare.target
                ? t('play.waitingConfirmation', { pseudo: dare.target.pseudo })
                : dare.written
                  ? t('play.waitingConfirmationAdmin')
                  : t('play.waitingConfirmationAny')}
            </AppText>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },

  // Waiting for the next buzz: quiet.
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  waitingIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingText: { flex: 1, gap: spacing.xs },

  // The buzz: the loud moment, in the mode's color.
  buzz: {
    alignItems: 'center',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.lg,
    gap: spacing.xs,
  },
  buzzTitle: {
    fontFamily: fonts.black,
    fontSize: 40,
    lineHeight: 42,
    letterSpacing: -1,
    color: colors.onPrimary,
    textAlign: 'center',
  },
  buzzLine: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.onPrimary, textAlign: 'center' },
  buzzCaption: { fontFamily: fonts.semi, fontSize: 14, lineHeight: 19, color: colors.onPrimary, opacity: 0.75 },

  // The dare card: printed paper, slightly tilted like a card just dealt.
  paper: {
    borderRadius: radius.lg,
    backgroundColor: colors.paper,
    overflow: 'hidden',
    transform: [{ rotate: '-1.2deg' }],
    borderBottomWidth: 6,
    borderBottomColor: colors.ink,
  },
  modeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  modeName: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.onPaper },
  paperBody: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  dareText: { fontFamily: fonts.bold, fontSize: 25, lineHeight: 31, letterSpacing: -0.3, color: colors.onPaper },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(23,11,51,0.08)',
    maxWidth: '100%',
  },
  tagText: { fontFamily: fonts.semi, fontSize: 14, lineHeight: 19, color: colors.onPaper, flexShrink: 1 },
  writtenRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  report: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, opacity: 0.75 },
  reportPressed: { opacity: 0.45 },
  reportText: {
    fontFamily: fonts.semi,
    fontSize: 14,
    lineHeight: 19,
    color: colors.onPaper,
    textDecorationLine: 'underline',
  },

  // The 60-second bar under the text.
  timerRow: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.sm },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(23,11,51,0.1)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  timer: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.onPaper },
  timerUrgent: { color: colors.dangerOnPaper },

  awaiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  awaitingText: { flex: 1, gap: 2 },
});
