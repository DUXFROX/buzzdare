/**
 * Push notifications ("You've been Buzzed!").
 * The server sends them (Expo push service) when a dare is sent; the text never
 * contains the dare. Here we only ask permission and give the server this
 * phone's push token. Everything still works without notifications: the game
 * screen shows a waiting dare as soon as it is opened.
 *
 * Limits: no push on simulators, nor in Expo Go on Android (needs a development
 * build); on iPhone it needs the Apple push key set up with EAS (see README).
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

/** Asks permission (once) and registers this phone. Returns false when not possible. */
export async function enablePushNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(DARE_CHANNEL, {
        name: 'Buzz',
        // eslint-disable-next-line import/namespace -- real enum, re-exported in a way the linter cannot follow
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const granted = current.granted || (current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return false;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return false;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return false;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch {
    // Simulator, Expo Go on Android, no network…: the game works without pushes.
    return false;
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

/** Game id carried by a notification ("dare" pushes only). */
export function gameIdFromNotification(response: Notifications.NotificationResponse | null | undefined): string | null {
  const data = response?.notification.request.content.data as { type?: unknown; game_id?: unknown } | undefined;
  return data?.type === 'dare' && typeof data.game_id === 'string' ? data.game_id : null;
}
