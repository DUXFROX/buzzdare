import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme/tokens';

import { AppText } from './app-text';

type IconButtonProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
};

export function IconButton({ icon, accessibilityLabel, onPress, testID }: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={colors.text} />
    </Pressable>
  );
}

type TopBarProps = {
  title?: string;
  /** "back" shows an arrow, "close" an X (for screens shown as a sheet). */
  kind?: 'back' | 'close' | 'none';
  onLeftPress?: () => void;
  right?: ReactNode;
};

export function TopBar({ title, kind = 'back', onLeftPress, right }: TopBarProps) {
  const { t } = useTranslation();
  const handleLeft = onLeftPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));

  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {kind !== 'none' ? (
          <IconButton
            testID="top-bar-left"
            icon={kind === 'close' ? 'close' : 'chevron-back'}
            accessibilityLabel={kind === 'close' ? t('common.close') : t('common.back')}
            onPress={handleLeft}
          />
        ) : null}
      </View>
      {title ? (
        <AppText variant="heading" numberOfLines={1} style={styles.title} accessibilityRole="header">
          {title}
        </AppText>
      ) : (
        <View style={styles.titleSpacer} />
      )}
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  side: { width: 56, alignItems: 'flex-start' },
  sideRight: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  titleSpacer: { flex: 1 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.borderStrong },
});
