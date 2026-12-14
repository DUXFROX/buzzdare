import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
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
 * Standard screen frame: safe areas, scrolling content and an optional footer
 * for the main button.
 *
 * Keyboard handling (react-native-keyboard-controller, needs <KeyboardProvider> at the root):
 * - the footer rides on top of the keyboard, so the main button stays reachable;
 * - the focused field is scrolled into view above that footer, also when moving
 *   from one field to the next with the keyboard's "next" key.
 * (React Native's KeyboardAvoidingView left the layout squashed on iOS after
 * "next" was pressed: found while testing on an iPhone simulator.)
 */
export function Screen({ children, footer, topBar, scroll = true, centered = false, testID }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, spacing.lg);
  const [footerHeight, setFooterHeight] = useState(0);

  // With the keyboard open, the footer sits on the keyboard: its bottom safe-area
  // padding is not needed any more, only a small gap.
  const openedOffset = bottomPadding - spacing.md;
  const footerAboveKeyboard = footer ? Math.max(footerHeight - openedOffset, 0) : 0;

  const content = (
    <View style={[styles.content, centered && styles.centered]}>{children}</View>
  );

  return (
    <View testID={testID} style={[styles.root, { paddingTop: insets.top }]}>
      {topBar}
      {scroll ? (
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, centered && styles.grow]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          bottomOffset={footerAboveKeyboard + spacing.lg}
        >
          {content}
        </KeyboardAwareScrollView>
      ) : (
        <View style={[styles.flex, styles.scrollContent]}>{content}</View>
      )}
      {footer ? (
        <KeyboardStickyView offset={{ closed: 0, opened: openedOffset }}>
          <View
            onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
            style={[styles.footer, { paddingBottom: bottomPadding }]}
          >
            <View style={styles.footerInner}>{footer}</View>
          </View>
        </KeyboardStickyView>
      ) : (
        <View style={{ height: insets.bottom }} />
      )}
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
