import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { getAvatarUrl } from '@/lib/avatar';
import { avatarInitial } from '@/lib/pseudo';
import { colors, fonts } from '@/theme/tokens';

import { AppText } from './ui/app-text';

/** Signed URL for a stored photo (null while loading or if there is none). */
export function useAvatarUrl(path: string | null | undefined): string | null {
  const [entry, setEntry] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    getAvatarUrl(path).then((url) => {
      if (active) setEntry({ path, url });
    });
    return () => {
      active = false;
    };
  }, [path]);
  return path && entry?.path === path ? entry.url : null;
}

type AvatarProps = {
  pseudo: string | null | undefined;
  /** Photo stored in Supabase. */
  path?: string | null;
  /** Photo picked on the phone but not uploaded yet. */
  localUri?: string | null;
  size?: number;
  testID?: string;
};

/** Round profile photo, or a black circle with the first letter of the pseudo. */
export function Avatar({ pseudo, path, localUri, size = 56, testID }: AvatarProps) {
  const { t } = useTranslation();
  const remoteUrl = useAvatarUrl(localUri ? null : path);
  const uri = localUri ?? remoteUrl;
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const label = t('avatar.a11yLabel', { pseudo: pseudo ?? '' });

  if (uri) {
    return (
      <Image
        testID={testID}
        accessibilityLabel={label}
        source={{ uri, cacheKey: localUri ? undefined : (path ?? undefined) }}
        style={[circle, styles.ring]}
        contentFit="cover"
        transition={150}
      />
    );
  }

  return (
    <View testID={testID} accessibilityRole="image" accessibilityLabel={label} style={[circle, styles.fallback, styles.ring]}>
      <AppText style={[styles.initial, { fontSize: size * 0.45, lineHeight: size * 0.56 }]} maxFontSizeMultiplier={1}>
        {avatarInitial(pseudo)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  // A subtle ring keeps the black circle visible on the dark background.
  ring: { borderWidth: 2, borderColor: colors.avatarRing },
  fallback: { backgroundColor: colors.avatarFallback, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.display, color: '#FFFFFF' },
});
