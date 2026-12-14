import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

type ScreenProps = {
  children: ReactNode;
  /** Pinned at the bottom (main action within thumb reach). */
  footer?: ReactNode;
  /** Pinned at the top (back/close buttons). */
  topBar?: ReactNode;
  scroll?: boolean;
  centered?: boolean;
  testID?: string;
};

/**
 * Standard screen frame: safe areas, keyboard avoidance, scrolling content,
 * and an optional footer for the main button.
 */
export function Screen({ children, footer, topBar, scroll = true, centered = false, testID }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, spacing.lg);

  const content = (
    <View style={[styles.content, centered && styles.centered]}>{children}</View>
  );

  return (
    <View testID={testID} style={[styles.root, { paddingTop: insets.top }]}>
      {topBar}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.scrollContent, centered && styles.grow]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.scrollContent]}>{content}</View>
        )}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
            <View style={styles.footerInner}>{footer}</View>
          </View>
        ) : (
          <View style={{ height: insets.bottom }} />
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const MAX_WIDTH = 520;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  grow: { flexGrow: 1 },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: spacing.lg },
  centered: { flexGrow: 1, justifyContent: 'center' },
  footer: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.background },
  footerInner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: spacing.md },
});
