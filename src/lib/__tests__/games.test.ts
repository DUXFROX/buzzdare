jest.mock('@/lib/supabase', () => ({ supabase: {} }));

import { isNotInGameError, parseActiveGame, parseJoinResult, parseLobby, sanitizeCode } from '../games';

describe('games helpers', () => {
  it('keeps 4 digits at most', () => {
    expect(sanitizeCode('12 34')).toBe('1234');
    expect(sanitizeCode('a1b2c3d4e5')).toBe('1234');
    expect(sanitizeCode('')).toBe('');
  });

  it('reads every join answer', () => {
    expect(parseJoinResult({ status: 'joined', game_id: 'g1' })).toEqual({ status: 'joined', gameId: 'g1' });
    expect(parseJoinResult({ status: 'in_other_game', game_id: 'g2' })).toEqual({ status: 'in_other_game', gameId: 'g2' });
    expect(parseJoinResult({ status: 'not_found' })).toEqual({ status: 'not_found' });
    expect(parseJoinResult({ status: 'full', max_players: 4 })).toEqual({ status: 'full', maxPlayers: 4 });
    expect(parseJoinResult({ status: 'too_many_attempts', retry_after_seconds: 90 })).toEqual({
      status: 'too_many_attempts',
      retryAfterSeconds: 90,
    });
    expect(() => parseJoinResult({ status: 'surprise' })).toThrow();
    expect(() => parseJoinResult(null)).toThrow();
  });

  it('reads the lobby', () => {
    const lobby = parseLobby({
      me: 'u2',
      game: {
        id: 'g1',
        code: '0420',
        admin_id: 'u1',
        status: 'lobby',
        mode: 'chill',
        intensity: 1,
        duration: '1h',
        frequency: '0_30',
        admin_role: 'plays',
        max_players: 4,
        created_at: '2026-12-14T15:00:00Z',
        started_at: null,
        ends_at: null,
      },
      players: [
        { user_id: 'u1', pseudo: 'Alice', avatar_path: null, is_admin: true, is_playing: true, joined_at: '2026-12-14T15:00:00Z' },
        { user_id: 'u2', pseudo: 'Bob', avatar_path: 'u2/a.jpg', is_admin: false, is_playing: true, joined_at: '2026-12-14T15:01:00Z' },
      ],
    });
    expect(lobby.game.code).toBe('0420');
    expect(lobby.players.map((p) => p.pseudo)).toEqual(['Alice', 'Bob']);
    expect(lobby.players[1].avatarPath).toBe('u2/a.jpg');
    expect(() => parseLobby({ me: 'u2' })).toThrow();
  });

  it('reads the active game (or none)', () => {
    expect(parseActiveGame(null)).toBeNull();
    expect(parseActiveGame({ game_id: 'g1', status: 'running', is_admin: false })).toEqual({
      gameId: 'g1',
      status: 'running',
      isAdmin: false,
    });
  });

  it('recognises "not in this game" errors', () => {
    expect(isNotInGameError({ message: 'REMOVED_FROM_GAME' })).toBe('removed');
    expect(isNotInGameError({ message: 'NOT_A_MEMBER' })).toBe('gone');
    expect(isNotInGameError(new Error('Network request failed'))).toBeNull();
  });
});
