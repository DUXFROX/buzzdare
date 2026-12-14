import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getGameState, type Lobby } from '@/lib/games';
import { supabase } from '@/lib/supabase';

/** Safety net if Realtime is off or the connection drops. */
const POLL_MS = 30_000;

type LobbyState = { lobby: Lobby | null; error: unknown; loaded: boolean };

/**
 * A game (lobby, dares, scores), kept up to date:
 *  - private Realtime channel "game:<id>": the server sends "lobby_changed" on every
 *    change of the game, its players or its dares (the message carries no data:
 *    never a dare text); the state is then reloaded through get_game_state;
 *  - a reload when the app comes back to the foreground, and every 30 s.
 */
export function useLobby(gameId: string | undefined) {
  const [state, setState] = useState<LobbyState>({ lobby: null, error: null, loaded: false });
  const busy = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (!gameId) return;
    if (busy.current) {
      again.current = true; // one more load after the current one
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        try {
          const lobby = await getGameState(gameId);
          setState({ lobby, error: null, loaded: true });
        } catch (error) {
          setState((previous) => ({ lobby: previous.lobby, error, loaded: true }));
        }
      } while (again.current);
    } finally {
      busy.current = false;
    }
  }, [gameId]);

  useEffect(() => {
    if (!gameId) return undefined;
    let channel: RealtimeChannel | null = null;
    let closed = false;

    void refresh();
    supabase.realtime
      .setAuth()
      .then(() => {
        if (closed) return;
        channel = supabase
          .channel(`game:${gameId}`, { config: { private: true } })
          .on('broadcast', { event: 'lobby_changed' }, () => {
            void refresh();
          })
          .subscribe((status) => {
            // Catch up on anything missed while connecting.
            if (status === 'SUBSCRIBED') void refresh();
          });
      })
      .catch(() => {
        // Realtime unavailable: the periodic reload still keeps the lobby fresh.
      });

    const timer = setInterval(() => {
      void refresh();
    }, POLL_MS);
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });

    return () => {
      closed = true;
      clearInterval(timer);
      appState.remove();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [gameId, refresh]);

  return { ...state, refresh };
}
