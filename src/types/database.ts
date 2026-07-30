export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string
          id: string
          role: string
        }
        Insert: {
          created_at?: string
          id: string
          role: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_users_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      bookmarks: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookmarks_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookmarks_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookmarks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookmarks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookmarks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          author_avatar_url: string | null
          author_display_name: string | null
          author_id: string
          author_year_level: string | null
          content: string | null
          created_at: string
          id: string
          parent_comment_id: string | null
          post_id: string
        }
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_year_level?: string | null
          content?: string | null
          created_at?: string
          id?: string
          parent_comment_id?: string | null
          post_id: string
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_year_level?: string | null
          content?: string | null
          created_at?: string
          id?: string
          parent_comment_id?: string | null
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "comments_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      communities: {
        Row: {
          avatar_url: string | null
          banner_url: string | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          invite_code: string
          name: string
          visibility: string
        }
        Insert: {
          avatar_url?: string | null
          banner_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          invite_code?: string
          name: string
          visibility?: string
        }
        Update: {
          avatar_url?: string | null
          banner_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          invite_code?: string
          name?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "communities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          community_id: string
          id: string
          joined_at: string
          last_read_at: string | null
          mentions_only: boolean
          role: string
          user_id: string
        }
        Insert: {
          community_id: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          mentions_only?: boolean
          role?: string
          user_id: string
        }
        Update: {
          community_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string | null
          mentions_only?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      connections: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          responded_at: string | null
          status: string
          user_high: string | null
          user_low: string | null
        }
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          responded_at?: string | null
          status?: string
          user_high?: string | null
          user_low?: string | null
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          responded_at?: string | null
          status?: string
          user_high?: string | null
          user_low?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "connections_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          last_read_at: string | null
          user_id: string
        }
        Insert: {
          conversation_id: string
          id?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations_with_preview"
            referencedColumns: ["conversation_id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          id: string
          is_group: boolean
          name: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_group?: boolean
          name?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_group?: boolean
          name?: string | null
        }
        Relationships: []
      }
      event_interest: {
        Row: {
          created_at: string
          event_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_interest_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_interest_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_interest_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "public_event_shares"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      event_media: {
        Row: {
          created_at: string
          display_order: number
          event_id: string
          id: string
          media_type: string
          media_url: string
          thumbnail_url: string | null
        }
        Insert: {
          created_at?: string
          display_order?: number
          event_id: string
          id?: string
          media_type: string
          media_url: string
          thumbnail_url?: string | null
        }
        Update: {
          created_at?: string
          display_order?: number
          event_id?: string
          id?: string
          media_type?: string
          media_url?: string
          thumbnail_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "public_event_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          creator_id: string
          description: string | null
          end_time: string | null
          id: string
          location: string
          photo_url: string | null
          registration_url: string | null
          school: string
          start_time: string
          title: string
        }
        Insert: {
          created_at?: string
          creator_id?: string
          description?: string | null
          end_time?: string | null
          id?: string
          location: string
          photo_url?: string | null
          registration_url?: string | null
          school: string
          start_time: string
          title: string
        }
        Update: {
          created_at?: string
          creator_id?: string
          description?: string | null
          end_time?: string | null
          id?: string
          location?: string
          photo_url?: string | null
          registration_url?: string | null
          school?: string
          start_time?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string
          game_type: string
          id: string
          state: Json
          updated_at: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          created_by: string
          game_type?: string
          id?: string
          state: Json
          updated_at?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string
          game_type?: string
          id?: string
          state?: Json
          updated_at?: string
        }
        Relationships: []
      }
      gpa_courses: {
        Row: {
          created_at: string
          credit_hours: number
          grade: string
          id: string
          name: string
          semester: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credit_hours: number
          grade: string
          id?: string
          name: string
          semester?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credit_hours?: number
          grade?: string
          id?: string
          name?: string
          semester?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gpa_courses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gpa_courses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gpa_courses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_channel_reads: {
        Row: {
          channel_id: string
          id: string
          last_read_at: string | null
          user_id: string
        }
        Insert: {
          channel_id: string
          id?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          channel_id?: string
          id?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kuo_channel_reads_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channel_reads_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channel_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channel_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channel_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_channels: {
        Row: {
          community_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_default: boolean
          name: string
          type: string
        }
        Insert: {
          community_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          type?: string
        }
        Update: {
          community_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "kuo_channels_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channels_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_message_views: {
        Row: {
          id: string
          message_id: string
          viewed_at: string
          viewer_id: string
        }
        Insert: {
          id?: string
          message_id: string
          viewed_at?: string
          viewer_id: string
        }
        Update: {
          id?: string
          message_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kuo_message_views_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_message_views_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_message_views_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_message_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_message_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_message_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_messages: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          channel_id: string | null
          community_id: string
          content: string | null
          created_at: string
          id: string
          media_path: string | null
          document_name: string | null
          document_path: string | null
          document_size: number | null
          media_type: 'image' | 'video' | null
          parent_message_id: string | null
          pinned_at: string | null
          pinned_by: string | null
          search_vector: unknown
          sender_avatar_url: string | null
          sender_display_name: string | null
          sender_id: string
          shared_profile_id: string | null
          view_once: boolean
        }
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          channel_id?: string | null
          community_id: string
          content?: string | null
          created_at?: string
          id?: string
          media_path?: string | null
          document_name?: string | null
          document_path?: string | null
          document_size?: number | null
          media_type?: string | null
          parent_message_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          search_vector?: unknown
          sender_avatar_url?: string | null
          sender_display_name?: string | null
          sender_id?: string
          shared_profile_id?: string | null
          view_once?: boolean
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          channel_id?: string | null
          community_id?: string
          content?: string | null
          created_at?: string
          id?: string
          media_path?: string | null
          document_name?: string | null
          document_path?: string | null
          document_size?: number | null
          media_type?: string | null
          parent_message_id?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          search_vector?: unknown
          sender_avatar_url?: string | null
          sender_display_name?: string | null
          sender_id?: string
          shared_profile_id?: string | null
          view_once?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_shared_profile_id_fkey"
            columns: ["shared_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: []
      }
      likes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          content: string | null
          conversation_id: string
          created_at: string
          id: string
          game_id: string | null
          media_path: string | null
          document_name: string | null
          document_path: string | null
          document_size: number | null
          media_type: 'image' | 'video' | null
          parent_message_id: string | null
          search_vector: unknown
          sender_id: string
          shared_event_id: string | null
          shared_post_id: string | null
          shared_profile_id: string | null
          view_once: boolean
          viewed_at: string | null
        }
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          content?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          game_id?: string | null
          media_path?: string | null
          document_name?: string | null
          document_path?: string | null
          document_size?: number | null
          media_type?: string | null
          parent_message_id?: string | null
          search_vector?: unknown
          sender_id?: string
          shared_event_id?: string | null
          shared_post_id?: string | null
          shared_profile_id?: string | null
          view_once?: boolean
          viewed_at?: string | null
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          content?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          game_id?: string | null
          media_path?: string | null
          document_name?: string | null
          document_path?: string | null
          document_size?: number | null
          media_type?: string | null
          parent_message_id?: string | null
          search_vector?: unknown
          sender_id?: string
          shared_event_id?: string | null
          shared_post_id?: string | null
          shared_profile_id?: string | null
          view_once?: boolean
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_profile_id_fkey"
            columns: ["shared_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations_with_preview"
            referencedColumns: ["conversation_id"]
          },
          {
            foreignKeyName: "messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_event_id_fkey"
            columns: ["shared_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_event_id_fkey"
            columns: ["shared_event_id"]
            isOneToOne: false
            referencedRelation: "events_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_post_id_fkey"
            columns: ["shared_post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_post_id_fkey"
            columns: ["shared_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          reason: string | null
          target_id: string | null
          target_type: string
        }
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          reason?: string | null
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          reason?: string | null
          target_id?: string | null
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      muted_phrases: {
        Row: {
          created_at: string
          id: string
          phrase: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          phrase: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          phrase?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "muted_phrases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muted_phrases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muted_phrases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_mutes: {
        Row: {
          community_id: string | null
          created_at: string
          id: string
          post_id: string | null
          user_id: string
        }
        Insert: {
          community_id?: string | null
          created_at?: string
          id?: string
          post_id?: string | null
          user_id: string
        }
        Update: {
          community_id?: string | null
          created_at?: string
          id?: string
          post_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_mutes_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_mutes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          comment_id: string | null
          community_id: string | null
          created_at: string
          emoji: string | null
          id: string
          kuo_message_id: string | null
          post_id: string | null
          read_at: string | null
          recipient_id: string
          story_id: string | null
          type: string
        }
        Insert: {
          actor_id?: string | null
          comment_id?: string | null
          community_id?: string | null
          created_at?: string
          emoji?: string | null
          id?: string
          kuo_message_id?: string | null
          post_id?: string | null
          read_at?: string | null
          recipient_id: string
          story_id?: string | null
          type: string
        }
        Update: {
          actor_id?: string | null
          comment_id?: string | null
          community_id?: string | null
          created_at?: string
          emoji?: string | null
          id?: string
          kuo_message_id?: string | null
          post_id?: string | null
          read_at?: string | null
          recipient_id?: string
          story_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories_feed"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          content: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_votes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          selected_option: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          selected_option: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          selected_option?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          answer_question_id: string | null
          audio_duration_seconds: number | null
          audio_url: string | null
          author_avatar_url: string | null
          author_display_name: string | null
          author_id: string
          author_school: string | null
          author_year_level: string | null
          category: string
          community_id: string | null
          content: string | null
          created_at: string
          id: string
          image_url: string | null
          is_anonymous: boolean
          is_spotlight: boolean
          lost_or_found: string | null
          poll_options: Json | null
          search_vector: unknown
        }
        Insert: {
          answer_question_id?: string | null
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_school?: string | null
          author_year_level?: string | null
          category?: string
          community_id?: string | null
          content?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_anonymous?: boolean
          is_spotlight?: boolean
          lost_or_found?: string | null
          poll_options?: Json | null
          search_vector?: unknown
        }
        Update: {
          answer_question_id?: string | null
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_school?: string | null
          author_year_level?: string | null
          category?: string
          community_id?: string | null
          content?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_anonymous?: boolean
          is_spotlight?: boolean
          lost_or_found?: string | null
          poll_options?: Json | null
          search_vector?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "posts_answer_question_id_fkey"
            columns: ["answer_question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          ban_reason: string | null
          banned_at: string | null
          bio: string | null
          cover_url: string | null
          created_at: string
          full_name: string
          grading_system: string
          hidden_categories: string[]
          id: string
          is_official: boolean
          last_active_at: string | null
          mentions_only: boolean
          push_muted_types: string[]
          school: string
          show_year_level: boolean
          upload_token: string
          year_level: string
        }
        Insert: {
          avatar_url?: string | null
          ban_reason?: string | null
          banned_at?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          full_name: string
          grading_system?: string
          hidden_categories?: string[]
          id: string
          is_official?: boolean
          last_active_at?: string | null
          mentions_only?: boolean
          push_muted_types?: string[]
          school: string
          show_year_level?: boolean
          upload_token?: string
          year_level: string
        }
        Update: {
          avatar_url?: string | null
          ban_reason?: string | null
          banned_at?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          full_name?: string
          grading_system?: string
          hidden_categories?: string[]
          id?: string
          is_official?: boolean
          last_active_at?: string | null
          mentions_only?: boolean
          push_muted_types?: string[]
          school?: string
          show_year_level?: boolean
          upload_token?: string
          year_level?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      questions: {
        Row: {
          answered_at: string | null
          asker_id: string
          content: string
          created_at: string
          id: string
          recipient_id: string
        }
        Insert: {
          answered_at?: string | null
          asker_id: string
          content: string
          created_at?: string
          id?: string
          recipient_id: string
        }
        Update: {
          answered_at?: string | null
          asker_id?: string
          content?: string
          created_at?: string
          id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_asker_id_fkey"
            columns: ["asker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          community_id: string | null
          created_at: string
          event_id: string | null
          id: string
          kuo_message_id: string | null
          post_id: string | null
          reason: string
          reported_user_id: string | null
          reporter_id: string
          status: string
        }
        Insert: {
          community_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kuo_message_id?: string | null
          post_id?: string | null
          reason: string
          reported_user_id?: string | null
          reporter_id?: string
          status?: string
        }
        Update: {
          community_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kuo_message_id?: string | null
          post_id?: string | null
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "public_event_shares"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      shares: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shares_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shares_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      stories: {
        Row: {
          author_avatar_url: string | null
          author_display_name: string | null
          author_id: string
          author_year_level: string | null
          caption: string | null
          created_at: string
          expires_at: string
          id: string
          image_url: string | null
          is_front_camera: boolean
          media_type: string
          video_url: string | null
        }
        Insert: {
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_year_level?: string | null
          caption?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          image_url?: string | null
          is_front_camera?: boolean
          media_type?: string
          video_url?: string | null
        }
        Update: {
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string
          author_year_level?: string | null
          caption?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          image_url?: string | null
          is_front_camera?: boolean
          media_type?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      story_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          reactor_id: string
          story_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          reactor_id: string
          story_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          reactor_id?: string
          story_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories_feed"
            referencedColumns: ["id"]
          },
        ]
      }
      story_views: {
        Row: {
          id: string
          story_id: string
          viewed_at: string
          viewer_id: string
        }
        Insert: {
          id?: string
          story_id: string
          viewed_at?: string
          viewer_id: string
        }
        Update: {
          id?: string
          story_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_views_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_views_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      timetable_entries: {
        Row: {
          color: string
          course_name: string
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          location: string | null
          start_time: string
          user_id: string
        }
        Insert: {
          color?: string
          course_name: string
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          location?: string | null
          start_time: string
          user_id: string
        }
        Update: {
          color?: string
          course_name?: string
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          location?: string | null
          start_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "timetable_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timetable_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timetable_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      trivia_answers: {
        Row: {
          answered_at: string
          game_id: string
          id: string
          is_correct: boolean
          question_index: number
          selected_index: number
          user_id: string
        }
        Insert: {
          answered_at?: string
          game_id: string
          id?: string
          is_correct: boolean
          question_index: number
          selected_index: number
          user_id: string
        }
        Update: {
          answered_at?: string
          game_id?: string
          id?: string
          is_correct?: boolean
          question_index?: number
          selected_index?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trivia_answers_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "trivia_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_answers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_answers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_answers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      trivia_games: {
        Row: {
          channel_id: string
          community_id: string
          created_at: string
          current_question_index: number
          host_id: string
          id: string
          question_ids: string[]
          question_started_at: string | null
          status: string
        }
        Insert: {
          channel_id: string
          community_id: string
          created_at?: string
          current_question_index?: number
          host_id: string
          id?: string
          question_ids: string[]
          question_started_at?: string | null
          status?: string
        }
        Update: {
          channel_id?: string
          community_id?: string
          created_at?: string
          current_question_index?: number
          host_id?: string
          id?: string
          question_ids?: string[]
          question_started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "trivia_games_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trivia_games_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      trivia_questions: {
        Row: {
          active: boolean
          correct_index: number
          id: string
          options: Json
          question: string
        }
        Insert: {
          active?: boolean
          correct_index: number
          id?: string
          options: Json
          question: string
        }
        Update: {
          active?: boolean
          correct_index?: number
          id?: string
          options?: Json
          question?: string
        }
        Relationships: []
      }
      voice_channel_sessions: {
        Row: {
          channel_id: string
          id: string
          joined_at: string
          left_at: string | null
          user_id: string
        }
        Insert: {
          channel_id: string
          id?: string
          joined_at?: string
          left_at?: string | null
          user_id: string
        }
        Update: {
          channel_id?: string
          id?: string
          joined_at?: string
          left_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_channel_sessions_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_channel_sessions_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_channel_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_channel_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_channel_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      blocks_with_profile: {
        Row: {
          blocked_avatar_url: string | null
          blocked_full_name: string
          blocked_id: string
          blocked_school: string | null
          blocked_year_level: string | null
          created_at: string
          id: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      comments_feed: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          author_avatar_url: string | null
          author_display_name: string | null
          author_id: string | null
          author_year_level: string | null
          content: string | null
          created_at: string
          id: string
          parent_comment_id: string | null
          post_id: string
        }
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string | null
          author_year_level?: never
          content?: string | null
          created_at?: string | null
          id?: string | null
          parent_comment_id?: string | null
          post_id?: string | null
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string | null
          author_year_level?: never
          content?: string | null
          created_at?: string | null
          id?: string | null
          parent_comment_id?: string | null
          post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "comments_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      communities_with_membership: {
        Row: {
          avatar_url: string | null
          banner_url: string | null
          category: CommunityCategory | null
          created_at: string
          created_by_me: boolean
          description: string | null
          id: string
          invite_code: string | null
          is_muted: boolean | null
          joined_by_me: boolean
          member_count: number
          messages_last_7d: number
          my_mentions_only: boolean | null
          my_role: 'admin' | 'member' | 'owner' | null
          name: string
          unread_message_count: number
          visibility: string | null
        }
        Insert: {
          avatar_url?: string | null
          banner_url?: string | null
          category?: string | null
          created_at?: string | null
          created_by_me?: never
          description?: string | null
          id?: string | null
          invite_code?: never
          is_muted?: never
          joined_by_me?: never
          member_count?: never
          messages_last_7d?: never
          my_mentions_only?: never
          my_role?: never
          name?: string | null
          unread_message_count?: never
          visibility?: string | null
        }
        Update: {
          avatar_url?: string | null
          banner_url?: string | null
          category?: string | null
          created_at?: string | null
          created_by_me?: never
          description?: string | null
          id?: string | null
          invite_code?: never
          is_muted?: never
          joined_by_me?: never
          member_count?: never
          messages_last_7d?: never
          my_mentions_only?: never
          my_role?: never
          name?: string | null
          unread_message_count?: never
          visibility?: string | null
        }
        Relationships: []
      }
      community_roster: {
        Row: {
          avatar_url: string | null
          community_id: string | null
          full_name: string
          id: string
          joined_at: string
          role: string
          user_id: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      connections_with_profile: {
        Row: {
          created_at: string
          id: string
          is_requester: boolean
          other_avatar_url: string | null
          other_full_name: string
          other_school: string | null
          other_user_id: string
          other_year_level: string | null
          responded_at: string | null
          status: string
        }
        Relationships: []
      }
      conversations_with_preview: {
        Row: {
          conversation_id: string
          created_at: string
          group_title: string | null
          is_group: boolean
          last_message: string | null
          last_message_at: string | null
          member_count: number
          other_user_avatar_url: string | null
          other_user_id: string
          other_user_is_official: boolean | null
          other_user_last_active_at: string | null
          other_user_last_read_at: string | null
          other_user_name: string
          unread_count: number
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["other_user_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["other_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey"
            columns: ["other_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      events_feed: {
        Row: {
          created_at: string
          creator_avatar_url: string | null
          creator_display_name: string
          creator_id: string
          description: string | null
          end_time: string | null
          id: string
          interested_by_me: boolean
          interested_count: number
          is_mine: boolean
          location: string | null
          media: EventMediaItem[]
          photo_url: string | null
          primary_media_thumbnail_url: string | null
          primary_media_type: string | null
          primary_media_url: string | null
          registration_url: string | null
          school: string | null
          start_time: string
          title: string
        }
        Relationships: [
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_posts: {
        Row: {
          answer_question_id: string | null
          answer_question_text: string | null
          audio_duration_seconds: number | null
          audio_url: string | null
          author_avatar_url: string | null
          author_display_name: string | null
          author_id: string | null
          author_is_official: boolean
          author_year_level: string | null
          bookmark_count: number
          bookmarked_by_me: boolean
          category: PostCategory
          comment_count: number
          community_id: string | null
          content: string | null
          created_at: string
          id: string
          image_url: string | null
          is_anonymous: boolean
          is_mine: boolean
          is_spotlight: boolean
          is_thread_muted: boolean
          like_count: number
          liked_by_me: boolean
          lost_or_found: LostOrFound | null
          my_poll_vote: number | null
          poll_options: string[] | null
          poll_vote_counts: number[] | null
          recent_likers: FeedPostRecentLiker[] | null
          school: string | null
          search_vector: unknown
          share_count: number
        }
        Insert: {
          answer_question_id?: string | null
          answer_question_text?: never
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: never
          author_display_name?: never
          author_id?: never
          author_is_official?: never
          author_year_level?: never
          bookmark_count?: never
          bookmarked_by_me?: never
          category?: string | null
          comment_count?: never
          community_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          image_url?: string | null
          is_anonymous?: boolean | null
          is_mine?: never
          is_spotlight?: boolean | null
          is_thread_muted?: never
          like_count?: never
          liked_by_me?: never
          lost_or_found?: string | null
          my_poll_vote?: never
          poll_options?: Json | null
          poll_vote_counts?: never
          recent_likers?: never
          school?: never
          search_vector?: unknown
          share_count?: never
        }
        Update: {
          answer_question_id?: string | null
          answer_question_text?: never
          audio_duration_seconds?: number | null
          audio_url?: string | null
          author_avatar_url?: never
          author_display_name?: never
          author_id?: never
          author_is_official?: never
          author_year_level?: never
          bookmark_count?: never
          bookmarked_by_me?: never
          category?: string | null
          comment_count?: never
          community_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          image_url?: string | null
          is_anonymous?: boolean | null
          is_mine?: never
          is_spotlight?: boolean | null
          is_thread_muted?: never
          like_count?: never
          liked_by_me?: never
          lost_or_found?: string | null
          my_poll_vote?: never
          poll_options?: Json | null
          poll_vote_counts?: never
          recent_likers?: never
          school?: never
          search_vector?: unknown
          share_count?: never
        }
        Relationships: [
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_channels_with_unread: {
        Row: {
          community_id: string
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          name: string
          type: 'text' | 'voice'
          unread_count: number
        }
        Insert: {
          community_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          is_default?: boolean | null
          name?: string | null
          type?: string | null
          unread_count?: never
        }
        Update: {
          community_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          is_default?: boolean | null
          name?: string | null
          type?: string | null
          unread_count?: never
        }
        Relationships: [
          {
            foreignKeyName: "kuo_channels_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_channels_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_messages_with_reply_count: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          channel_id: string | null
          community_id: string
          content: string | null
          created_at: string
          id: string
          is_mine: boolean
          media_path: string | null
          media_type: 'image' | 'video' | null
          parent_message_id: string | null
          pinned_at: string | null
          reply_count: number
          sender_avatar_url: string | null
          sender_display_name: string | null
          sender_id: string
          shared_profile_id: string | null
          document_name: string | null
          document_path: string | null
          document_size: number | null
          view_once: boolean
          viewed_by_me: boolean
        }
        Insert: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          channel_id?: string | null
          community_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          is_mine?: never
          media_path?: string | null
          media_type?: string | null
          parent_message_id?: string | null
          pinned_at?: string | null
          reply_count?: never
          sender_avatar_url?: string | null
          sender_display_name?: string | null
          sender_id?: string | null
          view_once?: boolean | null
          viewed_by_me?: never
        }
        Update: {
          audio_duration_seconds?: number | null
          audio_url?: string | null
          channel_id?: string | null
          community_id?: string | null
          content?: string | null
          created_at?: string | null
          id?: string | null
          is_mine?: never
          media_path?: string | null
          media_type?: string | null
          parent_message_id?: string | null
          pinned_at?: string | null
          reply_count?: never
          sender_avatar_url?: string | null
          sender_display_name?: string | null
          sender_id?: string | null
          view_once?: boolean | null
          viewed_by_me?: never
        }
        Relationships: [
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      kuo_pinned_messages: {
        Row: {
          audio_duration_seconds: number | null
          audio_url: string | null
          channel_id: string
          community_id: string
          content: string | null
          created_at: string
          id: string
          media_path: string | null
          media_type: 'image' | 'video' | null
          pinned_at: string
          pinned_by: string | null
          pinned_by_name: string | null
          sender_avatar_url: string | null
          sender_display_name: string | null
          sender_id: string
        }
        Relationships: [
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "kuo_channels_with_unread"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kuo_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      my_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          status: string
          target_summary: string
          target_type: string
        }
        Relationships: []
      }
      notes_feed: {
        Row: {
          author_avatar_url: string | null
          author_full_name: string
          content: string
          created_at: string
          id: string
          user_id: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications_feed: {
        Row: {
          actor_avatar_url: string | null
          actor_display_name: string | null
          actor_id: string | null
          comment_id: string | null
          comment_preview: string | null
          community_id: string | null
          community_name: string | null
          created_at: string
          emoji: string | null
          id: string
          kuo_message_id: string | null
          kuo_message_preview: string | null
          post_id: string | null
          post_preview: string | null
          read_at: string | null
          story_id: string | null
          type: NotificationType
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments_feed"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities_with_membership"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_messages_with_reply_count"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_kuo_message_id_fkey"
            columns: ["kuo_message_id"]
            isOneToOne: false
            referencedRelation: "kuo_pinned_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories_feed"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_view: {
        Row: {
          avatar_url: string | null
          bio: string | null
          cover_url: string | null
          created_at: string
          full_name: string
          id: string
          is_official: boolean
          school: string | null
          year_level: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          is_official?: boolean | null
          school?: string | null
          year_level?: never
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          is_official?: boolean | null
          school?: string | null
          year_level?: never
        }
        Relationships: []
      }
      profiles_search: {
        Row: {
          avatar_url: string | null
          full_name: string
          id: string
          school: string | null
          year_level: string | null
        }
        Insert: {
          avatar_url?: string | null
          full_name?: string | null
          id?: string | null
          school?: string | null
          year_level?: string | null
        }
        Update: {
          avatar_url?: string | null
          full_name?: string | null
          id?: string | null
          school?: string | null
          year_level?: string | null
        }
        Relationships: []
      }
      public_event_shares: {
        Row: {
          description: string | null
          end_time: string | null
          id: string | null
          interested_count: number | null
          location: string | null
          photo_url: string | null
          primary_media_thumbnail_url: string | null
          primary_media_type: string | null
          primary_media_url: string | null
          start_time: string | null
          title: string | null
        }
        Insert: {
          description?: string | null
          end_time?: string | null
          id?: string | null
          interested_count?: never
          location?: string | null
          photo_url?: string | null
          primary_media_thumbnail_url?: never
          primary_media_type?: never
          primary_media_url?: never
          start_time?: string | null
          title?: string | null
        }
        Update: {
          description?: string | null
          end_time?: string | null
          id?: string | null
          interested_count?: never
          location?: string | null
          photo_url?: string | null
          primary_media_thumbnail_url?: never
          primary_media_type?: never
          primary_media_url?: never
          start_time?: string | null
          title?: string | null
        }
        Relationships: []
      }
      questions_inbox: {
        Row: {
          answered_at: string | null
          content: string
          created_at: string
          id: string
        }
        Insert: {
          answered_at?: never
          content?: never
          created_at?: never
          id?: never
        }
        Update: {
          answered_at?: never
          content?: never
          created_at?: never
          id?: never
        }
        Relationships: []
      }
      stories_feed: {
        Row: {
          author_avatar_url: string | null
          author_display_name: string
          author_id: string
          author_year_level: string | null
          caption: string | null
          created_at: string
          expires_at: string
          id: string
          image_url: string | null
          is_front_camera: boolean
          is_mine: boolean
          media_type: string
          video_url: string | null
          viewed_by_me: boolean
        }
        Insert: {
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string | null
          author_year_level?: string | null
          caption?: string | null
          created_at?: string | null
          expires_at?: string | null
          id?: string | null
          image_url?: string | null
          is_front_camera?: boolean | null
          is_mine?: never
          media_type?: string | null
          video_url?: string | null
          viewed_by_me?: never
        }
        Update: {
          author_avatar_url?: string | null
          author_display_name?: string | null
          author_id?: string | null
          author_year_level?: string | null
          caption?: string | null
          created_at?: string | null
          expires_at?: string | null
          id?: string | null
          image_url?: string | null
          is_front_camera?: boolean | null
          is_mine?: never
          media_type?: string | null
          video_url?: string | null
          viewed_by_me?: never
        }
        Relationships: [
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
        ]
      }
      story_reactions_for_author: {
        Row: {
          created_at: string | null
          emoji: string | null
          id: string
          reactor_avatar_url: string | null
          reactor_display_name: string | null
          reactor_id: string | null
          story_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profile_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_reactor_id_fkey"
            columns: ["reactor_id"]
            isOneToOne: false
            referencedRelation: "profiles_search"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_reactions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories_feed"
            referencedColumns: ["id"]
          },
        ]
      }
      trivia_game_state: {
        Row: {
          channel_id: string
          community_id: string
          created_at: string
          current_options: string[] | null
          current_question: string | null
          current_question_index: number
          host_display_name: string
          host_id: string
          id: string
          member_count: number
          question_started_at: string | null
          scores: TriviaScoreEntry[]
          status: 'lobby' | 'active' | 'finished'
        }
        Relationships: []
      }
    }
    Functions: {
      add_group_member: {
        Args: { new_user_id: string; target_conversation_id: string }
        Returns: undefined
      }
      admin_add_moderator: {
        Args: { new_role?: string; target_user_id: string }
        Returns: undefined
      }
      admin_ban_user: {
        Args: { reason: string; target_user_id: string }
        Returns: undefined
      }
      admin_remove_moderator: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      admin_unban_user: { Args: { target_user_id: string }; Returns: undefined }
      admin_update_report_status: {
        Args: { new_status: string; reason?: string; target_report_id: string }
        Returns: undefined
      }
      advance_trivia_question: {
        Args: { target_game_id: string }
        Returns: undefined
      }
      answer_question: {
        Args: { answer_content: string; target_question_id: string }
        Returns: string
      }
      answer_trivia_question: {
        Args: { chosen: number; target_game_id: string }
        Returns: undefined
      }
      begin_trivia_question: {
        Args: { target_game_id: string }
        Returns: undefined
      }
      block_user: { Args: { target_user_id: string }; Returns: undefined }
      cancel_trivia_game: {
        Args: { target_game_id: string }
        Returns: undefined
      }
      chat_media_can_view: {
        Args: { path: string; requester: string }
        Returns: boolean
      }
      conversation_has_blocked_participant: {
        Args: { target_conversation_id: string }
        Returns: boolean
      }
      create_group_conversation: {
        Args: { group_name: string | null; member_ids: string[] }
        Returns: string
      }
      current_admin_role: { Args: never; Returns: string }
      current_user_is_banned: { Args: never; Returns: boolean }
      delete_account: { Args: never; Returns: undefined }
      delete_event: { Args: { target_event_id: string }; Returns: undefined }
      delete_post: { Args: { target_post_id: string }; Returns: undefined }
      delete_question: { Args: { target_question_id: string }; Returns: undefined }
      delete_story: { Args: { target_story_id: string }; Returns: undefined }
      discover_communities: {
        Args: { lens: string; p_limit?: number; p_offset?: number }
        Returns: Database["public"]["Views"]["communities_with_membership"]["Row"][]
        SetofOptions: {
          from: "*"
          to: "communities_with_membership"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      discover_feed: {
        Args: { p_limit?: number; p_offset?: number; p_seed: number }
        Returns: Database["public"]["Views"]["feed_posts"]["Row"][]
        SetofOptions: {
          from: "*"
          to: "feed_posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      find_user_id_by_email: { Args: { target_email: string }; Returns: string }
      get_active_user_snapshot: {
        Args: never
        Returns: {
          computed_at: string
          dau: number
          dau_mau_ratio: number
          mau: number
          wau: number
        }[]
      }
      get_admin_users: {
        Args: never
        Returns: {
          created_at: string
          full_name: string
          id: string
          role: string
        }[]
      }
      get_banned_users: {
        Args: never
        Returns: {
          ban_reason: string
          banned_at: string
          full_name: string
          id: string
          school: string
        }[]
      }
      get_campus_comparison: {
        Args: never
        Returns: {
          events_30d: number
          reports_30d: number
          retained_7d_rate: number
          school: string
          signups_30d: number
          signups_total: number
          wau: number
        }[]
      }
      get_community_health: {
        Args: never
        Returns: {
          active_members_30d: number
          community_id: string
          health_score: number
          is_inactive_30d: boolean
          is_new_7d: boolean
          kuo_messages_30d: number
          member_count: number
          name: string
          posts_30d: number
          visibility: string
        }[]
      }
      get_event_metrics: {
        Args: { weeks?: number }
        Returns: {
          events_created: number
          total_interest: number
          week_start: string
        }[]
      }
      get_kuo_invite_preview: {
        Args: { target_code: string }
        Returns: {
          already_joined: boolean
          avatar_url: string
          description: string
          id: string
          member_count: number
          name: string
          visibility: string
        }[]
      }
      get_moderation_log: {
        Args: never
        Returns: {
          action: string
          actor_id: string
          actor_name: string
          created_at: string
          id: string
          reason: string
          target_id: string
          target_type: string
        }[]
      }
      get_network_growth: {
        Args: { weeks?: number }
        Returns: {
          connections_accepted: number
          connections_sent: number
          private_kuo_joins: number
          week_start: string
        }[]
      }
      get_or_create_dm: { Args: { other_user_id: string }; Returns: string }
      make_tic_tac_toe_move: { Args: { target_game_id: string; cell_position: number }; Returns: undefined }
      start_tic_tac_toe: { Args: { target_conversation_id: string }; Returns: string }
      get_post_likers: {
        Args: { target_post_id: string }
        Returns: {
          avatar_url: string
          full_name: string
          user_id: string
          year_level: string
        }[]
      }
      get_reports_by_type: {
        Args: never
        Returns: {
          pending: number
          target_type: string
          total: number
        }[]
      }
      get_reports_for_review: {
        Args: never
        Returns: {
          author_account_created_at: string
          author_id: string
          author_is_new: boolean
          author_name: string
          community_id: string
          community_name: string
          event_creator_id: string
          event_id: string
          event_title: string
          kuo_message_content: string
          kuo_message_id: string
          kuo_message_sender_id: string
          kuo_message_sender_name: string
          post_content: string
          post_id: string
          post_is_anonymous: boolean
          reason: string
          report_id: string
          reported_at: string
          reported_user_id: string
          reported_user_name: string
          reporter_id: string
          reporter_is_new: boolean
          reporter_name: string
          status: string
          target_type: string
          target_user_banned: boolean
        }[]
      }
      get_retention_cohorts: {
        Args: { weeks?: number }
        Returns: {
          cohort_size: number
          cohort_week: string
          d1_retained: number
          m1_retained: number
          w1_retained: number
        }[]
      }
      get_safety_overview: {
        Args: never
        Returns: {
          avg_pending_report_age_hours: number
          bans_30d: number
          bans_total: number
          blocked_relationships_total: number
          pending_reports: number
        }[]
      }
      get_signup_trend: {
        Args: { weeks?: number }
        Returns: {
          profiles_completed: number
          signups: number
          week_start: string
        }[]
      }
      get_user_posts: {
        Args: { p_limit?: number; p_offset?: number; target_user_id: string }
        Returns: Database["public"]["Views"]["feed_posts"]["Row"][]
        SetofOptions: {
          from: "*"
          to: "feed_posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_weekly_funnel: {
        Args: { weeks?: number }
        Returns: {
          activated_7d: number
          cohort_size: number
          cohort_week: string
          joined_kuo_7d: number
          profile_completed: number
          returned_next_week: number
        }[]
      }
      is_blocked_either_way: {
        Args: { other_user_id: string }
        Returns: boolean
      }
      is_valid_trivia_options: {
        Args: { options: Json }
        Returns: boolean
      }
      join_kuo_by_invite_code: {
        Args: { target_code: string }
        Returns: string
      }
      join_voice_channel: {
        Args: { target_channel_id: string }
        Returns: undefined
      }
      kick_community_member: {
        Args: { target_community_id: string; target_user_id: string }
        Returns: undefined
      }
      kuo_message_is_top_level: {
        Args: { target_community_id: string; target_message_id: string }
        Returns: boolean
      }
      leave_voice_channel: {
        Args: { target_channel_id: string }
        Returns: undefined
      }
      mark_dm_message_viewed: {
        Args: { target_message_id: string }
        Returns: undefined
      }
      mark_kuo_message_viewed: {
        Args: { target_message_id: string }
        Returns: undefined
      }
      notify_mentions: {
        Args: {
          actor: string
          message_content: string
          target_comment_id: string
          target_community_id: string
          target_kuo_message_id: string
          target_post_id: string
        }
        Returns: undefined
      }
      post_likers_visible: {
        Args: { p: Database["public"]["Tables"]["posts"]["Row"] }
        Returns: boolean
      }
      regenerate_kuo_invite_code: {
        Args: { target_community_id: string }
        Returns: string
      }
      remove_connection: { Args: { other_user_id: string }; Returns: undefined }
      respond_connection_request: {
        Args: { accept: boolean; request_id: string }
        Returns: undefined
      }
      send_connection_request: {
        Args: { target_user_id: string }
        Returns: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          responded_at: string | null
          status: string
          user_high: string | null
          user_low: string | null
        }
        SetofOptions: {
          from: "*"
          to: "connections"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_community_member_role: {
        Args: {
          new_role: string
          target_community_id: string
          target_user_id: string
        }
        Returns: undefined
      }
      start_trivia_game: {
        Args: { target_channel_id: string }
        Returns: string
      }
      story_author_id: { Args: { target_story_id: string }; Returns: string }
      story_is_reactable: {
        Args: { target_story_id: string }
        Returns: boolean
      }
      unblock_user: { Args: { target_user_id: string }; Returns: undefined }
      unlike_post: { Args: { target_post_id: string }; Returns: undefined }
      update_post: {
        Args: {
          new_audio_duration_seconds: number | null
          new_audio_url: string | null
          new_category: string
          new_content: string | null
          new_image_url: string | null
          new_is_anonymous: boolean
          new_lost_or_found: string | null
          new_poll_options: Json
          target_post_id: string
        }
        Returns: undefined
      }
      voice_note_can_view: {
        Args: { path: string; requester: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const


// ============================================================
// Hand-maintained convenience aliases (not generated) — short names
// for the view/table row types the app actually imports, plus the
// text-CHECK-backed union types the generator can't see. Keep in
// sync when the underlying views/columns change.
//
// NOTE: the view Row types above (and update_post's Args) are also
// hand-tightened — the generator marks every view column nullable,
// but semantically-non-null columns (ids, names, counts, *_by_me
// flags) are declared non-null in place because the app consumes
// them that way. If you regenerate this file, re-apply the
// tightening or the app stops typechecking.
// ============================================================

// One entry of feed_posts.recent_likers (jsonb built by the view,
// server-side gated for sensitive posts — see migration 0008).
export type FeedPostRecentLiker = { full_name: string };

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type FeedPost = Database['public']['Views']['feed_posts']['Row'];
export type Comment = Database['public']['Views']['comments_feed']['Row'];
export type Message = Database['public']['Tables']['messages']['Row'];
export type MessageReaction = Database['public']['Tables']['message_reactions']['Row'];
export type KuoMessageReaction = Database['public']['Tables']['kuo_message_reactions']['Row'];
export type ConversationPreview = Database['public']['Views']['conversations_with_preview']['Row'];
export type CommunityWithMembership = Database['public']['Views']['communities_with_membership']['Row'];
export type CommunityRosterMember = Database['public']['Views']['community_roster']['Row'];
export type ProfileSearchResult = Database['public']['Views']['profiles_search']['Row'];
export type ProfileView = Database['public']['Views']['profile_view']['Row'];
export type BlockedUser = Database['public']['Views']['blocks_with_profile']['Row'];
export type Connection = Database['public']['Views']['connections_with_profile']['Row'];
export type MyReport = Database['public']['Views']['my_reports']['Row'];
export type Notification = Database['public']['Views']['notifications_feed']['Row'];
export type Event = Database['public']['Views']['events_feed']['Row'];
export type EventMediaItem = Database['public']['Tables']['event_media']['Row'];
export type Story = Database['public']['Views']['stories_feed']['Row'];
export type Note = Database['public']['Views']['notes_feed']['Row'];
export type KuoChannel = Database['public']['Views']['kuo_channels_with_unread']['Row'];
export type KuoMessage = Database['public']['Views']['kuo_messages_with_reply_count']['Row'];
export type KuoMessageRow = Database['public']['Tables']['kuo_messages']['Row'];
export type KuoPinnedMessage = Database['public']['Views']['kuo_pinned_messages']['Row'];
export type MutedPhrase = Database['public']['Tables']['muted_phrases']['Row'];
export type Game = Database['public']['Tables']['games']['Row'];
export type InboxQuestion = Database['public']['Views']['questions_inbox']['Row'];
export type GpaCourse = Database['public']['Tables']['gpa_courses']['Row'];
export type TimetableEntry = Database['public']['Tables']['timetable_entries']['Row'];
export type TriviaGameState = Database['public']['Views']['trivia_game_state']['Row'];
export type TriviaGame = Database['public']['Tables']['trivia_games']['Row'];
export type TriviaAnswer = Database['public']['Tables']['trivia_answers']['Row'];

// One entry of trivia_game_state.scores (jsonb built by the view,
// ordered best-first — see migration 0105).
export type TriviaScoreEntry = { user_id: string; full_name: string; correct: number; total: number };

// trivia_games.status values (text + CHECK column — see
// 0105_trivia.sql).
export type TriviaGameStatus = 'lobby' | 'active' | 'finished';

// Text + CHECK constraint columns (see 0004_categories.sql for why
// these aren't native enums) — the generator types them as plain
// string, these are the real domains.
export type PostCategory = 'general' | 'lost_and_found' | 'confession' | 'hot_take' | 'anonymous_advice';
export type LostOrFound = 'lost' | 'found';

// profiles.grading_system + timetable_entries.color values (text +
// CHECK columns — see 0099_student_tools.sql, whose comments carry the
// gpa4 letter→point map and the rule that the color set stays in sync
// with TIMETABLE_COLORS in src/lib/timetable.ts).
export type GradingSystem = 'gpa4' | 'cwa';
export type TimetableEntryColor = 'blue' | 'green' | 'purple' | 'orange' | 'pink' | 'teal' | 'gray';

// notifications.type values (drives the icon map + copy switch in
// src/app/notifications.tsx — keep in sync with 0039_notifications.sql).
export type NotificationType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'mention'
  | 'kuo_message'
  | 'connection_request'
  | 'connection_accepted'
  | 'story_reaction';
export type CommunityCategory =
  | 'academics'
  | 'arts_and_culture'
  | 'sports_and_fitness'
  | 'tech_and_gaming'
  | 'business_and_career'
  | 'social_and_hangout'
  | 'faith_and_spirituality'
  | 'hall_and_hostel'
  | 'volunteering_and_causes'
  | 'other';
