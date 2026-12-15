import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

/**
 * A big round icon on a yellow disc with a pink edge, tilted like the app icon.
 * For the moments that close something: results, game over, cancelled.
 */
export function IconBadge({ icon, size = 96 }: { icon: ComponentProps<typeof Ionicons>['name']; size?: number }) {
  const depth = Math.round(size * 0.07);
  return (
    <View
      style={{ width: size, height: size + depth }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.disc, styles.edge, { width: size, height: size, borderRadius: size / 2, top: depth }]} />
      <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2 }]}>
        <Ionicons name={icon} size={size * 0.5} color={colors.onPrimary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    position: 'absolute',
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  edge: { backgroundColor: colors.accent },
});
