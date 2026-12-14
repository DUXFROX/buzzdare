/**
 * Games and lobby: thin wrappers around the server functions (RPCs) of
 * milestone 2. All rules (plans, codes, capacity, who may do what) are checked
 * by the server; these helpers only call it and read its answers safely.
 */
import { supabase } from '@/lib/supabase';
import type {
  AdminRole,
  ChallengeFrequency,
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
};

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
};

export type Lobby = { me: string; game: LobbyGame; players: LobbyPlayer[] };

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

export function parseLobby(value: Json): Lobby {
  const root = asObject(value, 'lobby');
  const g = asObject(root.game, 'game');
  const players = Array.isArray(root.players) ? root.players : [];
  return {
    me: str(root, 'me'),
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

export async function getMyPlan(): Promise<PlanTier> {
  const { data, error } = await supabase.rpc('get_my_plan');
  if (error) throw error;
  const tier = str(asObject(data, 'plan'), 'tier');
  return tier === 'standard' || tier === 'premium' ? tier : 'free';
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

export async function getLobby(gameId: string): Promise<Lobby> {
  const { data, error } = await supabase.rpc('get_lobby', { p_game_id: gameId });
  if (error) throw error;
  return parseLobby(data);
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
  const message = typeof error === 'object' && error !== null ? String((error as { message?: unknown }).message ?? '') : '';
  if (message.includes('REMOVED_FROM_GAME')) return 'removed';
  if (message.includes('NOT_A_MEMBER')) return 'gone';
  return null;
}
