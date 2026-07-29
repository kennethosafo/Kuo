// Self-contained on purpose — this app is deployed to Vercel with its
// project root set to admin/, so anything reaching outside this
// directory (e.g. re-exporting the mobile app's src/types/database.ts)
// isn't included in what actually gets uploaded/built there. Confirmed
// live: an earlier version of this file did exactly that re-export,
// passed every local `tsc`/`next build` check (this whole repo is on
// disk locally), and then failed on Vercel with a silently-any'd
// Database type once the import target wasn't there.
//
// Only the Functions this app actually calls are typed — every read
// and write here goes through supabase.rpc(...), never
// supabase.from(...), so Tables/Views can stay empty. Mirrors
// supabase/migrations/0074_admin_moderation_dashboard.sql (plus
// 0083_admin_ban_visibility.sql, 0091_admin_content_removal.sql, and
// 0092_report_queue_upgrades.sql); keep both in sync by hand if those
// migrations' RPC signatures change.
export interface Database {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: {
      current_admin_role: {
        Args: Record<string, never>;
        Returns: "owner" | "moderator" | null;
      };
      get_reports_for_review: {
        Args: { status_filter?: "pending" | "reviewed" | "dismissed" | null; page_limit?: number; page_offset?: number };
        Returns: {
          report_id: string;
          reason: string;
          status: "pending" | "reviewed" | "dismissed";
          reported_at: string;
          reporter_id: string;
          reporter_name: string;
          reporter_is_new: boolean;
          target_type: "post" | "community" | "kuo_message" | "event" | "user";
          post_id: string | null;
          post_content: string | null;
          post_is_anonymous: boolean | null;
          community_id: string | null;
          community_name: string | null;
          kuo_message_id: string | null;
          kuo_message_content: string | null;
          kuo_message_sender_id: string | null;
          kuo_message_sender_name: string | null;
          event_id: string | null;
          event_title: string | null;
          event_creator_id: string | null;
          reported_user_id: string | null;
          reported_user_name: string | null;
          author_id: string | null;
          author_name: string | null;
          author_account_created_at: string | null;
          author_is_new: boolean | null;
          target_user_banned: boolean;
          media_url: string | null;
          media_type: "image" | "video" | null;
        }[];
      };
      get_banned_users: {
        Args: { page_limit?: number };
        Returns: {
          id: string;
          full_name: string;
          school: string;
          banned_at: string;
          ban_reason: string | null;
        }[];
      };
      admin_update_report_status: {
        Args: { target_report_id: string; new_status: "pending" | "reviewed" | "dismissed"; reason?: string | null };
        Returns: void;
      };
      admin_ban_user: {
        Args: { target_user_id: string; reason: string };
        Returns: void;
      };
      admin_unban_user: {
        Args: { target_user_id: string };
        Returns: void;
      };
      admin_add_moderator: {
        Args: { target_user_id: string; new_role?: "owner" | "moderator" };
        Returns: void;
      };
      admin_remove_moderator: {
        Args: { target_user_id: string };
        Returns: void;
      };
      admin_delete_post: {
        Args: { target: string; reason?: string | null };
        Returns: void;
      };
      admin_set_spotlight: {
        Args: { target: string; make_spotlight: boolean; reason?: string | null };
        Returns: void;
      };
      get_spotlight_posts: {
        Args: Record<string, never>;
        Returns: { id: string; content: string | null; author_display_name: string | null; created_at: string }[];
      };
      admin_delete_comment: {
        Args: { target: string; reason?: string | null };
        Returns: void;
      };
      admin_delete_kuo_message: {
        Args: { target: string; reason?: string | null };
        Returns: void;
      };
      admin_delete_event: {
        Args: { target: string; reason?: string | null };
        Returns: void;
      };
      get_admin_users: {
        Args: Record<string, never>;
        Returns: { id: string; full_name: string; role: "owner" | "moderator"; created_at: string }[];
      };
      find_user_id_by_email: {
        Args: { target_email: string };
        Returns: string | null;
      };
      get_moderation_log: {
        Args: { page_limit?: number };
        Returns: {
          id: string;
          actor_id: string;
          actor_name: string | null;
          action: string;
          target_type: string;
          target_id: string | null;
          reason: string | null;
          created_at: string;
        }[];
      };
      get_signup_trend: {
        Args: { weeks?: number };
        Returns: { week_start: string; signups: number; profiles_completed: number }[];
      };
      get_weekly_funnel: {
        Args: { weeks?: number };
        Returns: {
          cohort_week: string;
          cohort_size: number;
          profile_completed: number;
          joined_kuo_7d: number;
          activated_7d: number;
          returned_next_week: number;
        }[];
      };
      get_active_user_snapshot: {
        Args: Record<string, never>;
        Returns: { dau: number; wau: number; mau: number; dau_mau_ratio: number | null; computed_at: string }[];
      };
      get_retention_cohorts: {
        Args: { weeks?: number };
        Returns: {
          cohort_week: string;
          cohort_size: number;
          d1_retained: number;
          w1_retained: number;
          m1_retained: number;
        }[];
      };
      get_community_health: {
        Args: Record<string, never>;
        Returns: {
          community_id: string;
          name: string;
          visibility: "public" | "private";
          member_count: number;
          active_members_30d: number;
          posts_30d: number;
          kuo_messages_30d: number;
          is_new_7d: boolean;
          is_inactive_30d: boolean;
          health_score: number | null;
        }[];
      };
      get_event_metrics: {
        Args: { weeks?: number };
        Returns: { week_start: string; events_created: number; total_interest: number }[];
      };
      get_network_growth: {
        Args: { weeks?: number };
        Returns: {
          week_start: string;
          connections_sent: number;
          connections_accepted: number;
          private_kuo_joins: number;
        }[];
      };
      get_safety_overview: {
        Args: Record<string, never>;
        Returns: {
          pending_reports: number;
          avg_pending_report_age_hours: number;
          bans_total: number;
          bans_30d: number;
          blocked_relationships_total: number;
        }[];
      };
      get_reports_by_type: {
        Args: Record<string, never>;
        Returns: { target_type: string; total: number; pending: number }[];
      };
      get_campus_comparison: {
        Args: Record<string, never>;
        Returns: {
          school: string;
          signups_total: number;
          signups_30d: number;
          wau: number;
          retained_7d_rate: number | null;
          events_30d: number;
          reports_30d: number;
        }[];
      };
    };
  };
}
