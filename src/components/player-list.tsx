import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/top-bar';
import type { LobbyPlayer } from '@/lib/games';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type PlayerListProps = {
  players: LobbyPlayer[];
  me: string;
  /** Shown to the admin, for everyone but themselves. */
  onRemove?: (player: LobbyPlayer) => void;
  /** "Report or block": for everyone but me. */
  onMore?: (player: LobbyPlayer) => void;
};

/** Participants with their photo (or initial) and role. Never shows the gender. */
export function PlayerList({ players, me, onRemove, onMore }: PlayerListProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.list} testID="player-list">
      {players.map((player, index) => {
        const isMe = player.userId === me;
        return (
          <View
            key={player.userId}
            style={[styles.row, index > 0 && styles.divider]}
            testID={`player-${player.pseudo}`}
          >
            <Avatar pseudo={player.pseudo} path={player.avatarPath} size={44} />
            <View style={styles.text}>
              <AppText numberOfLines={1} style={styles.name}>
                {player.pseudo}
                {isMe ? <AppText variant="muted">{` (${t('lobby.you')})`}</AppText> : null}
              </AppText>
              {player.isAdmin ? (
                <AppText variant="caption" style={styles.role}>
                  {player.isPlaying ? t('lobby.admin') : `${t('lobby.admin')} · ${t('lobby.gameMaster')}`}
                </AppText>
              ) : null}
            </View>
            {onMore && !isMe ? (
              <IconButton
                testID={`more-${player.pseudo}`}
                icon="ellipsis-horizontal"
                accessibilityLabel={t('safety.moreFor', { pseudo: player.pseudo })}
                onPress={() => onMore(player)}
              />
            ) : null}
            {onRemove && !isMe && !player.isAdmin ? (
              <IconButton
                testID={`remove-${player.pseudo}`}
                icon="close"
                accessibilityLabel={t('lobby.remove', { pseudo: player.pseudo })}
                onPress={() => onRemove(player)}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.semi },
  role: { color: colors.primary },
});
