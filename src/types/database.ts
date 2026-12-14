/**
 * TypeScript description of the database (supabase/migrations).
 * Hand-written for milestone 1. Once your project is linked, you can regenerate it:
 *   npx supabase gen types typescript --remote > src/types/database.ts
 */
export type Gender = 'male' | 'female' | 'unspecified';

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
    };
    Enums: { gender: Gender };
    CompositeTypes: { [_ in never]: never };
  };
};
