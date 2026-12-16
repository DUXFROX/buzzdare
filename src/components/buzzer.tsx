import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/ui/app-text';
import { colors, fonts, touch } from '@/theme/tokens';

const SIZE = 156;

type BuzzerProps = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  testID?: string;
};

/** One ring of the vibration: grows and fades, again and again. */
function Ring({ delay, still }: { delay: number; still: boolean }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (still) return undefined;
    progress.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false),
    );
    return () => cancelAnimation(progress);
  }, [delay, progress, still]);
  const style = useAnimatedStyle(() => ({
    opacity: still ? 0.25 : 0.4 * (1 - progress.value),
    transform: [{ scale: still ? 1.18 : 1 + progress.value * 0.55 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

/**
 * The big round buzzer of the "You've been Buzzed!" moment: it shakes like a phone
 * buzzing, with rings going out. Still when the phone asks for reduced motion.
 */
export function Buzzer({ label, onPress, loading, testID }: BuzzerProps) {
  const still = useReducedMotion();
  const shake = useSharedValue(0);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    }
    if (still) return undefined;
    // A short buzz (6 quick shakes), then a pause, forever.
    const buzz = withSequence(
      ...[1, -1, 1, -1, 1, 0].map((side) => withTiming(side, { duration: 55 })),
      withTiming(0, { duration: 1300 }),
    );
    shake.value = withRepeat(buzz, -1, false);
    return () => cancelAnimation(shake);
  }, [shake, still]);

  const shaking = useAnimatedStyle(() => ({
    transform: [{ rotate: `${shake.value * 6}deg` }, { translateX: shake.value * 2 }],
  }));

  return (
    <View style={styles.stage}>
      <Ring delay={0} still={still} />
      <Ring delay={800} still={still} />
      <Animated.View style={shaking}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ busy: Boolean(loading) }}
          disabled={loading}
          onPress={onPress}
          style={styles.button}
        >
          {({ pressed }) => (
            <>
              <View style={styles.edge} />
              <View style={[styles.face, pressed && styles.facePressed]}>
                {loading ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <>
                    <Ionicons name="flash" size={52} color={colors.primary} />
                    <AppText style={styles.label} numberOfLines={2} maxFontSizeMultiplier={1.2}>
                      {label}
                    </AppText>
                  </>
                )}
              </View>
            </>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const DEPTH = touch.buttonDepth + 2;

const styles = StyleSheet.create({
  stage: { width: SIZE * 1.7, height: SIZE * 1.45, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 3,
    borderColor: colors.onPrimary,
  },
  button: { width: SIZE, height: SIZE + DEPTH },
  edge: {
    position: 'absolute',
    top: DEPTH,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.accent,
  },
  face: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: colors.onPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    gap: 2,
  },
  facePressed: { transform: [{ translateY: DEPTH - 1 }] },
  label: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 19, color: colors.paper, textAlign: 'center' },
});
