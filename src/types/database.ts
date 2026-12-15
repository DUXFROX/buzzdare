/**
 * TypeScript description of the database (supabase/migrations).
 * Hand-written (milestones 1-2). Once your project is linked, you can regenerate it:
 *   npx supabase gen types typescript --remote > src/types/database.ts
 */
export type Gender = 'male' | 'female' | 'unspecified';
export type GameMode = 'chill' | 'party' | 'move' | 'sneaky' | 'duel' | 'extreme' | 'couple';
export type GameStatus = 'lobby' | 'running' | 'finished' | 'cancelled';
export type GameDuration = '1h' | '2h' | '3h' | 'full_day' | 'weekend';
export type ChallengeFrequency = '5_10' | '0_30' | '30_60' | 'admin';
export type AdminRole = 'plays' | 'plays_and_sends' | 'controls';
export type PlanTier = 'free' | 'standard' | 'premium';
export type ChallengeType = 'self' | 'other_player';
export type ReportReason = 'inappropriate' | 'harassment' | 'dangerous' | 'spam' | 'other';
export type ChallengeStatus =
  | 'sent'
  | 'opened'
  | 'accepted'
  | 'declined'
  | 'awaiting_validation'
  | 'success'
  | 'failed'
  | 'zapped'
  | 'swapped'
  | 'cancelled';
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          pseudo: string;
          avatar_path: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      profile_private: {
        Row: {
          user_id: string;
          gender: Gender;
          locale: string;
          adult_confirmed_at: string;
          terms_version: string;
          terms_accepted_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'profile_private_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      games: {
        Row: {
          id: string;
          code: string;
          admin_id: string;
          status: GameStatus;
          mode: GameMode;
          intensity: number;
          duration: GameDuration;
          frequency: ChallengeFrequency;
          admin_role: AdminRole;
          max_players: number;
          created_at: string;
          started_at: string | null;
          ends_at: string | null;
          closed_at: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      game_players: {
        Row: {
          game_id: string;
          user_id: string;
          is_admin: boolean;
          is_playing: boolean;
          joined_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      complete_onboarding: {
        Args: {
          p_birth_date: string;
          p_adult_confirmed: boolean;
          p_terms_accepted: boolean;
          p_pseudo: string;
          p_gender: Gender;
          p_locale?: string;
        };
        Returns: 'ok' | 'already_completed' | 'underage';
      };
      check_my_age: {
        Args: { p_birth_date: string };
        Returns: 'adult' | 'underage';
      };
      update_my_profile: {
        Args: { p_pseudo?: string; p_gender?: Gender; p_locale?: string };
        Returns: undefined;
      };
      set_my_avatar: {
        Args: { p_path: string };
        Returns: string | null;
      };
      clear_my_avatar: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      get_my_plan: { Args: Record<PropertyKey, never>; Returns: Json };
      create_game: {
        Args: {
          p_mode: GameMode;
          p_intensity: number;
          p_duration: GameDuration;
          p_frequency: ChallengeFrequency;
          p_admin_role: AdminRole;
          p_admin_cooldown?: number;
        };
        Returns: string;
      };
      join_game: { Args: { p_code: string }; Returns: Json };
      get_lobby: { Args: { p_game_id: string }; Returns: Json };
      get_my_active_game: { Args: Record<PropertyKey, never>; Returns: Json };
      start_game: { Args: { p_game_id: string }; Returns: string };
      cancel_game: { Args: { p_game_id: string }; Returns: string };
      leave_game: { Args: { p_game_id: string }; Returns: string };
      remove_player: { Args: { p_game_id: string; p_user_id: string }; Returns: string };
      get_game_state: { Args: { p_game_id: string }; Returns: Json };
      open_challenge: { Args: { p_challenge_id: string }; Returns: string };
      answer_challenge: { Args: { p_challenge_id: string; p_accept: boolean }; Returns: string };
      use_joker: { Args: { p_challenge_id: string }; Returns: string };
      report_challenge: { Args: { p_challenge_id: string; p_done: boolean }; Returns: string };
      report_player: {
        Args: { p_game_id: string; p_user: string; p_reason: ReportReason; p_note?: string };
        Returns: undefined;
      };
      report_written_dare: {
        Args: { p_challenge_id: string; p_reason: ReportReason; p_note?: string };
        Returns: undefined;
      };
      block_player: { Args: { p_user: string }; Returns: undefined };
      unblock_player: { Args: { p_user: string }; Returns: undefined };
      get_my_blocks: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_writing_allowed: { Args: Record<PropertyKey, never>; Returns: boolean };
      validate_challenge: { Args: { p_challenge_id: string; p_success: boolean }; Returns: string };
      register_push_token: { Args: { p_token: string; p_platform: string }; Returns: undefined };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      // Milestone 6
      set_paused: { Args: { p_game_id: string; p_paused: boolean }; Returns: string };
      admin_send_challenge: { Args: { p_game_id: string; p_player: string; p_text?: string }; Returns: string };
    };
    Enums: {
      gender: Gender;
      game_mode: GameMode;
      game_status: GameStatus;
      game_duration: GameDuration;
      challenge_frequency: ChallengeFrequency;
      admin_role: AdminRole;
      plan_tier: PlanTier;
      challenge_type: ChallengeType;
      challenge_status: ChallengeStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
