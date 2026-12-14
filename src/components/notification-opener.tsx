import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { gameIdFromNotification } from '@/lib/push';

/**
 * Tapping a "You've been Buzzed!" notification opens the game, where the dare
 * waits (also when the app was closed). Native only: rendered by the root layout.
 */
export function NotificationOpener() {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    const gameId = gameIdFromNotification(response);
    const key = response?.notification.request.identifier ?? null;
    if (!gameId || !key || handled.current === key) return;
    handled.current = key;
    router.push({ pathname: '/game/[id]', params: { id: gameId } });
  }, [response]);

  return null;
}
