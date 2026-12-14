export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          id: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          setting_key: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      baby_care_logs: {
        Row: {
          created_at: string
          duration_minutes: number | null
          id: string
          log_type: string
          logged_at: string
          notes: string | null
          subtype: string | null
          user_id: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          log_type?: string
          logged_at?: string
          notes?: string | null
          subtype?: string | null
          user_id: string
          value?: string | null
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          log_type?: string
          logged_at?: string
          notes?: string | null
          subtype?: string | null
          user_id?: string
          value?: string | null
        }
        Relationships: []
      }
      baby_profiles: {
        Row: {
          created_at: string
          date_of_birth: string | null
          gender: string | null
          id: string
          name: string
          photo_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          gender?: string | null
          id?: string
          name: string
          photo_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          gender?: string | null
          id?: string
          name?: string
          photo_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      camera_heartbeats: {
        Row: {
          battery_level: number | null
          created_at: string
          id: string
          last_heartbeat: string
          network_quality: string | null
          network_type: string | null
          room_name: string
          status: string
          stream_active: boolean | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          battery_level?: number | null
          created_at?: string
          id?: string
          last_heartbeat?: string
          network_quality?: string | null
          network_type?: string | null
          room_name: string
          status?: string
          stream_active?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          battery_level?: number | null
          created_at?: string
          id?: string
          last_heartbeat?: string
          network_quality?: string | null
          network_type?: string | null
          room_name?: string
          status?: string
          stream_active?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      camera_invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          opened_at: string | null
          owner_id: string
          revoked_at: string | null
          room_id: string
          sent_at: string | null
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          opened_at?: string | null
          owner_id: string
          revoked_at?: string | null
          room_id: string
          sent_at?: string | null
          status?: string
          token?: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          opened_at?: string | null
          owner_id?: string
          revoked_at?: string | null
          room_id?: string
          sent_at?: string | null
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "camera_invitations_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      caregiver_access: {
        Row: {
          access_level: string
          caregiver_email: string
          caregiver_name: string | null
          created_at: string
          expires_at: string
          id: string
          is_active: boolean
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          access_level?: string
          caregiver_email: string
          caregiver_name?: string | null
          created_at?: string
          expires_at: string
          id?: string
          is_active?: boolean
          owner_id: string
        }
        Update: {
          access_level?: string
          caregiver_email?: string
          caregiver_name?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          is_active?: boolean
          owner_id?: string
        }
        Relationships: []
      }
      confirmation_email_log: {
        Row: {
          detail: string | null
          email: string
          id: number
          ok: boolean | null
          reason: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          detail?: string | null
          email: string
          id?: number
          ok?: boolean | null
          reason?: string
          sent_at?: string
        }
        Update: {
          detail?: string | null
          email?: string
          id?: number
          ok?: boolean | null
          reason?: string
          sent_at?: string
        }
        Relationships: []
      }
      engine_issues: {
        Row: {
          auto_fix: string | null
          count: number
          detail: string | null
          fingerprint: string
          first_seen: string
          id: number
          last_seen: string
          notified_at: string | null
          resolved_at: string | null
          severity: string
          source: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          auto_fix?: string | null
          count?: number
          detail?: string | null
          fingerprint: string
          first_seen?: string
          id?: number
          last_seen?: string
          notified_at?: string | null
          resolved_at?: string | null
          severity: string
          source: string
          status?: string
          title: string
        }
        Update: {
          auto_fix?: string | null
          count?: number
          detail?: string | null
          fingerprint?: string
          first_seen?: string
          id?: number
          last_seen?: string
          notified_at?: string | null
          resolved_at?: string | null
          severity?: string
          source?: string
          status?: string
          title?: string
        }
        Relationships: []
      }
      engine_memory: {
        Row: {
          active: boolean
          created_at: string
          id: number
          kind: string
          source: string
          text: string
          topic: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: number
          kind?: string
          source?: string
          text: string
          topic?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: number
          kind?: string
          source?: string
          text?: string
          topic?: string | null
        }
        Relationships: []
      }
      engine_probes: {
        Row: {
          checked_at: string | null
          created_at: string
          critical: boolean
          error: string | null
          expect: number[]
          id: number
          name: string
          ok: boolean | null
          request_id: number | null
          status_code: number | null
          url: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          created_at?: string
          critical?: boolean
          error?: string | null
          expect?: number[]
          id?: number
          name: string
          ok?: boolean | null
          request_id?: number | null
          status_code?: number | null
          url: string
        }
        Update: {
          checked_at?: string | null
          created_at?: string
          critical?: boolean
          error?: string | null
          expect?: number[]
          id?: number
          name?: string
          ok?: boolean | null
          request_id?: number | null
          status_code?: number | null
          url?: string
        }
        Relationships: []
      }
      engine_proposals: {
        Row: {
          created_at: string
          created_by: string
          decided_at: string | null
          fingerprint: string | null
          id: number
          impact: string
          kind: string
          payload: NonNullable<Json>
          rationale: string | null
          result: Json | null
          status: string
          title: string
          work_status: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          decided_at?: string | null
          fingerprint?: string | null
          id?: number
          impact?: string
          kind?: string
          payload?: NonNullable<Json>
          rationale?: string | null
          result?: Json | null
          status?: string
          title: string
          work_status?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          decided_at?: string | null
          fingerprint?: string | null
          id?: number
          impact?: string
          kind?: string
          payload?: NonNullable<Json>
          rationale?: string | null
          result?: Json | null
          status?: string
          title?: string
          work_status?: string | null
        }
        Relationships: []
      }
      engine_reports: {
        Row: {
          author: string
          body: string
          created_at: string
          emailed: boolean
          id: number
          metrics: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          author?: string
          body: string
          created_at?: string
          emailed?: boolean
          id?: number
          metrics?: NonNullable<Json>
          title: string
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          emailed?: boolean
          id?: number
          metrics?: NonNullable<Json>
          title?: string
        }
        Relationships: []
      }
      engine_runs: {
        Row: {
          finished_at: string | null
          id: number
          job: string
          ok: boolean | null
          started_at: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          finished_at?: string | null
          id?: number
          job: string
          ok?: boolean | null
          started_at?: string
          summary?: NonNullable<Json>
        }
        Update: {
          finished_at?: string | null
          id?: number
          job?: string
          ok?: boolean | null
          started_at?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      engine_settings: {
        Row: {
          api_key: string
          api_url: string
          autofix: boolean
          enabled: boolean
          id: number
          instant_alerts: boolean
          languages: string[]
          site_url: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key?: string
          api_url?: string
          autofix?: boolean
          enabled?: boolean
          id?: number
          instant_alerts?: boolean
          languages?: string[]
          site_url?: string
          updated_at?: string
        }
        Update: {
          api_key?: string
          api_url?: string
          autofix?: boolean
          enabled?: boolean
          id?: number
          instant_alerts?: boolean
          languages?: string[]
          site_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      external_cameras: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          protocol: string
          room_id: string | null
          stream_url: string
          thumbnail_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          protocol?: string
          room_id?: string | null
          stream_url: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          protocol?: string
          room_id?: string | null
          stream_url?: string
          thumbnail_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_cameras_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      growth_measurements: {
        Row: {
          baby_id: string
          created_at: string
          head_cm: number | null
          height_cm: number | null
          id: string
          measured_at: string
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          baby_id: string
          created_at?: string
          head_cm?: number | null
          height_cm?: number | null
          id?: string
          measured_at?: string
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          baby_id?: string
          created_at?: string
          head_cm?: number | null
          height_cm?: number | null
          id?: string
          measured_at?: string
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "growth_measurements_baby_id_fkey"
            columns: ["baby_id"]
            isOneToOne: false
            referencedRelation: "baby_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      i18n_jobs: {
        Row: {
          attempts: number
          chunk: string
          error: string | null
          finished_at: string | null
          id: number
          lang: string
          lang_name: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          chunk: string
          error?: string | null
          finished_at?: string | null
          id?: number
          lang: string
          lang_name: string
          started_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          chunk?: string
          error?: string | null
          finished_at?: string | null
          id?: number
          lang?: string
          lang_name?: string
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      milestones: {
        Row: {
          achieved_at: string | null
          baby_id: string
          created_at: string
          id: string
          milestone_key: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achieved_at?: string | null
          baby_id: string
          created_at?: string
          id?: string
          milestone_key: string
          notes?: string | null
          user_id: string
        }
        Update: {
          achieved_at?: string | null
          baby_id?: string
          created_at?: string
          id?: string
          milestone_key?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_baby_id_fkey"
            columns: ["baby_id"]
            isOneToOne: false
            referencedRelation: "baby_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_alerts: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          emailed_at: string | null
          fingerprint: string | null
          id: number
          kind: string
          last_seen_at: string
          message: string
          occurrences: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          emailed_at?: string | null
          fingerprint?: string | null
          id?: number
          kind: string
          last_seen_at?: string
          message: string
          occurrences?: number
          user_id?: string | null
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          emailed_at?: string | null
          fingerprint?: string | null
          id?: number
          kind?: string
          last_seen_at?: string
          message?: string
          occurrences?: number
          user_id?: string | null
        }
        Relationships: []
      }
      payment_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          last_error: string | null
          processed_at: string | null
          provider: string
          received_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          last_error?: string | null
          processed_at?: string | null
          provider: string
          received_at?: string
          status?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          last_error?: string | null
          processed_at?: string | null
          provider?: string
          received_at?: string
          status?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          metadata: Json | null
          payment_provider: string
          provider_payment_id: string | null
          status: string
          subscription_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          metadata?: Json | null
          payment_provider: string
          provider_payment_id?: string | null
          status?: string
          subscription_id?: string | null
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          metadata?: Json | null
          payment_provider?: string
          provider_payment_id?: string | null
          status?: string
          subscription_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          language: string | null
          last_seen_at: string | null
          platform: string | null
          timezone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          language?: string | null
          last_seen_at?: string | null
          platform?: string | null
          timezone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          language?: string | null
          last_seen_at?: string | null
          platform?: string | null
          timezone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_settings: {
        Row: {
          created_at: string
          id: string
          key_name: string
          key_value: string
          provider: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_name: string
          key_value: string
          provider: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_name?: string
          key_value?: string
          provider?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          fcm_token: string | null
          id: string
          p256dh: string
          platform: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          fcm_token?: string | null
          id?: string
          p256dh: string
          platform?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          fcm_token?: string | null
          id?: string
          p256dh?: string
          platform?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recordings: {
        Row: {
          created_at: string
          duration_seconds: number
          file_path: string
          file_size_bytes: number
          id: string
          mime_type: string
          room_name: string
          trigger_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_seconds?: number
          file_path: string
          file_size_bytes?: number
          id?: string
          mime_type?: string
          room_name: string
          trigger_type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_seconds?: number
          file_path?: string
          file_size_bytes?: number
          id?: string
          mime_type?: string
          room_name?: string
          trigger_type?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          referral_code: string
          referred_email: string | null
          referred_user_id: string | null
          referrer_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code: string
          referred_email?: string | null
          referred_user_id?: string | null
          referrer_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code?: string
          referred_email?: string | null
          referred_user_id?: string | null
          referrer_id?: string
          status?: string
        }
        Relationships: []
      }
      rooms: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          owner_id: string
          room_name: string
          room_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          owner_id: string
          room_name: string
          room_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          owner_id?: string
          room_name?: string
          room_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      shared_access: {
        Row: {
          access_code: string
          created_at: string
          granted_by: string
          id: string
          is_active: boolean
          revoked_at: string | null
          room_id: string
          shared_with_email: string
        }
        ComputedFields: never
        Insert: {
          access_code: string
          created_at?: string
          granted_by: string
          id?: string
          is_active?: boolean
          revoked_at?: string | null
          room_id: string
          shared_with_email: string
        }
        Update: {
          access_code?: string
          created_at?: string
          granted_by?: string
          id?: string
          is_active?: boolean
          revoked_at?: string | null
          room_id?: string
          shared_with_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_access_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_recordings: {
        Row: {
          access_token: string
          created_at: string
          expires_at: string
          id: string
          recording_id: string
          shared_by: string
          shared_with_email: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          created_at?: string
          expires_at?: string
          id?: string
          recording_id: string
          shared_by: string
          shared_with_email: string
        }
        Update: {
          access_token?: string
          created_at?: string
          expires_at?: string
          id?: string
          recording_id?: string
          shared_by?: string
          shared_with_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_recordings_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      sleep_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          intensity: number
          room_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type?: string
          id?: string
          intensity?: number
          room_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          intensity?: number
          room_name?: string
          user_id?: string
        }
        Relationships: []
      }
      sponsor_videos: {
        Row: {
          click_url: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          placement: string
          resolution: string
          sort_order: number
          sponsor_name: string
          storage_path: string
          title: string
        }
        ComputedFields: never
        Insert: {
          click_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          placement?: string
          resolution?: string
          sort_order?: number
          sponsor_name?: string
          storage_path: string
          title: string
        }
        Update: {
          click_url?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          placement?: string
          resolution?: string
          sort_order?: number
          sponsor_name?: string
          storage_path?: string
          title?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          payment_provider: string | null
          plan: string
          provider_customer_id: string | null
          provider_subscription_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          payment_provider?: string | null
          plan?: string
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          payment_provider?: string | null
          plan?: string
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_camera_settings: {
        Row: {
          created_at: string
          id: string
          motion_enabled: boolean
          motion_sensitivity: number
          recording_duration_minutes: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          motion_enabled?: boolean
          motion_sensitivity?: number
          recording_duration_minutes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          motion_enabled?: boolean
          motion_sensitivity?: number
          recording_duration_minutes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assert_founder: { Args: Record<PropertyKey, never>; Returns: undefined }
      camera_limit: { Args: { _user_id: string }; Returns: number }
      confirmation_bulk_step: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      confirmation_reserve: {
        Args: { _email: string; _reason?: string }
        Returns: string
      }
      confirmation_result: {
        Args: { _detail: string; _email: string; _ok: boolean }
        Returns: undefined
      }
      email_send_key: { Args: Record<PropertyKey, never>; Returns: string }
      engine_alert: { Args: { _issue_id: number }; Returns: undefined }
      engine_check_app: { Args: Record<PropertyKey, never>; Returns: Json }
      engine_check_probes: { Args: Record<PropertyKey, never>; Returns: Json }
      engine_clear: {
        Args: { _fp: string; _note?: string }
        Returns: undefined
      }
      engine_daily_report: { Args: { _send?: boolean }; Returns: number }
      engine_issue: {
        Args: {
          _detail: string
          _fp: string
          _severity: string
          _source: string
          _title: string
        }
        Returns: number
      }
      engine_job_key: { Args: Record<PropertyKey, never>; Returns: string }
      engine_launch_probes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      engine_propose: {
        Args: {
          _by?: string
          _fp: string
          _impact: string
          _kind: string
          _payload: Json
          _rationale: string
          _title: string
        }
        Returns: number
      }
      engine_seo_ping: { Args: Record<PropertyKey, never>; Returns: number }
      engine_tick: { Args: Record<PropertyKey, never>; Returns: Json }
      founder_engine_decide: {
        Args: { _decision: string; _proposal_id: number }
        Returns: undefined
      }
      founder_engine_forget: {
        Args: { _memory_id: number }
        Returns: undefined
      }
      founder_engine_instruct: {
        Args: { _kind?: string; _text: string }
        Returns: number
      }
      founder_engine_issue: {
        Args: { _action: string; _issue_id: number }
        Returns: undefined
      }
      founder_engine_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      founder_engine_run: { Args: { _what?: string }; Returns: Json }
      founder_engine_settings: {
        Args: { _autofix: boolean; _enabled: boolean; _instant_alerts: boolean }
        Returns: undefined
      }
      founder_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      founder_set_pro: {
        Args: { _days: number; _user_id: string }
        Returns: undefined
      }
      founder_users: {
        Args: { _limit?: number; _search?: string }
        Returns: {
          confirmed: boolean
          created_at: string
          display_name: string
          email: string
          is_admin: boolean
          language: string
          last_seen_at: string
          last_sign_in_at: string
          plan: string
          plan_ends: string
          plan_provider: string
          platform: string
          recordings: number
          rooms: number
          timezone: string
          user_id: string
        }[]
      }
      get_camera_health: {
        Args: { _room_id: string }
        Returns: {
          battery_level: number
          last_heartbeat: string
          network_quality: string
          status: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      i18n_claim: { Args: Record<PropertyKey, never>; Returns: Json }
      i18n_finish: {
        Args: { _error: string; _id: number; _ok: boolean }
        Returns: undefined
      }
      i18n_pump: { Args: Record<PropertyKey, never>; Returns: number }
      is_pro: { Args: { _user_id: string }; Returns: boolean }
      is_room_owner: { Args: { _room_id: string }; Returns: boolean }
      my_storage_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          quota_bytes: number
          used_bytes: number
        }[]
      }
      ops_send_alert_digest: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      ops_send_daily_report: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      ops_send_email: {
        Args: { _subject: string; _text: string }
        Returns: number
      }
      ops_support_email: { Args: Record<PropertyKey, never>; Returns: string }
      payment_key: { Args: { _name: string }; Returns: string }
      payment_key_allowed: { Args: { _name: string }; Returns: boolean }
      payment_methods_available: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      payment_set_key: {
        Args: { _name: string; _value: string }
        Returns: undefined
      }
      report_problem: {
        Args: { _context?: Json; _kind: string; _message: string }
        Returns: undefined
      }
      storage_quota_bytes: { Args: { _user_id: string }; Returns: number }
      storage_used_bytes: { Args: { _user_id: string }; Returns: number }
      touch_presence: {
        Args: { _language: string; _platform: string; _timezone: string }
        Returns: undefined
      }
      validate_invitation: {
        Args: { _token: string }
        Returns: {
          expired: boolean
          opened_at: string
          room_id: string
          room_name: string
          room_type: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
