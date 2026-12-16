import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/top-bar';
import { type LobbyPlayer, ranking } from '@/lib/games';
import { colors, fonts, modeColors, radius, spacing } from '@/theme/tokens';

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
      {ranking(playing).map((player, index) => {
        // Equal scores share the same rank (and medal).
        const rank = 1 + playing.filter((other) => other.score > player.score).length;
        return (
          <View
            key={player.userId}
            style={[styles.row, index > 0 && styles.divider, player.userId === me && styles.me]}
          >
            <AppText style={[styles.rank, rank === 1 && styles.rankFirst]}>
              {final && rank <= 3 ? MEDALS[rank - 1] : String(rank)}
            </AppText>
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
  // One panel, rows split by hairlines: a leaderboard, not a pile of cards.
  list: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  // Me: a yellow mark on the left edge.
  me: {
    backgroundColor: colors.surfaceRaised,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
    paddingLeft: spacing.lg - 4,
  },
  rank: {
    width: 26,
    textAlign: 'center',
    fontFamily: fonts.black,
    fontSize: 18,
    lineHeight: 22,
    color: colors.textSubtle,
  },
  rankFirst: { color: colors.primary },
  name: { flex: 1, fontFamily: fonts.semi },
  score: { fontFamily: fonts.black, fontSize: 19, lineHeight: 24, color: colors.primary },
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
    fontFamily: fonts.black,
    fontSize: 56,
    lineHeight: 64,
    color: modeColors.couple,
  },
});
