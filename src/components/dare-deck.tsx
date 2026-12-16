import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { colors, fonts, modeColors, radius, spacing } from '@/theme/tokens';
import type { GameMode } from '@/types/database';

const SAMPLES: { mode: GameMode; key: string; rotate: string; top: number; left: number }[] = [
  { mode: 'extreme', key: 'start.sampleExtreme', rotate: '6deg', top: 4, left: 60 },
  { mode: 'sneaky', key: 'start.sampleSneaky', rotate: '-5deg', top: 104, left: 0 },
  { mode: 'party', key: 'start.sampleParty', rotate: '2deg', top: 204, left: 34 },
];

/**
 * Three real dares fanned out like a freshly dealt deck: what the app is, before any word.
 * Decorative (hidden from screen readers): the tagline says it in words.
 */
export function DareDeck() {
  const { t } = useTranslation();
  return (
    <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {SAMPLES.map((sample) => (
        <View
          key={sample.mode}
          style={[styles.card, { top: sample.top, left: sample.left, transform: [{ rotate: sample.rotate }] }]}
        >
          <View style={[styles.strip, { backgroundColor: modeColors[sample.mode] }]}>
            <AppText style={styles.mode}>{t(`game.modes.${sample.mode}.name`)}</AppText>
          </View>
          <AppText style={styles.text} numberOfLines={3}>
            {t(sample.key)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const CARD_WIDTH = 244;

const styles = StyleSheet.create({
  stage: { width: CARD_WIDTH + 60, height: 330, alignSelf: 'center' },
  card: {
    position: 'absolute',
    width: CARD_WIDTH,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    overflow: 'hidden',
    borderBottomWidth: 5,
    borderBottomColor: colors.ink,
  },
  strip: { paddingHorizontal: spacing.md, paddingVertical: 5 },
  mode: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: colors.onPaper },
  text: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 21,
    color: colors.onPaper,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
});
