import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from '@/types/database';

import { config, isSupabaseConfigured } from './config';

/**
 * The single Supabase client of the app.
 * - The session is kept on the device (AsyncStorage) so players stay signed in.
 * - PKCE flow: Google sign-in and email links return a one-time code, never raw tokens.
 * When .env is missing, a placeholder client is created and the app shows
 * a "setup needed" screen instead of crashing.
 */
export const supabase = createClient<Database>(
  isSupabaseConfigured ? config.supabaseUrl : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? config.supabasePublishableKey : 'missing-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  },
);

// Refresh the session only while the app is on screen (Supabase recommendation for mobile).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
