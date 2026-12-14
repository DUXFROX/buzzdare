import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { type PickedImage, pickAvatarImage } from '@/lib/avatar';
import { colors } from '@/theme/tokens';

import { Avatar } from './avatar';
import { ActionSheet, type SheetAction } from './ui/feedback';

type AvatarPickerProps = {
  pseudo: string;
  path?: string | null;
  localUri?: string | null;
  size?: number;
  busy?: boolean;
  onPicked: (image: PickedImage) => void;
  onRemove?: () => void;
  onError: (error: unknown) => void;
};

/** Tappable avatar with a camera badge: choose, take or remove a photo. */
export function AvatarPicker({ pseudo, path, localUri, size = 112, busy, onPicked, onRemove, onError }: AvatarPickerProps) {
  const { t } = useTranslation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const hasPhoto = Boolean(localUri || path);

  const pick = async (source: 'library' | 'camera') => {
    try {
      const image = await pickAvatarImage(source);
      if (image) onPicked(image);
    } catch (error) {
      onError(error);
    }
  };

  const actions: SheetAction[] = [
    { key: 'library', label: t('avatar.library'), onPress: () => void pick('library') },
    ...(Platform.OS !== 'web' ? [{ key: 'camera', label: t('avatar.camera'), onPress: () => void pick('camera') }] : []),
    ...(hasPhoto && onRemove ? [{ key: 'remove', label: t('avatar.remove'), destructive: true, onPress: onRemove }] : []),
  ];

  return (
    <View style={styles.center}>
      <Pressable
        testID="avatar-picker"
        accessibilityRole="button"
        accessibilityLabel={hasPhoto ? t('avatar.change') : t('avatar.title')}
        disabled={busy}
        onPress={() => setSheetOpen(true)}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <Avatar pseudo={pseudo} path={path} localUri={localUri} size={size} />
        <View style={styles.badge}>
          {busy ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons name="camera" size={20} color={colors.onPrimary} />
          )}
        </View>
      </Pressable>
      <ActionSheet visible={sheetOpen} title={t('avatar.title')} actions={actions} onClose={() => setSheetOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  pressed: { opacity: 0.85 },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
