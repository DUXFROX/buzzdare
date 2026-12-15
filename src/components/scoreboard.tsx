import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/top-bar';
import { type LobbyPlayer, ranking } from '@/lib/games';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

const MEDALS = ['🥇', '🥈', '🥉'];

export function formatScore(score: number, language: string): string {
  return score.toLocaleString(language, { maximumFractionDigits: 1 });
}

type ScoreboardProps = {
  players: LobbyPlayer[];
  me: string;
  /** Couple mode: one shared score instead of a ranking. */
  shared?: boolean;
  /** End of the game: medals for the top 3. */
  final?: boolean;
  /** "Report or block": for everyone but me. */
  onMore?: (player: LobbyPlayer) => void;
};

/** Scores: success 1, failed 0.5, passed or missed 0. Only players who play are ranked. */
export function Scoreboard({ players, me, shared, final, onMore }: ScoreboardProps) {
  const { t, i18n } = useTranslation();
  const playing = players.filter((p) => p.isPlaying);

  if (shared) {
    const total = playing.reduce((sum, p) => sum + p.score, 0);
    return (
      <View style={styles.shared} testID="scoreboard-shared">
        <AppText variant="label">{t('play.coupleScore')}</AppText>
        <AppText style={styles.sharedScore}>{formatScore(total, i18n.language)}</AppText>
      </View>
    );
  }

  return (
    <View style={styles.list} testID="scoreboard">
      {ranking(playing).map((player) => {
        // Equal scores share the same rank (and medal).
        const rank = 1 + playing.filter((other) => other.score > player.score).length;
        return (
          <View key={player.userId} style={[styles.row, player.userId === me && styles.me]}>
            <AppText style={styles.rank}>{final && rank <= 3 ? MEDALS[rank - 1] : String(rank)}</AppText>
            <Avatar pseudo={player.pseudo} path={player.avatarPath} size={36} />
            <AppText numberOfLines={1} style={styles.name}>
              {player.pseudo}
              {player.userId === me ? <AppText variant="muted">{` (${t('lobby.you')})`}</AppText> : null}
              {player.paused ? <AppText variant="muted">{` · ${t('admin.paused')}`}</AppText> : null}
            </AppText>
            <AppText style={styles.score} testID={`score-${player.pseudo}`}>
              {t('play.points', {
                score: formatScore(player.score, i18n.language),
              })}
            </AppText>
            {onMore && player.userId !== me ? (
              <IconButton
                testID={`score-more-${player.pseudo}`}
                icon="ellipsis-horizontal"
                accessibilityLabel={t('safety.moreFor', { pseudo: player.pseudo })}
                onPress={() => onMore(player)}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  me: { borderWidth: 1, borderColor: colors.primary },
  rank: {
    width: 28,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 18,
  },
  name: { flex: 1 },
  score: { fontFamily: fonts.displaySemi, fontSize: 18, color: colors.primary },
  shared: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  // Big numbers need their own line height (the default one is for body text,
  // otherwise the number overlaps the label above it).
  sharedScore: {
    fontFamily: fonts.display,
    fontSize: 48,
    lineHeight: 58,
    color: colors.accent,
  },
});
