import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { colors, fonts } from '@/theme/tokens';

import { AppText } from './ui/app-text';

/** The Buzzdare wordmark: a lightning bolt badge and the name. */
export function Logo({ size = 'large' }: { size?: 'large' | 'small' }) {
  const badge = size === 'large' ? 72 : 40;
  return (
    <View style={styles.row} accessibilityRole="image" accessibilityLabel="Buzzdare">
      <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
        <Ionicons name="flash" size={badge * 0.6} color={colors.onPrimary} />
      </View>
      <AppText style={[styles.word, { fontSize: size === 'large' ? 48 : 28, lineHeight: size === 'large' ? 56 : 34 }]}>
        Buzz<AppText style={[styles.word, styles.accent, { fontSize: size === 'large' ? 48 : 28 }]}>dare</AppText>
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badge: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  word: { fontFamily: fonts.display, color: colors.text },
  accent: { color: colors.accent },
});
