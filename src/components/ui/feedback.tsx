import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/theme/tokens';

import { AppText } from './app-text';
import { Button } from './button';

// ---------------------------------------------------------------------------
// Banner: short message above a form (error, info, success).
// ---------------------------------------------------------------------------
type BannerProps = { tone?: 'error' | 'info' | 'success'; message: string; testID?: string };

export function Banner({ tone = 'error', message, testID }: BannerProps) {
  const icon = tone === 'error' ? 'alert-circle' : tone === 'success' ? 'checkmark-circle' : 'information-circle';
  const color = tone === 'error' ? colors.danger : tone === 'success' ? colors.success : colors.primary;
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        { borderLeftColor: color, backgroundColor: tone === 'error' ? colors.dangerSurface : colors.infoSurface },
      ]}
    >
      <Ionicons name={icon} size={22} color={color} />
      <AppText variant="small" style={styles.bannerText}>
        {message}
      </AppText>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Full-screen loading indicator.
// ---------------------------------------------------------------------------
export function LoadingView({ label }: { label?: string }) {
  return (
    <View style={styles.loading} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? <AppText variant="muted">{label}</AppText> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Confirmation dialog (e.g. delete account).
// ---------------------------------------------------------------------------
type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  destructive?: boolean;
  error?: string | null;
};

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  loading,
  destructive,
  error,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <AppText variant="heading">{title}</AppText>
          <AppText variant="muted">{message}</AppText>
          {error ? <Banner message={error} /> : null}
          <View style={styles.dialogButtons}>
            <Button
              testID="confirm-dialog-confirm"
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              loading={loading}
              onPress={onConfirm}
            />
            <Button title={t('common.cancel')} variant="ghost" disabled={loading} onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Action sheet: a short list of choices sliding up from the bottom.
// ---------------------------------------------------------------------------
export type SheetAction = { key: string; label: string; destructive?: boolean; onPress: () => void };

type ActionSheetProps = { visible: boolean; title?: string; actions: SheetAction[]; onClose: () => void };

export function ActionSheet({ visible, title, actions, onClose }: ActionSheetProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // iOS cannot open the photo picker while this sheet is still closing:
  // remember the choice and run it from onDismiss (iOS only) instead.
  const pending = useRef<(() => void) | null>(null);
  const runPending = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onDismiss={runPending}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel={t('common.close')}>
        <Pressable
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          onPress={() => undefined}
        >
          <View style={styles.grabber} />
          {title ? (
            <AppText variant="heading" center style={styles.sheetTitle}>
              {title}
            </AppText>
          ) : null}
          {actions.map((action) => (
            <Button
              key={action.key}
              testID={`sheet-${action.key}`}
              title={action.label}
              variant={action.destructive ? 'danger' : 'secondary'}
              onPress={() => {
                pending.current = action.onPress;
                onClose();
                if (Platform.OS !== 'ios') setTimeout(runPending, 0);
              }}
            />
          ))}
          <Button title={t('common.cancel')} variant="ghost" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    borderLeftWidth: 4,
  },
  bannerText: { flex: 1, color: colors.text },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    backgroundColor: colors.background,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(14,6,33,0.82)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  dialogButtons: { gap: spacing.sm },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(14,6,33,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.sm,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.sm,
  },
  sheetTitle: { marginBottom: spacing.sm },
});
