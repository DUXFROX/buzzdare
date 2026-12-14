/**
 * Games and lobby: thin wrappers around the server functions (RPCs) of
 * milestone 2. All rules (plans, codes, capacity, who may do what) are checked
 * by the server; these helpers only call it and read its answers safely.
 */
import { supabase } from '@/lib/supabase';
import type {
  AdminRole,
  ChallengeFrequency,
  ChallengeStatus,
  ChallengeType,
  GameDuration,
  GameMode,
  GameStatus,
  Json,
  PlanTier,
} from '@/types/database';

import type { GameOptions } from './plans';

export type LobbyPlayer = {
  userId: string;
  pseudo: string;
  avatarPath: string | null;
  isAdmin: boolean;
  isPlaying: boolean;
  joinedAt: string;
  /** Milestone 3 (0 in the lobby). */
  score: number;
  jokerUsed: boolean;
};

/** The caller's current dare. The text is only there once it has been opened. */
export type MyChallenge = {
  id: string;
  status: ChallengeStatus;
  type: ChallengeType;
  requiresValidation: boolean;
  sentAt: string;
  openDeadline: string;
  openedAt: string | null;
  answerDeadline: string | null;
  text: string | null;
  target: { userId: string; pseudo: string } | null;
};

/** A dare done with/near the caller, waiting for their confirmation. */
export type ToValidate = { id: string; performer: string; text: string; isTarget: boolean };

export type LobbyGame = {
  id: string;
  code: string;
  adminId: string;
  status: GameStatus;
  mode: GameMode;
  intensity: number;
  duration: GameDuration;
  frequency: ChallengeFrequency;
  adminRole: AdminRole;
  maxPlayers: number;
  startedAt: string | null;
  endsAt: string | null;
  /** Game over: until then, dares accepted before the end can still be reported and confirmed. */
  lastCallUntil: string | null;
};

export type Lobby = {
  me: string;
  game: LobbyGame;
  players: LobbyPlayer[];
  myChallenge: MyChallenge | null;
  toValidate: ToValidate[];
  /** Server clock minus phone clock, in ms (timers use the server's time). */
  clockOffsetMs: number;
};

export type JoinResult =
  | { status: 'joined' | 'already_member' | 'in_other_game'; gameId: string }
  | { status: 'not_found' | 'removed' | 'started' }
  | { status: 'full'; maxPlayers: number }
  | { status: 'too_many_attempts'; retryAfterSeconds: number };

export type ActiveGame = { gameId: string; status: GameStatus; isAdmin: boolean };

export class UnexpectedAnswerError extends Error {
  constructor(what: string) {
    super(`Unexpected server answer: ${what}`);
    this.name = 'UnexpectedAnswerError';
  }
}

type JsonObject = { [key: string]: Json | undefined };

function asObject(value: Json | undefined, what: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new UnexpectedAnswerError(what);
  return value;
}
function str(o: JsonObject, key: string): string {
  const v = o[key];
  if (typeof v !== 'string') throw new UnexpectedAnswerError(key);
  return v;
}
function strOrNull(o: JsonObject, key: string): string | null {
  const v = o[key];
  return typeof v === 'string' ? v : null;
}
function num(o: JsonObject, key: string): number {
  const v = o[key];
  if (typeof v !== 'number') throw new UnexpectedAnswerError(key);
  return v;
}
function bool(o: JsonObject, key: string): boolean {
  return o[key] === true;
}

/** Keeps digits only, 4 at most ("12 34" -> "1234"). */
export function sanitizeCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, 4);
}

function parseMyChallenge(value: Json | undefined): MyChallenge | null {
  if (value === null || value === undefined) return null;
  const c = asObject(value, 'my challenge');
  const target = c.target === null || c.target === undefined ? null : asObject(c.target, 'target');
  return {
    id: str(c, 'id'),
    status: str(c, 'status') as ChallengeStatus,
    type: str(c, 'type') as ChallengeType,
    requiresValidation: bool(c, 'requires_validation'),
    sentAt: str(c, 'sent_at'),
    openDeadline: str(c, 'open_deadline'),
    openedAt: strOrNull(c, 'opened_at'),
    answerDeadline: strOrNull(c, 'answer_deadline'),
    text: strOrNull(c, 'text'),
    target: target ? { userId: str(target, 'user_id'), pseudo: str(target, 'pseudo') } : null,
  };
}

/** Reads get_game_state (and the older get_lobby, which has no dares). */
export function parseLobby(value: Json, phoneNow: number = Date.now()): Lobby {
  const root = asObject(value, 'lobby');
  const g = asObject(root.game, 'game');
  const players = Array.isArray(root.players) ? root.players : [];
  const validations = Array.isArray(root.to_validate) ? root.to_validate : [];
  const serverTime = strOrNull(root, 'server_time');
  const serverMs = serverTime ? toTime(serverTime) : NaN;
  return {
    me: str(root, 'me'),
    clockOffsetMs: Number.isFinite(serverMs) ? serverMs - phoneNow : 0,
    myChallenge: parseMyChallenge(root.my_challenge),
    toValidate: validations.map((item) => {
      const v = asObject(item, 'validation');
      return { id: str(v, 'id'), performer: str(v, 'performer'), text: str(v, 'text'), isTarget: bool(v, 'is_target') };
    }),
    game: {
      id: str(g, 'id'),
      code: str(g, 'code'),
      adminId: str(g, 'admin_id'),
      status: str(g, 'status') as GameStatus,
      mode: str(g, 'mode') as GameMode,
      intensity: num(g, 'intensity'),
      duration: str(g, 'duration') as GameDuration,
      frequency: str(g, 'frequency') as ChallengeFrequency,
      adminRole: str(g, 'admin_role') as AdminRole,
      maxPlayers: num(g, 'max_players'),
      startedAt: strOrNull(g, 'started_at'),
      endsAt: strOrNull(g, 'ends_at'),
      lastCallUntil: strOrNull(g, 'last_call_until'),
    },
    players: players.map((item) => {
      const p = asObject(item, 'player');
      return {
        userId: str(p, 'user_id'),
        pseudo: str(p, 'pseudo'),
        avatarPath: strOrNull(p, 'avatar_path'),
        isAdmin: bool(p, 'is_admin'),
        isPlaying: bool(p, 'is_playing'),
        joinedAt: str(p, 'joined_at'),
        score: typeof p.score === 'number' ? p.score : Number(p.score ?? 0) || 0,
        jokerUsed: bool(p, 'joker_used'),
      };
    }),
  };
}

export function parseJoinResult(value: Json): JoinResult {
  const o = asObject(value, 'join');
  const status = str(o, 'status');
  switch (status) {
    case 'joined':
    case 'already_member':
    case 'in_other_game':
      return { status, gameId: str(o, 'game_id') };
    case 'not_found':
    case 'removed':
    case 'started':
      return { status };
    case 'full':
      return { status, maxPlayers: num(o, 'max_players') };
    case 'too_many_attempts':
      return { status, retryAfterSeconds: num(o, 'retry_after_seconds') };
    default:
      throw new UnexpectedAnswerError(`join status ${status}`);
  }
}

export function parseActiveGame(value: Json | null): ActiveGame | null {
  if (value === null) return null;
  const o = asObject(value, 'active game');
  return { gameId: str(o, 'game_id'), status: str(o, 'status') as GameStatus, isAdmin: bool(o, 'is_admin') };
}

export type MyPlan = {
  tier: PlanTier;
  /** 'revenuecat' (bought in the store), 'manual' (given by hand for tests), null (free). */
  source: 'revenuecat' | 'manual' | null;
  /** End of the current period (renewal or end), null when free or without end date. */
  expiresAt: string | null;
};

export function parseMyPlan(value: Json): MyPlan {
  const o = asObject(value, 'plan');
  const tier = str(o, 'tier');
  const source = strOrNull(o, 'source');
  return {
    tier: tier === 'standard' || tier === 'premium' ? tier : 'free',
    source: source === 'revenuecat' || source === 'manual' ? source : null,
    expiresAt: strOrNull(o, 'expires_at'),
  };
}

export async function getMyPlanDetails(): Promise<MyPlan> {
  const { data, error } = await supabase.rpc('get_my_plan');
  if (error) throw error;
  return parseMyPlan(data);
}

export async function getMyPlan(): Promise<PlanTier> {
  return (await getMyPlanDetails()).tier;
}

export async function createGame(options: GameOptions): Promise<string> {
  const { data, error } = await supabase.rpc('create_game', {
    p_mode: options.mode,
    p_intensity: options.intensity,
    p_duration: options.duration,
    p_frequency: options.frequency,
    p_admin_role: options.adminRole,
  });
  if (error) throw error;
  if (typeof data !== 'string') throw new UnexpectedAnswerError('game id');
  return data;
}

export async function joinGame(code: string): Promise<JoinResult> {
  const { data, error } = await supabase.rpc('join_game', { p_code: code });
  if (error) throw error;
  return parseJoinResult(data);
}

export async function getGameState(gameId: string): Promise<Lobby> {
  const { data, error } = await supabase.rpc('get_game_state', { p_game_id: gameId });
  if (error) throw error;
  return parseLobby(data);
}

export async function openChallenge(challengeId: string): Promise<void> {
  const { error } = await supabase.rpc('open_challenge', { p_challenge_id: challengeId });
  if (error) throw error;
}

export async function answerChallenge(challengeId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_challenge', { p_challenge_id: challengeId, p_accept: accept });
  if (error) throw error;
}

/** The joker: once per game, swap the opened dare for another. */
export async function playJoker(challengeId: string): Promise<void> {
  const { error } = await supabase.rpc('use_joker', { p_challenge_id: challengeId });
  if (error) throw error;
}

export async function reportChallenge(challengeId: string, done: boolean): Promise<void> {
  const { error } = await supabase.rpc('report_challenge', { p_challenge_id: challengeId, p_done: done });
  if (error) throw error;
}

export async function validateChallenge(challengeId: string, success: boolean): Promise<void> {
  const { error } = await supabase.rpc('validate_challenge', { p_challenge_id: challengeId, p_success: success });
  if (error) throw error;
}

/**
 * Milliseconds of a server timestamp. Postgres sends microseconds
 * ("…:03.123456+00:00"); only milliseconds are kept so every JS engine reads it.
 */
export function toTime(value: string): number {
  return Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
}

/** Whole seconds left until a deadline, on the server's clock (never negative). */
export function secondsLeft(deadline: string | null, clockOffsetMs: number, phoneNow: number = Date.now()): number {
  if (!deadline) return 0;
  const end = toTime(deadline);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - (phoneNow + clockOffsetMs)) / 1000));
}

/** Players by score (best first); same score keeps the joining order. */
export function ranking(players: LobbyPlayer[]): LobbyPlayer[] {
  return players
    .map((player, index) => ({ player, index }))
    .sort((a, b) => b.player.score - a.player.score || a.index - b.index)
    .map(({ player }) => player);
}

export async function getMyActiveGame(): Promise<ActiveGame | null> {
  const { data, error } = await supabase.rpc('get_my_active_game');
  if (error) throw error;
  return parseActiveGame(data ?? null);
}

export async function startGame(gameId: string): Promise<void> {
  const { error } = await supabase.rpc('start_game', { p_game_id: gameId });
  if (error) throw error;
}

export async function cancelGame(gameId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_game', { p_game_id: gameId });
  if (error) throw error;
}

export async function leaveGame(gameId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_game', { p_game_id: gameId });
  if (error) throw error;
}

export async function removePlayer(gameId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_player', { p_game_id: gameId, p_user_id: userId });
  if (error) throw error;
}

/** Server codes meaning "you are not (or no longer) in this game". */
export function isNotInGameError(error: unknown): 'removed' | 'gone' | null {
  const message =
    typeof error === 'object' && error !== null ? String((error as { message?: unknown }).message ?? '') : '';
  if (message.includes('REMOVED_FROM_GAME')) return 'removed';
  if (message.includes('NOT_A_MEMBER')) return 'gone';
  return null;
}
