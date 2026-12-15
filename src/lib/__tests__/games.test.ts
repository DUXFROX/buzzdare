import {
  isNotInGameError,
  type LobbyPlayer,
  parseActiveGame,
  parseJoinResult,
  parseLobby,
  parseMyPlan,
  ranking,
  sanitizeCode,
  secondsLeft,
  toTime,
} from '../games';

// Hoisted above the imports by Jest: the helpers never reach the network.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const GAME = {
  id: 'g1',
  code: '0420',
  admin_id: 'u1',
  status: 'running',
  mode: 'chill',
  intensity: 1,
  duration: '1h',
  frequency: '5_10',
  admin_role: 'plays',
  max_players: 4,
  created_at: '2026-12-14T15:00:00Z',
  started_at: '2026-12-14T15:05:00Z',
  ends_at: '2026-12-14T16:05:00Z',
};

function player(pseudo: string, score: number): LobbyPlayer {
  return {
    userId: pseudo.toLowerCase(),
    pseudo,
    avatarPath: null,
    isAdmin: false,
    isPlaying: true,
    joinedAt: '2026-12-14T15:00:00Z',
    score,
    jokerUsed: false,
    paused: false,
    busy: null,
    availableAt: null,
  };
}

describe('games helpers', () => {
  it('keeps 4 digits at most', () => {
    expect(sanitizeCode('12 34')).toBe('1234');
    expect(sanitizeCode('a1b2c3d4e5')).toBe('1234');
    expect(sanitizeCode('')).toBe('');
  });

  it('reads every join answer', () => {
    expect(parseJoinResult({ status: 'joined', game_id: 'g1' })).toEqual({ status: 'joined', gameId: 'g1' });
    expect(parseJoinResult({ status: 'in_other_game', game_id: 'g2' })).toEqual({
      status: 'in_other_game',
      gameId: 'g2',
    });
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
        {
          user_id: 'u1',
          pseudo: 'Alice',
          avatar_path: null,
          is_admin: true,
          is_playing: true,
          joined_at: '2026-12-14T15:00:00Z',
        },
        {
          user_id: 'u2',
          pseudo: 'Bob',
          avatar_path: 'u2/a.jpg',
          is_admin: false,
          is_playing: true,
          joined_at: '2026-12-14T15:01:00Z',
        },
      ],
    });
    expect(lobby.game.code).toBe('0420');
    expect(lobby.players.map((p) => p.pseudo)).toEqual(['Alice', 'Bob']);
    expect(lobby.players[1].avatarPath).toBe('u2/a.jpg');
    // The lobby has no dares yet: safe defaults.
    expect(lobby.myChallenge).toBeNull();
    expect(lobby.toValidate).toEqual([]);
    expect(lobby.players[0].score).toBe(0);
    expect(lobby.clockOffsetMs).toBe(0);
    expect(() => parseLobby({ me: 'u2' })).toThrow();
  });

  it('reads the game in progress: hidden dare, scores, confirmations, server clock', () => {
    const phoneNow = Date.parse('2026-12-14T15:20:00Z');
    const state = parseLobby(
      {
        me: 'u2',
        server_time: '2026-12-14T15:20:03Z',
        game: GAME,
        players: [
          {
            user_id: 'u1',
            pseudo: 'Alice',
            avatar_path: null,
            is_admin: true,
            is_playing: true,
            joined_at: 'x',
            score: 1.5,
            joker_used: true,
          },
          {
            user_id: 'u2',
            pseudo: 'Bob',
            avatar_path: null,
            is_admin: false,
            is_playing: true,
            joined_at: 'y',
            score: '2',
            joker_used: false,
          },
        ],
        my_challenge: {
          id: 'c1',
          status: 'sent',
          type: 'self',
          requires_validation: false,
          sent_at: '2026-12-14T15:19:00Z',
          open_deadline: '2026-12-14T15:29:00Z',
          opened_at: null,
          answer_deadline: null,
          text: null,
          target: null,
        },
        to_validate: [{ id: 'c9', performer: 'Alice', text: 'Compliment Bob', is_target: true }],
      },
      phoneNow,
    );
    // The phone is 3 s late on the server: timers use the server clock.
    expect(state.clockOffsetMs).toBe(3000);
    expect(state.myChallenge).toMatchObject({ id: 'c1', status: 'sent', text: null, target: null });
    expect(state.players.map((p) => [p.score, p.jokerUsed])).toEqual([
      [1.5, true],
      [2, false],
    ]);
    expect(state.toValidate).toEqual([
      { id: 'c9', performer: 'Alice', text: 'Compliment Bob', isTarget: true, written: false },
    ]);
    // Older servers (before milestone 6): safe defaults.
    expect(state.game).toMatchObject({
      canPause: false,
      adminCanSend: false,
      adminCanWrite: false,
      adminCooldownMinutes: 10,
    });
    expect(state.myChallenge).toMatchObject({ written: false, fromAdmin: false, duel: null });
    expect(state.players[0]).toMatchObject({ paused: false, busy: null, availableAt: null });
  });

  it('reads a revealed dare with its partner', () => {
    const state = parseLobby({
      me: 'u1',
      game: GAME,
      players: [],
      my_challenge: {
        id: 'c2',
        status: 'opened',
        type: 'other_player',
        requires_validation: true,
        sent_at: '2026-12-14T15:19:00Z',
        open_deadline: '2026-12-14T15:22:00Z',
        opened_at: '2026-12-14T15:20:00Z',
        answer_deadline: '2026-12-14T15:21:00Z',
        text: 'Give Bob a compliment',
        target: { user_id: 'u2', pseudo: 'Bob' },
      },
    });
    expect(state.myChallenge?.target).toEqual({ userId: 'u2', pseudo: 'Bob' });
    expect(state.myChallenge?.requiresValidation).toBe(true);
  });

  it('reads milestone 6: pause, admin tools, duel, written dare', () => {
    const state = parseLobby({
      me: 'u1',
      game: {
        ...GAME,
        duration: 'weekend',
        admin_cooldown_minutes: 15,
        can_pause: true,
        admin_can_send: true,
        admin_can_write: false,
      },
      players: [
        {
          user_id: 'u2',
          pseudo: 'Bob',
          avatar_path: null,
          is_admin: false,
          is_playing: true,
          joined_at: 'x',
          paused: true,
          busy: false,
          available_at: '2026-12-14T15:35:00Z',
        },
      ],
      my_challenge: {
        id: 'c3',
        status: 'awaiting_validation',
        type: 'other_player',
        requires_validation: true,
        sent_at: 'a',
        open_deadline: 'b',
        opened_at: 'c',
        answer_deadline: 'd',
        text: 'Duel Bob at rock-paper-scissors',
        target: { user_id: 'u2', pseudo: 'Bob' },
        written: false,
        from_admin: true,
        duel: { opponent_status: 'accepted', my_claim: true, opponent_answered: false },
      },
      to_validate: [{ id: 'c4', performer: 'Ann', text: 'Mime a movie', is_target: false, written: true }],
    });
    expect(state.game).toMatchObject({
      canPause: true,
      adminCanSend: true,
      adminCanWrite: false,
      adminCooldownMinutes: 15,
    });
    expect(state.players[0]).toMatchObject({ paused: true, busy: false, availableAt: '2026-12-14T15:35:00Z' });
    expect(state.myChallenge?.fromAdmin).toBe(true);
    expect(state.myChallenge?.duel).toEqual({ opponentStatus: 'accepted', myClaim: true, opponentAnswered: false });
    expect(state.toValidate[0].written).toBe(true);
  });

  it('counts down with the server clock and never below 0', () => {
    const now = Date.parse('2026-12-14T15:20:00Z');
    expect(secondsLeft('2026-12-14T15:21:00Z', 0, now)).toBe(60);
    expect(secondsLeft('2026-12-14T15:21:00Z', 3000, now)).toBe(57);
    expect(secondsLeft('2026-12-14T15:19:00Z', 0, now)).toBe(0);
    expect(secondsLeft(null, 0, now)).toBe(0);
    expect(secondsLeft('not a date', 0, now)).toBe(0);
    // Postgres sends microseconds.
    expect(secondsLeft('2026-12-14T15:20:30.999999+00:00', 0, now)).toBe(31);
    expect(toTime('2026-12-14T15:20:00.123456+00:00')).toBe(Date.parse('2026-12-14T15:20:00.123Z'));
  });

  it('reads the plan (older servers send only the tier)', () => {
    expect(parseMyPlan({ tier: 'free', max_players: 4 })).toEqual({ tier: 'free', source: null, expiresAt: null });
    expect(
      parseMyPlan({ tier: 'premium', max_players: 10, source: 'revenuecat', expires_at: '2027-01-14T10:00:00+00:00' }),
    ).toEqual({
      tier: 'premium',
      source: 'revenuecat',
      expiresAt: '2027-01-14T10:00:00+00:00',
    });
    expect(parseMyPlan({ tier: 'gold', source: 'hack' })).toEqual({ tier: 'free', source: null, expiresAt: null });
  });

  it('ranks by score, ties keep the joining order', () => {
    const ranked = ranking([player('Ann', 1), player('Ben', 2.5), player('Cid', 1), player('Dan', 0)]);
    expect(ranked.map((p) => p.pseudo)).toEqual(['Ben', 'Ann', 'Cid', 'Dan']);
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
