import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { colors, fonts, modeColors, radius, spacing } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

/** The game's mode as a pill in its own color: the same color as its dare cards. */
export function ModeTag({ mode, testID }: { mode: GameMode; testID?: string }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.tag, { backgroundColor: modeColors[mode] }]} testID={testID}>
      <AppText style={styles.text}>{t(`game.modes.${mode}.name`)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  text: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.onPaper },
});
