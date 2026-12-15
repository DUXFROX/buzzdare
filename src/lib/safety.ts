/**
 * Safety: report a player or a dare the admin wrote, block and unblock players.
 * The server checks everything (src: supabase/migrations/20261215140000_safety.sql).
 */
import { supabase } from '@/lib/supabase';
import type { Json, ReportReason } from '@/types/database';

export const REPORT_REASONS: readonly ReportReason[] = ['inappropriate', 'harassment', 'dangerous', 'spam', 'other'];

export type BlockedPlayer = { userId: string; pseudo: string; avatarPath: string | null };

export async function reportPlayer(gameId: string, userId: string, reason: ReportReason): Promise<void> {
  const { error } = await supabase.rpc('report_player', { p_game_id: gameId, p_user: userId, p_reason: reason });
  if (error) throw error;
}

/** Reports a dare the admin wrote; if it is not finished, the server cancels it. */
export async function reportWrittenDare(challengeId: string, reason: ReportReason): Promise<void> {
  const { error } = await supabase.rpc('report_written_dare', { p_challenge_id: challengeId, p_reason: reason });
  if (error) throw error;
}

export async function blockPlayer(userId: string): Promise<void> {
  const { error } = await supabase.rpc('block_player', { p_user: userId });
  if (error) throw error;
}

export async function unblockPlayer(userId: string): Promise<void> {
  const { error } = await supabase.rpc('unblock_player', { p_user: userId });
  if (error) throw error;
}

export function parseBlocks(data: Json): BlockedPlayer[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const { user_id: userId, pseudo, avatar_path: avatarPath } = item;
    if (typeof userId !== 'string' || typeof pseudo !== 'string') return [];
    return [{ userId, pseudo, avatarPath: typeof avatarPath === 'string' ? avatarPath : null }];
  });
}

export async function getMyBlocks(): Promise<BlockedPlayer[]> {
  const { data, error } = await supabase.rpc('get_my_blocks');
  if (error) throw error;
  return parseBlocks(data);
}
