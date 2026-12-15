/**
 * Push notifications ("You've been Buzzed!").
 * The server sends them (Expo push service) when a dare is sent; the text never
 * contains the dare. Here we only ask permission and give the server this
 * phone's push token. Everything still works without notifications: the game
 * screen shows a waiting dare as soon as it is opened.
 *
 * Limits: Expo Go has no push notifications since SDK 53 (first test on an
 * iPhone, 14 Dec 2026: no token). They need a development build, with the
 * Apple push key (paid Apple Developer account) and Firebase for Android, set
 * up with EAS (see docs/milestones/03-core-loop.md).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

const TOKEN_KEY = 'buzzdare.pushToken';
export const DARE_CHANNEL = 'dares';

// While the app is open, still show the banner (the game screen also updates).
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export type PushStatus =
  /** This phone receives the "You've been Buzzed!" notifications. */
  | { state: 'enabled' }
  /** The player said no: only iOS/Android settings can turn them back on (canAsk: we may ask again). */
  | { state: 'denied'; canAsk: boolean }
  /** Not possible here (web, simulator, Expo Go on Android…) or a failure: `reason` is for developers. */
  | { state: 'unavailable'; reason: string };

function unavailable(reason: string): PushStatus {
  // Shown in the terminal running `npx expo start` (development only).
  if (__DEV__) console.log(`[push] not enabled: ${reason}`);
  return { state: 'unavailable', reason };
}

/** Asks permission (if still possible) and registers this phone's push token with the server. */
export async function enablePushNotifications(): Promise<PushStatus> {
  if (Platform.OS === 'web') return unavailable('web');
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(DARE_CHANNEL, {
        name: 'Buzz',
        // eslint-disable-next-line import/namespace -- real enum, re-exported in a way the linter cannot follow
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) {
      if (__DEV__) console.log(`[push] permission: ${permission.status}`);
      return { state: 'denied', canAsk: permission.canAskAgain };
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return unavailable('no EAS projectId in the app config');
    let token: string;
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    } catch (e) {
      // Simulator, Expo Go on Android (needs a development build), no network…
      return unavailable(`push token: ${e instanceof Error ? e.message : String(e)}`);
    }
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return unavailable(`server: ${error.message}`);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    if (__DEV__) console.log('[push] enabled');
    return { state: 'enabled' };
  } catch (e) {
    return unavailable(e instanceof Error ? e.message : String(e));
  }
}

/** On sign-out: this phone stops receiving the account's notifications. */
export async function disablePushNotifications(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await supabase.rpc('unregister_push_token', { p_token: token });
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // Best effort: the server also drops tokens that Expo reports as invalid (milestone 7).
  }
}

/** Game id carried by one of our notifications: a new dare, or a dare to confirm (milestone 6). */
export function gameIdFromNotification(response: Notifications.NotificationResponse | null | undefined): string | null {
  const data = response?.notification.request.content.data as { type?: unknown; game_id?: unknown } | undefined;
  const ours = data?.type === 'dare' || data?.type === 'confirm';
  return ours && typeof data.game_id === 'string' ? data.game_id : null;
}
