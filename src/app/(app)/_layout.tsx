import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { startPurchases, syncIfSubscribed } from '@/lib/subscriptions';
import { useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

export const unstable_settings = { anchor: 'home' };

export default function Layout() {
  const { session } = useAuth();
  const userId = session?.user.id;

  // Subscriptions: connect the store to this player and, if the store says they
  // subscribed (a renewal while the app was closed…), let the server check it.
  useEffect(() => {
    if (!userId) return;
    void startPurchases(userId).then((ready) => (ready ? syncIfSubscribed() : undefined));
  }, [userId]);

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
