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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      cell_report_participants: {
        Row: {
          member_id: string
          report_id: string
        }
        Insert: {
          member_id: string
          report_id: string
        }
        Update: {
          member_id?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cell_reports: {
        Row: {
          cell_id: string
          created_at: string | null
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          date: string
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          id: string
          legacy_id: number | null
          observations: string | null
          offering: number | null
          reason_not_held: string | null
          snapshot_cell_type: string
          snapshot_host_id: string
          snapshot_leader_id: string
          snapshot_timothy_id: string
          theme: string | null
          time: string
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
          visitors: string[] | null
          was_held: boolean
        }
        Insert: {
          cell_id: string
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          date: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          id?: string
          legacy_id?: number | null
          observations?: string | null
          offering?: number | null
          reason_not_held?: string | null
          snapshot_cell_type: string
          snapshot_host_id: string
          snapshot_leader_id: string
          snapshot_timothy_id: string
          theme?: string | null
          time: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          visitors?: string[] | null
          was_held?: boolean
        }
        Update: {
          cell_id?: string
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          date?: string
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          id?: string
          legacy_id?: number | null
          observations?: string | null
          offering?: number | null
          reason_not_held?: string | null
          snapshot_cell_type?: string
          snapshot_host_id?: string
          snapshot_leader_id?: string
          snapshot_timothy_id?: string
          theme?: string | null
          time?: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          visitors?: string[] | null
          was_held?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cells: {
        Row: {
          city: string | null
          code: number | null
          complement: string | null
          created_at: string | null
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          host_id: string
          id: string
          is_active: boolean
          issued_code: number | null
          leader_id: string
          legacy_id: number | null
          meeting_day: string
          meeting_time: string
          neighborhood: string | null
          number: string | null
          state: string | null
          street: string | null
          timothy_id: string
          type: string
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
          zip_code: string | null
        }
        Insert: {
          city?: string | null
          code?: number | null
          complement?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          host_id: string
          id?: string
          is_active?: boolean
          issued_code?: number | null
          leader_id: string
          legacy_id?: number | null
          meeting_day: string
          meeting_time: string
          neighborhood?: string | null
          number?: string | null
          state?: string | null
          street?: string | null
          timothy_id: string
          type?: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          zip_code?: string | null
        }
        Update: {
          city?: string | null
          code?: number | null
          complement?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          host_id?: string
          id?: string
          is_active?: boolean
          issued_code?: number | null
          leader_id?: string
          legacy_id?: number | null
          meeting_day?: string
          meeting_time?: string
          neighborhood?: string | null
          number?: string | null
          state?: string | null
          street?: string | null
          timothy_id?: string
          type?: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cells_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      church_events: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          description: string
          ends_at: string | null
          id: string
          image_path: string | null
          location: string | null
          receipt_prefix: string | null
          starts_at: string
          title: string
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          description: string
          ends_at?: string | null
          id?: string
          image_path?: string | null
          location?: string | null
          receipt_prefix?: string | null
          starts_at: string
          title: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          description?: string
          ends_at?: string | null
          id?: string
          image_path?: string | null
          location?: string | null
          receipt_prefix?: string | null
          starts_at?: string
          title?: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "church_events_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "church_events_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          action: Database["public"]["Enums"]["event_action"]
          actor_kind: Database["public"]["Enums"]["event_actor_kind"]
          actor_label: string | null
          actor_user_id: string | null
          changed_fields: string[] | null
          changes: Json | null
          description: string
          entity: Database["public"]["Enums"]["event_entity"]
          entity_id: string | null
          entity_label: string | null
          error_reason: string | null
          id: string
          metadata: Json | null
          occurred_at: string
          search_text: string | null
          seq: number
          success: boolean
          tx_id: unknown
        }
        Insert: {
          action: Database["public"]["Enums"]["event_action"]
          actor_kind: Database["public"]["Enums"]["event_actor_kind"]
          actor_label?: string | null
          actor_user_id?: string | null
          changed_fields?: string[] | null
          changes?: Json | null
          description: string
          entity: Database["public"]["Enums"]["event_entity"]
          entity_id?: string | null
          entity_label?: string | null
          error_reason?: string | null
          id?: string
          metadata?: Json | null
          occurred_at?: string
          search_text?: string | null
          seq?: never
          success?: boolean
          tx_id?: unknown
        }
        Update: {
          action?: Database["public"]["Enums"]["event_action"]
          actor_kind?: Database["public"]["Enums"]["event_actor_kind"]
          actor_label?: string | null
          actor_user_id?: string | null
          changed_fields?: string[] | null
          changes?: Json | null
          description?: string
          entity?: Database["public"]["Enums"]["event_entity"]
          entity_id?: string | null
          entity_label?: string | null
          error_reason?: string | null
          id?: string
          metadata?: Json | null
          occurred_at?: string
          search_text?: string | null
          seq?: never
          success?: boolean
          tx_id?: unknown
        }
        Relationships: []
      }
      member_certifications: {
        Row: {
          completed_on: string
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          enrollment_id: string | null
          id: string
          member_id: string
          notes: string | null
          school_id: string
          source: Database["public"]["Enums"]["certification_source"]
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          completed_on: string
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          enrollment_id?: string | null
          id?: string
          member_id: string
          notes?: string | null
          school_id: string
          source: Database["public"]["Enums"]["certification_source"]
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          completed_on?: string
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          enrollment_id?: string | null
          id?: string
          member_id?: string
          notes?: string | null
          school_id?: string
          source?: Database["public"]["Enums"]["certification_source"]
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_certifications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_enrollment_fkey"
            columns: ["enrollment_id", "member_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments"
            referencedColumns: ["id", "member_id", "school_id"]
          },
          {
            foreignKeyName: "member_certifications_enrollment_fkey"
            columns: ["enrollment_id", "member_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments_view"
            referencedColumns: ["id", "member_id", "school_id"]
          },
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          baptism_date: string | null
          birth_date: string | null
          city: string | null
          complement: string | null
          cpf: string | null
          created_at: string | null
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          email: string | null
          gender: string
          has_leadership: boolean
          id: string
          in_consolidation: boolean
          instagram: string | null
          is_active: boolean
          is_baptized: boolean
          is_pastor: boolean
          leader_id: string | null
          legacy_id: number | null
          mobile_whatsapp: string | null
          name: string
          neighborhood: string | null
          notes: string | null
          number: string | null
          phone: string | null
          registration_source: Database["public"]["Enums"]["member_registration_source"]
          registration_source_id: string | null
          role_id: string | null
          spouse_id: string | null
          state: string | null
          street: string | null
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
          zip_code: string | null
        }
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          baptism_date?: string | null
          birth_date?: string | null
          city?: string | null
          complement?: string | null
          cpf?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          email?: string | null
          gender: string
          has_leadership: boolean
          id?: string
          in_consolidation?: boolean
          instagram?: string | null
          is_active?: boolean
          is_baptized?: boolean
          is_pastor?: boolean
          leader_id?: string | null
          legacy_id?: number | null
          mobile_whatsapp?: string | null
          name: string
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          phone?: string | null
          registration_source?: Database["public"]["Enums"]["member_registration_source"]
          registration_source_id?: string | null
          role_id?: string | null
          spouse_id?: string | null
          state?: string | null
          street?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          zip_code?: string | null
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          baptism_date?: string | null
          birth_date?: string | null
          city?: string | null
          complement?: string | null
          cpf?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          email?: string | null
          gender?: string
          has_leadership?: boolean
          id?: string
          in_consolidation?: boolean
          instagram?: string | null
          is_active?: boolean
          is_baptized?: boolean
          is_pastor?: boolean
          leader_id?: string | null
          legacy_id?: number | null
          mobile_whatsapp?: string | null
          name?: string
          neighborhood?: string | null
          notes?: string | null
          number?: string | null
          phone?: string | null
          registration_source?: Database["public"]["Enums"]["member_registration_source"]
          registration_source_id?: string | null
          role_id?: string | null
          spouse_id?: string | null
          state?: string | null
          street?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      receipts: {
        Row: {
          amount: number
          issued_at: string
          method: Database["public"]["Enums"]["receipt_method"]
          number: string
          registration_id: string
        }
        Insert: {
          amount: number
          issued_at?: string
          method: Database["public"]["Enums"]["receipt_method"]
          number: string
          registration_id: string
        }
        Update: {
          amount?: number
          issued_at?: string
          method?: Database["public"]["Enums"]["receipt_method"]
          number?: string
          registration_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipts_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: true
            referencedRelation: "registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_prices: {
        Row: {
          amount: number
          position: number
          settings_id: string
          until: string | null
        }
        Insert: {
          amount: number
          position: number
          settings_id: string
          until?: string | null
        }
        Update: {
          amount?: number
          position?: number
          settings_id?: string
          until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registration_prices_settings_id_fkey"
            columns: ["settings_id"]
            isOneToOne: false
            referencedRelation: "registration_settings"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_settings: {
        Row: {
          accepts_guests: boolean
          capacity: number | null
          class_id: string | null
          deadline: string | null
          enrollment_mode:
            | Database["public"]["Enums"]["class_enrollment_mode"]
            | null
          event_id: string | null
          fee_mode: Database["public"]["Enums"]["payment_fee_mode"] | null
          gender: string | null
          id: string
          installments_above: number | null
          is_open: boolean
          max_age: number | null
          max_installments: number | null
          methods: Database["public"]["Enums"]["payment_method"][]
          min_age: number | null
        }
        Insert: {
          accepts_guests?: boolean
          capacity?: number | null
          class_id?: string | null
          deadline?: string | null
          enrollment_mode?:
            | Database["public"]["Enums"]["class_enrollment_mode"]
            | null
          event_id?: string | null
          fee_mode?: Database["public"]["Enums"]["payment_fee_mode"] | null
          gender?: string | null
          id?: string
          installments_above?: number | null
          is_open?: boolean
          max_age?: number | null
          max_installments?: number | null
          methods?: Database["public"]["Enums"]["payment_method"][]
          min_age?: number | null
        }
        Update: {
          accepts_guests?: boolean
          capacity?: number | null
          class_id?: string | null
          deadline?: string | null
          enrollment_mode?:
            | Database["public"]["Enums"]["class_enrollment_mode"]
            | null
          event_id?: string | null
          fee_mode?: Database["public"]["Enums"]["payment_fee_mode"] | null
          gender?: string | null
          id?: string
          installments_above?: number | null
          is_open?: boolean
          max_age?: number | null
          max_installments?: number | null
          methods?: Database["public"]["Enums"]["payment_method"][]
          min_age?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "registration_settings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: true
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_settings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: true
            referencedRelation: "school_classes_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registration_settings_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "church_events"
            referencedColumns: ["id"]
          },
        ]
      }
      registrations: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cell_id: string | null
          channel: Database["public"]["Enums"]["registration_channel"]
          class_id: string | null
          confirmed_at: string | null
          consent_at: string | null
          consent_version: string | null
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          declared_guest: boolean
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          enrollment_id: string | null
          enrollment_step:
            | Database["public"]["Enums"]["registration_enrollment_step"]
            | null
          event_id: string | null
          expires_at: string | null
          id: string
          informed_name: string | null
          member_id: string
          ministry_g12_id: string | null
          registered_by: string | null
          status: Database["public"]["Enums"]["registration_status"]
          step_reason: string | null
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cell_id?: string | null
          channel: Database["public"]["Enums"]["registration_channel"]
          class_id?: string | null
          confirmed_at?: string | null
          consent_at?: string | null
          consent_version?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          declared_guest?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          enrollment_id?: string | null
          enrollment_step?:
            | Database["public"]["Enums"]["registration_enrollment_step"]
            | null
          event_id?: string | null
          expires_at?: string | null
          id: string
          informed_name?: string | null
          member_id: string
          ministry_g12_id?: string | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["registration_status"]
          step_reason?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cell_id?: string | null
          channel?: Database["public"]["Enums"]["registration_channel"]
          class_id?: string | null
          confirmed_at?: string | null
          consent_at?: string | null
          consent_version?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          declared_guest?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          enrollment_id?: string | null
          enrollment_step?:
            | Database["public"]["Enums"]["registration_enrollment_step"]
            | null
          event_id?: string | null
          expires_at?: string | null
          id?: string
          informed_name?: string | null
          member_id?: string
          ministry_g12_id?: string | null
          registered_by?: string | null
          status?: Database["public"]["Enums"]["registration_status"]
          step_reason?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "registrations_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "registrations_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments_view"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "registrations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "church_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_ministry_g12_id_fkey"
            columns: ["ministry_g12_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_ministry_g12_id_fkey"
            columns: ["ministry_g12_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_ministry_g12_id_fkey"
            columns: ["ministry_g12_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          id: string
          permission: Database["public"]["Enums"]["permission_action"]
          role_id: string
        }
        Insert: {
          id?: string
          permission: Database["public"]["Enums"]["permission_action"]
          role_id: string
        }
        Update: {
          id?: string
          permission?: Database["public"]["Enums"]["permission_action"]
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles_view"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          is_system: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      school_attendance: {
        Row: {
          class_id: string
          class_lesson_id: string
          enrollment_id: string
          justification: string | null
          recorded_at: string
          recorded_by: string | null
          status: Database["public"]["Enums"]["school_attendance_status"]
        }
        Insert: {
          class_id: string
          class_lesson_id: string
          enrollment_id: string
          justification?: string | null
          recorded_at?: string
          recorded_by?: string | null
          status: Database["public"]["Enums"]["school_attendance_status"]
        }
        Update: {
          class_id?: string
          class_lesson_id?: string
          enrollment_id?: string
          justification?: string | null
          recorded_at?: string
          recorded_by?: string | null
          status?: Database["public"]["Enums"]["school_attendance_status"]
        }
        Relationships: [
          {
            foreignKeyName: "school_attendance_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments_view"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_lesson_fkey"
            columns: ["class_lesson_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_class_lessons"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_lesson_fkey"
            columns: ["class_lesson_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_class_lessons_view"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_class_lessons: {
        Row: {
          class_id: string
          id: string
          lesson_date: string | null
          position: number
          title: string | null
        }
        Insert: {
          class_id: string
          id?: string
          lesson_date?: string | null
          position: number
          title?: string | null
        }
        Update: {
          class_id?: string
          id?: string
          lesson_date?: string | null
          position?: number
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_class_lessons_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_lessons_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_class_teachers: {
        Row: {
          class_id: string
          created_at: string
          member_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          member_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          member_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_class_teachers_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_teachers_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_teachers_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_teachers_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_teachers_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_classes: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          end_date: string
          id: string
          location: string | null
          materials: string | null
          meeting_day: string | null
          meeting_time: string | null
          name: string
          school_id: string
          start_date: string
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          end_date: string
          id?: string
          location?: string | null
          materials?: string | null
          meeting_day?: string | null
          meeting_time?: string | null
          name: string
          school_id: string
          start_date: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          end_date?: string
          id?: string
          location?: string | null
          materials?: string | null
          meeting_day?: string | null
          meeting_time?: string | null
          name?: string
          school_id?: string
          start_date?: string
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_classes_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_enrollments: {
        Row: {
          approved_on: string | null
          class_id: string
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          id: string
          member_id: string
          school_id: string
          status: Database["public"]["Enums"]["school_enrollment_status"]
          status_changed_at: string | null
          status_changed_by: string | null
          status_reason: string | null
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          approved_on?: string | null
          class_id: string
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          id?: string
          member_id: string
          school_id: string
          status?: Database["public"]["Enums"]["school_enrollment_status"]
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          approved_on?: string | null
          class_id?: string
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          id?: string
          member_id?: string
          school_id?: string
          status?: Database["public"]["Enums"]["school_enrollment_status"]
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_enrollments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "school_enrollments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "school_enrollments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_lessons: {
        Row: {
          position: number
          school_id: string
          title: string | null
        }
        Insert: {
          position: number
          school_id: string
          title?: string | null
        }
        Update: {
          position?: number
          school_id?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_lessons_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_lessons_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_prerequisites: {
        Row: {
          created_at: string
          required_school_id: string
          school_id: string
        }
        Insert: {
          created_at?: string
          required_school_id: string
          school_id: string
        }
        Update: {
          created_at?: string
          required_school_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_prerequisites_required_school_id_fkey"
            columns: ["required_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_prerequisites_required_school_id_fkey"
            columns: ["required_school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_prerequisites_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_prerequisites_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"]
          created_by_legacy: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy: string | null
          description: string | null
          id: string
          image_path: string | null
          is_active: boolean
          name: string
          primary_color: string | null
          receipt_prefix: string | null
          secondary_color: string | null
          updated_at: string | null
          updated_by: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          name: string
          primary_color?: string | null
          receipt_prefix?: string | null
          secondary_color?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_kind?: Database["public"]["Enums"]["author_kind"]
          created_by_legacy?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          deleted_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_legacy?: string | null
          description?: string | null
          id?: string
          image_path?: string | null
          is_active?: boolean
          name?: string
          primary_color?: string | null
          receipt_prefix?: string | null
          secondary_color?: string | null
          updated_at?: string | null
          updated_by?: string | null
          updated_by_kind?: Database["public"]["Enums"]["author_kind"] | null
          updated_by_legacy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schools_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schools_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      cell_report_participants_view: {
        Row: {
          is_snapshot_person: boolean | null
          member_deleted: boolean | null
          member_gender: string | null
          member_id: string | null
          member_is_active: boolean | null
          member_name: string | null
          member_visible: boolean | null
          report_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_report_participants_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "cell_reports_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cell_reports_deleted_view: {
        Row: {
          cell_deleted: boolean | null
          cell_id: string | null
          cell_leader_id: string | null
          cell_leader_name: string | null
          date: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_name: string | null
          id: string | null
          reason_not_held: string | null
          search_text: string | null
          theme: string | null
          time: string | null
          was_held: boolean | null
          week_start: string | null
          week_taken: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cell_reports_view: {
        Row: {
          cell_city: string | null
          cell_complement: string | null
          cell_deleted: boolean | null
          cell_host_id: string | null
          cell_id: string | null
          cell_is_active: boolean | null
          cell_leader_id: string | null
          cell_leader_name: string | null
          cell_meeting_day: string | null
          cell_meeting_time: string | null
          cell_neighborhood: string | null
          cell_number: string | null
          cell_state: string | null
          cell_street: string | null
          cell_timothy_id: string | null
          cell_type: string | null
          cell_visible: boolean | null
          cell_zip_code: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          date: string | null
          id: string | null
          observations: string | null
          offering: number | null
          participants_count: number | null
          reason_not_held: string | null
          search_text: string | null
          snapshot_cell_type: string | null
          snapshot_g12_leader_id: string | null
          snapshot_g12_leader_name: string | null
          snapshot_host_id: string | null
          snapshot_host_name: string | null
          snapshot_leader_g12_level: number | null
          snapshot_leader_id: string | null
          snapshot_leader_is_pastor: boolean | null
          snapshot_leader_name: string | null
          snapshot_timothy_id: string | null
          snapshot_timothy_name: string | null
          theme: string | null
          time: string | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          visitors: string[] | null
          visitors_count: number | null
          was_held: boolean | null
          week_start: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_cell_id_fkey"
            columns: ["cell_id"]
            isOneToOne: false
            referencedRelation: "cells_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_host_id_fkey"
            columns: ["snapshot_host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_leader_id_fkey"
            columns: ["snapshot_leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cell_reports_snapshot_timothy_id_fkey"
            columns: ["snapshot_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["cell_host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["cell_host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["cell_host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["cell_leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["cell_timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["cell_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["cell_timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cells_deleted_view: {
        Row: {
          city: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_name: string | null
          host_deleted: boolean | null
          host_id: string | null
          host_name: string | null
          id: string | null
          is_active: boolean | null
          leader_deleted: boolean | null
          leader_id: string | null
          leader_name: string | null
          meeting_day: string | null
          meeting_time: string | null
          meeting_weekday: number | null
          neighborhood: string | null
          number: string | null
          search_text: string | null
          street: string | null
          timothy_deleted: boolean | null
          timothy_id: string | null
          timothy_name: string | null
          type: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      cells_view: {
        Row: {
          can_submit_report: boolean | null
          city: string | null
          complement: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          g12_leader_id: string | null
          g12_leader_name: string | null
          host_id: string | null
          host_name: string | null
          id: string | null
          is_active: boolean | null
          is_mine: boolean | null
          last_report_date: string | null
          leader_g12_level: number | null
          leader_gender: string | null
          leader_id: string | null
          leader_is_pastor: boolean | null
          leader_name: string | null
          meeting_day: string | null
          meeting_time: string | null
          meeting_weekday: number | null
          neighborhood: string | null
          number: string | null
          report_missing_weeks: number | null
          report_status:
            | Database["public"]["Enums"]["cell_report_status"]
            | null
          search_text: string | null
          state: string | null
          street: string | null
          timothy_id: string | null
          timothy_name: string | null
          type: string | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          zip_code: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cells_timothy_id_fkey"
            columns: ["timothy_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      events_view: {
        Row: {
          action: Database["public"]["Enums"]["event_action"] | null
          actor_kind: Database["public"]["Enums"]["event_actor_kind"] | null
          actor_label: string | null
          changed_fields: string[] | null
          changes: Json | null
          description: string | null
          entity: Database["public"]["Enums"]["event_entity"] | null
          entity_id: string | null
          entity_label: string | null
          error_reason: string | null
          id: string | null
          metadata: Json | null
          occurred_at: string | null
          occurred_on: string | null
          search_text: string | null
          seq: number | null
          success: boolean | null
        }
        Insert: {
          action?: Database["public"]["Enums"]["event_action"] | null
          actor_kind?: Database["public"]["Enums"]["event_actor_kind"] | null
          actor_label?: string | null
          changed_fields?: string[] | null
          changes?: Json | null
          description?: string | null
          entity?: Database["public"]["Enums"]["event_entity"] | null
          entity_id?: string | null
          entity_label?: string | null
          error_reason?: string | null
          id?: string | null
          metadata?: Json | null
          occurred_at?: string | null
          occurred_on?: never
          search_text?: string | null
          seq?: number | null
          success?: boolean | null
        }
        Update: {
          action?: Database["public"]["Enums"]["event_action"] | null
          actor_kind?: Database["public"]["Enums"]["event_actor_kind"] | null
          actor_label?: string | null
          changed_fields?: string[] | null
          changes?: Json | null
          description?: string | null
          entity?: Database["public"]["Enums"]["event_entity"] | null
          entity_id?: string | null
          entity_label?: string | null
          error_reason?: string | null
          id?: string | null
          metadata?: Json | null
          occurred_at?: string | null
          occurred_on?: never
          search_text?: string | null
          seq?: number | null
          success?: boolean | null
        }
        Relationships: []
      }
      member_certifications_view: {
        Row: {
          class_id: string | null
          class_name: string | null
          completed_on: string | null
          created_at: string | null
          enrollment_id: string | null
          granted_by_name: string | null
          id: string | null
          member_id: string | null
          member_in_consolidation: boolean | null
          member_name: string | null
          notes: string | null
          revoke_fallback_approved_on: string | null
          revoke_fallback_class_name: string | null
          school_id: string | null
          school_is_active: boolean | null
          school_name: string | null
          source: Database["public"]["Enums"]["certification_source"] | null
        }
        Relationships: [
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_certifications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
        ]
      }
      members_deleted_view: {
        Row: {
          city: string | null
          cpf: string | null
          deleted_at: string | null
          deleted_by: string | null
          deleted_by_kind: Database["public"]["Enums"]["author_kind"] | null
          deleted_by_name: string | null
          email: string | null
          gender: string | null
          has_account: boolean | null
          id: string | null
          in_consolidation: boolean | null
          is_active: boolean | null
          is_pastor: boolean | null
          leader_deleted: boolean | null
          leader_id: string | null
          leader_name: string | null
          mobile_whatsapp: string | null
          name: string | null
          neighborhood: string | null
          restore_role_name: string | null
          role_id: string | null
          role_name: string | null
          role_reset_on_restore: boolean | null
          search_text: string | null
          sensitive_visible: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles_view"
            referencedColumns: ["id"]
          },
        ]
      }
      members_view: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          baptism_date: string | null
          birth_date: string | null
          cell_links: Database["public"]["Enums"]["member_cell_link"][] | null
          city: string | null
          complement: string | null
          cpf: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          email: string | null
          female_cells: number | null
          g12_id: string | null
          g12_level: number | null
          g12_name: string | null
          gender: string | null
          has_leadership: boolean | null
          id: string | null
          instagram: string | null
          is_active: boolean | null
          is_baptized: boolean | null
          is_pastor: boolean | null
          leader_id: string | null
          leader_name: string | null
          leadership_status:
            | Database["public"]["Enums"]["member_leadership_status"]
            | null
          male_cells: number | null
          mobile_whatsapp: string | null
          name: string | null
          neighborhood: string | null
          notes: string | null
          number: string | null
          password_reset_status: string | null
          phone: string | null
          registration_source:
            | Database["public"]["Enums"]["member_registration_source"]
            | null
          registration_source_id: string | null
          registration_source_name: string | null
          role_id: string | null
          search_text: string | null
          sensitive_visible: boolean | null
          spouse_id: string | null
          spouse_name: string | null
          state: string | null
          street: string | null
          total_cells: number | null
          total_disciples: number | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          zip_code: string | null
        }
        Relationships: [
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_spouse_id_fkey"
            columns: ["spouse_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      roles_view: {
        Row: {
          description: string | null
          id: string | null
          is_default: boolean | null
          is_protected: boolean | null
          members_count: number | null
          name: string | null
          permissions: Database["public"]["Enums"]["permission_action"][] | null
          updated_at: string | null
        }
        Insert: {
          description?: string | null
          id?: string | null
          is_default?: boolean | null
          is_protected?: boolean | null
          members_count?: never
          name?: string | null
          permissions?: never
          updated_at?: string | null
        }
        Update: {
          description?: string | null
          id?: string | null
          is_default?: boolean | null
          is_protected?: boolean | null
          members_count?: never
          name?: string | null
          permissions?: never
          updated_at?: string | null
        }
        Relationships: []
      }
      school_attendance_view: {
        Row: {
          class_id: string | null
          class_lesson_id: string | null
          enrollment_id: string | null
          is_justified: boolean | null
          justification: string | null
          member_id: string | null
          recorded_at: string | null
          recorded_by_name: string | null
          status: Database["public"]["Enums"]["school_attendance_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "school_attendance_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_enrollment_fkey"
            columns: ["enrollment_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_enrollments_view"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_lesson_fkey"
            columns: ["class_lesson_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_class_lessons"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_attendance_lesson_fkey"
            columns: ["class_lesson_id", "class_id"]
            isOneToOne: false
            referencedRelation: "school_class_lessons_view"
            referencedColumns: ["id", "class_id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_class_lessons_view: {
        Row: {
          attendance_open: boolean | null
          class_id: string | null
          has_attendance: boolean | null
          id: string | null
          lesson_date: string | null
          opens_on: string | null
          position: number | null
          recorded_count: number | null
          title: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_class_lessons_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_class_lessons_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_classes_view: {
        Row: {
          approved_count: number | null
          closed_at: string | null
          closed_by_name: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          end_date: string | null
          failed_count: number | null
          has_open_lesson: boolean | null
          has_registrations: boolean | null
          id: string | null
          in_progress_count: number | null
          is_closed: boolean | null
          is_paid: boolean | null
          lessons_count: number | null
          location: string | null
          materials: string | null
          meeting_day: string | null
          meeting_time: string | null
          meeting_weekday: number | null
          name: string | null
          registrations_awaiting_approval_count: number | null
          registrations_enabled: boolean | null
          registrations_pending_enrollment_count: number | null
          registrations_pending_payment_count: number | null
          school_id: string | null
          school_is_active: boolean | null
          school_locked: boolean | null
          school_name: string | null
          search_text: string | null
          start_date: string | null
          students_count: number | null
          teacher_ids: string[] | null
          teacher_names: string[] | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          viewer_attendance_rate: number | null
          viewer_enrollment_id: string | null
          viewer_is_teacher: boolean | null
          viewer_role: Database["public"]["Enums"]["school_viewer_role"] | null
          viewer_status:
            | Database["public"]["Enums"]["school_enrollment_status"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "school_classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools_view"
            referencedColumns: ["id"]
          },
        ]
      }
      school_enrollments_view: {
        Row: {
          absent_count: number | null
          approved_on: string | null
          attendance_rate: number | null
          class_end_date: string | null
          class_id: string | null
          class_is_closed: boolean | null
          class_name: string | null
          class_start_date: string | null
          created_at: string | null
          fallback_approved_on: string | null
          fallback_class_name: string | null
          id: string | null
          is_certification_source: boolean | null
          is_direct: boolean | null
          is_self: boolean | null
          lesson_states:
            | Database["public"]["Enums"]["school_lesson_state"][]
            | null
          lessons_count: number | null
          member_certification_source:
            | Database["public"]["Enums"]["certification_source"]
            | null
          member_certified_on: string | null
          member_gender: string | null
          member_id: string | null
          member_in_consolidation: boolean | null
          member_is_active: boolean | null
          member_name: string | null
          not_recorded_count: number | null
          present_count: number | null
          school_id: string | null
          school_name: string | null
          search_text: string | null
          status: Database["public"]["Enums"]["school_enrollment_status"] | null
          status_changed_at: string | null
          status_changed_by_name: string | null
          status_reason: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_enrollments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "school_enrollments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_classes_view"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_deleted_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_enrollments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members_view"
            referencedColumns: ["id"]
          },
        ]
      }
      schools_view: {
        Row: {
          certifications_count: number | null
          closed_classes_count: number | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          description: string | null
          has_open_registrations: boolean | null
          id: string | null
          image_path: string | null
          is_active: boolean | null
          lesson_titles: string[] | null
          lessons_count: number | null
          name: string | null
          open_classes_count: number | null
          prerequisite_ids: string[] | null
          prerequisite_names: string[] | null
          primary_color: string | null
          receipt_prefix: string | null
          required_by_names: string[] | null
          search_text: string | null
          secondary_color: string | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _assert_admin_remains: {
        Args: { _member_id: string }
        Returns: undefined
      }
      _cell_label_by_leader: { Args: { _leader_id: string }; Returns: string }
      _dashboard_assert_access: { Args: never; Returns: undefined }
      _del_lock_cell_week: {
        Args: { _cell_id: string; _date: string }
        Returns: undefined
      }
      _del_lock_members: {
        Args: { _actor: string; _target: string }
        Returns: undefined
      }
      _del_member_blockers: { Args: { _member_id: string }; Returns: Json }
      _del_raise: {
        Args: { _code: string; _detail?: Json; _message: string }
        Returns: undefined
      }
      _del_resume_access: { Args: { _member_id: string }; Returns: undefined }
      _del_suspend_access: {
        Args: { _auth_user_id: string; _member_id: string }
        Returns: undefined
      }
      _log_event: {
        Args: {
          _action: Database["public"]["Enums"]["event_action"]
          _actor_user_id?: string
          _changed_fields?: string[]
          _description: string
          _entity: Database["public"]["Enums"]["event_entity"]
          _entity_id: string
          _entity_label: string
          _error_reason?: string
          _metadata?: Json
          _success?: boolean
        }
        Returns: undefined
      }
      _mask_identifier: { Args: { _id: string }; Returns: string }
      _member_values_in_use: {
        Args: {
          _cpf: string
          _email: string
          _lock?: boolean
          _mobile: string
          _self: string
        }
        Returns: string[]
      }
      _viewer_scope_anchors: {
        Args: never
        Returns: {
          g12: string
          g12_spouse: string
          me: string
          me_spouse: string
        }[]
      }
      active_permissions: {
        Args: never
        Returns: Database["public"]["Enums"]["permission_action"][]
      }
      audit_assert_access: { Args: never; Returns: boolean }
      audit_record_label: {
        Args: {
          _record_id: string
          _record_type: Database["public"]["Enums"]["event_entity"]
        }
        Returns: {
          deleted: boolean
          leader_name: string
          name: string
          report_date: string
        }[]
      }
      birth_date_problem: {
        Args: { _birth: string; _today: string }
        Returns: string
      }
      can_assign_role: { Args: { _role_id: string }; Returns: boolean }
      can_submit_report: { Args: { _cell_id: string }; Returns: boolean }
      cancel_church_event: { Args: { _id: string }; Returns: Json }
      cancel_class_registrations: { Args: { _class_id: string }; Returns: Json }
      cell_default_type: { Args: never; Returns: string }
      cell_filter_names: {
        Args: {
          _ids: string[]
          _person: Database["public"]["Enums"]["cell_filter_person"]
        }
        Returns: {
          g12_level: number
          gender: string
          id: string
          is_pastor: boolean
          name: string
        }[]
      }
      cell_filter_options: {
        Args: {
          _limit?: number
          _offset?: number
          _person: Database["public"]["Enums"]["cell_filter_person"]
          _search?: string[]
        }
        Returns: {
          g12_level: number
          gender: string
          id: string
          is_pastor: boolean
          name: string
        }[]
      }
      cell_identity: {
        Args: { _cell_id: string }
        Returns: {
          cell_deleted: boolean
          cell_id: string
          leader_name: string
          meeting_day: string
          meeting_time: string
        }[]
      }
      cell_links_or_none: {
        Args: {
          _is_pastor: boolean
          _links: Database["public"]["Enums"]["member_cell_link"][]
          _total_cells: number
        }
        Returns: Database["public"]["Enums"]["member_cell_link"][]
      }
      cell_recent_reports: {
        Args: { _cell_id: string; _limit?: number }
        Returns: {
          date: string
          id: string
          observations: string
          offering: number
          participants_count: number
          participants_trend: number
          reason_not_held: string
          theme: string
          time: string
          visitors_count: number
          visitors_trend: number
          was_held: boolean
        }[]
      }
      cell_report_edit_context: {
        Args: { _report_id: string }
        Returns: {
          allowed_dates: string[]
          server_now: string
          today: string
          week_end: string
          week_start: string
        }[]
      }
      cell_report_filter_names: {
        Args: {
          _ids: string[]
          _person: Database["public"]["Enums"]["cell_filter_person"]
        }
        Returns: {
          g12_level: number
          gender: string
          id: string
          is_pastor: boolean
          name: string
        }[]
      }
      cell_report_filter_options: {
        Args: {
          _limit?: number
          _offset?: number
          _person: Database["public"]["Enums"]["cell_filter_person"]
          _search?: string[]
        }
        Returns: {
          g12_level: number
          gender: string
          id: string
          is_pastor: boolean
          name: string
        }[]
      }
      cell_report_launch_check: {
        Args: { _cell_id: string }
        Returns: {
          allowed_dates: string[]
          existing_can_edit: boolean
          existing_date: string
          existing_report_id: string
          existing_time: string
          existing_was_held: boolean
          meeting_date: string
          meeting_time: string
          server_now: string
          status: Database["public"]["Enums"]["report_launch_status"]
          today: string
          week_end: string
          week_start: string
        }[]
      }
      cell_reports_export: {
        Args: {
          _cell_id?: string
          _date_from?: string
          _date_to?: string
          _g12_ids?: string[]
          _held?: boolean
          _leader_ids?: string[]
          _search?: string[]
          _search_label?: string
          _types?: string[]
        }
        Returns: Json
      }
      cell_reports_list: {
        Args: {
          _cell_id?: string
          _date_from?: string
          _date_to?: string
          _g12_ids?: string[]
          _held?: boolean
          _leader_ids?: string[]
          _limit?: number
          _offset?: number
          _search?: string[]
          _types?: string[]
        }
        Returns: {
          cell_city: string | null
          cell_complement: string | null
          cell_deleted: boolean | null
          cell_host_id: string | null
          cell_id: string | null
          cell_is_active: boolean | null
          cell_leader_id: string | null
          cell_leader_name: string | null
          cell_meeting_day: string | null
          cell_meeting_time: string | null
          cell_neighborhood: string | null
          cell_number: string | null
          cell_state: string | null
          cell_street: string | null
          cell_timothy_id: string | null
          cell_type: string | null
          cell_visible: boolean | null
          cell_zip_code: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          date: string | null
          id: string | null
          observations: string | null
          offering: number | null
          participants_count: number | null
          reason_not_held: string | null
          search_text: string | null
          snapshot_cell_type: string | null
          snapshot_g12_leader_id: string | null
          snapshot_g12_leader_name: string | null
          snapshot_host_id: string | null
          snapshot_host_name: string | null
          snapshot_leader_g12_level: number | null
          snapshot_leader_id: string | null
          snapshot_leader_is_pastor: boolean | null
          snapshot_leader_name: string | null
          snapshot_timothy_id: string | null
          snapshot_timothy_name: string | null
          theme: string | null
          time: string | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          visitors: string[] | null
          visitors_count: number | null
          was_held: boolean | null
          week_start: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "cell_reports_view"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cell_reports_list_count: {
        Args: {
          _cell_id?: string
          _date_from?: string
          _date_to?: string
          _g12_ids?: string[]
          _held?: boolean
          _leader_ids?: string[]
          _search?: string[]
          _types?: string[]
        }
        Returns: number
      }
      cell_types: { Args: never; Returns: string[] }
      cell_weekdays: { Args: never; Returns: string[] }
      cells_list: {
        Args: {
          _city?: string
          _created_from?: string
          _created_to?: string
          _g12_ids?: string[]
          _is_active?: boolean
          _leader_ids?: string[]
          _limit?: number
          _missing_weeks?: number[]
          _neighborhood?: string
          _offset?: number
          _report_statuses?: Database["public"]["Enums"]["cell_report_status"][]
          _search?: string[]
          _street?: string
          _types?: string[]
          _weekdays?: number[]
        }
        Returns: {
          can_submit_report: boolean | null
          city: string | null
          complement: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          g12_leader_id: string | null
          g12_leader_name: string | null
          host_id: string | null
          host_name: string | null
          id: string | null
          is_active: boolean | null
          is_mine: boolean | null
          last_report_date: string | null
          leader_g12_level: number | null
          leader_gender: string | null
          leader_id: string | null
          leader_is_pastor: boolean | null
          leader_name: string | null
          meeting_day: string | null
          meeting_time: string | null
          meeting_weekday: number | null
          neighborhood: string | null
          number: string | null
          report_missing_weeks: number | null
          report_status:
            | Database["public"]["Enums"]["cell_report_status"]
            | null
          search_text: string | null
          state: string | null
          street: string | null
          timothy_id: string | null
          timothy_name: string | null
          type: string | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          zip_code: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "cells_view"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cells_list_count: {
        Args: {
          _city?: string
          _created_from?: string
          _created_to?: string
          _g12_ids?: string[]
          _is_active?: boolean
          _leader_ids?: string[]
          _missing_weeks?: number[]
          _neighborhood?: string
          _report_statuses?: Database["public"]["Enums"]["cell_report_status"][]
          _search?: string[]
          _street?: string
          _types?: string[]
          _weekdays?: number[]
        }
        Returns: number
      }
      cells_report_situation: {
        Args: { _at?: string }
        Returns: {
          cell_id: string
          report_missing_weeks: number
          report_status: Database["public"]["Enums"]["cell_report_status"]
        }[]
      }
      change_own_password: {
        Args: {
          _auth_user_id: string
          _confirmation: string
          _current_password: string
          _mode: string
          _new_password: string
          _origin: string
          _request_id: string
          _session_id: string
        }
        Returns: Json
      }
      check_member_deletion: { Args: { _member_id: string }; Returns: Json }
      check_member_insert: { Args: { _member: Json }; Returns: undefined }
      check_password_policy: {
        Args: {
          _birth_date: string
          _cpf: string
          _email: string
          _mobile: string
          _password: string
        }
        Returns: string
      }
      church_events_list: {
        Args: { _ended?: boolean; _limit?: number; _offset?: number }
        Returns: {
          amount: number
          blocked_code: string
          ends_at: string
          id: string
          image_path: string
          is_cancelled: boolean
          last_day: string
          location: string
          my_status: Database["public"]["Enums"]["registration_status"]
          seats_left: number
          starts_at: string
          title: string
          total_count: number
        }[]
      }
      class_registrations_teacher_list: {
        Args: {
          _class_id: string
          _limit?: number
          _offset?: number
          _patterns?: string[]
          _statuses?: Database["public"]["Enums"]["registration_status"][]
          _steps?: Database["public"]["Enums"]["registration_enrollment_step"][]
        }
        Returns: {
          created_at: string
          enrollment_step: Database["public"]["Enums"]["registration_enrollment_step"]
          id: string
          is_self: boolean
          member_deleted: boolean
          member_in_consolidation: boolean
          member_name: string
          status: Database["public"]["Enums"]["registration_status"]
          total_count: number
        }[]
      }
      close_school_class: { Args: { _class_id: string }; Returns: undefined }
      conclude_consolidation: {
        Args: { _leader_id: string; _member_id: string }
        Returns: boolean
      }
      consolidation_conclude_check: {
        Args: { _leader_id: string; _member_id: string }
        Returns: Json
      }
      consolidation_discard_account: {
        Args: { _member_id: string }
        Returns: boolean
      }
      consolidation_leader_options: {
        Args: { _limit?: number; _offset?: number; _search?: string[] }
        Returns: {
          member_id: string
          name: string
        }[]
      }
      consolidation_list: {
        Args: {
          _limit?: number
          _offset?: number
          _registration_sources?: Database["public"]["Enums"]["member_registration_source"][]
          _search?: string[]
        }
        Returns: {
          created_at: string
          email: string
          member_id: string
          mobile_whatsapp: string
          name: string
          registration_source: Database["public"]["Enums"]["member_registration_source"]
          registration_source_id: string
          registration_source_name: string
        }[]
      }
      consolidation_list_count: {
        Args: {
          _registration_sources?: Database["public"]["Enums"]["member_registration_source"][]
          _search?: string[]
        }
        Returns: number
      }
      consolidation_person: {
        Args: { _member_id: string }
        Returns: {
          birth_date: string
          city: string
          complement: string
          cpf: string
          created_at: string
          email: string
          gender: string
          instagram: string
          member_id: string
          mobile_whatsapp: string
          name: string
          neighborhood: string
          notes: string
          number: string
          phone: string
          registration_source: Database["public"]["Enums"]["member_registration_source"]
          registration_source_id: string
          registration_source_name: string
          sensitive_visible: boolean
          state: string
          street: string
          updated_at: string
          zip_code: string
        }[]
      }
      dashboard_first_access: {
        Args: never
        Returns: {
          pending: number
          total: number
        }[]
      }
      dashboard_g12_ranking: {
        Args: never
        Returns: {
          couple_key: string
          female_cells: number
          g12_ids: string[]
          male_cells: number
          name: string
          spouse_name: string
          total_cells: number
        }[]
      }
      dashboard_summary: {
        Args: { _at?: string }
        Returns: {
          cells_discipleship: number
          cells_evangelistic: number
          cells_macrocell: number
          cells_new: number
          cells_not_held: number
          cells_pending: number
          members_active: number
          members_baptized: number
          members_inactive: number
          members_new: number
          members_not_baptized: number
          members_total: number
          members_without_cell_link: number
          members_without_leader: number
          reports_held: number
          reports_sent: number
          visitors: number
          week_end: string
          week_start: string
        }[]
      }
      default_role_id: { Args: never; Returns: string }
      delete_cell: { Args: { _cell_id: string }; Returns: undefined }
      delete_cell_report: { Args: { _report_id: string }; Returns: undefined }
      delete_church_event: { Args: { _id: string }; Returns: undefined }
      delete_consolidation_person: {
        Args: { _member_id: string }
        Returns: undefined
      }
      delete_member: { Args: { _member_id: string }; Returns: undefined }
      delete_role: { Args: { _role_id: string }; Returns: undefined }
      delete_school: { Args: { _id: string }; Returns: undefined }
      delete_school_class: { Args: { _class_id: string }; Returns: undefined }
      enroll_members: {
        Args: { _class_id: string; _member_ids: string[] }
        Returns: number
      }
      entity_image_authorize: { Args: { _kind: string }; Returns: string }
      entity_image_orphans_claim: {
        Args: { _limit?: number }
        Returns: string[]
      }
      entity_image_orphans_done: {
        Args: { _paths: string[] }
        Returns: undefined
      }
      entity_image_register: {
        Args: { _format: string; _kind: string; _member_id: string }
        Returns: string
      }
      find_deleted_member_matches: {
        Args: { _cpf: string; _email: string; _mobile: string }
        Returns: {
          deleted_at: string
          is_account_email: boolean
          matched_fields: string[]
          member_id: string
          name: string
        }[]
      }
      first_distinct_ids: {
        Args: { _ids: string[]; _max: number }
        Returns: string[]
      }
      g12_cell_options: {
        Args: {
          _g12_id: string
          _limit?: number
          _offset?: number
          _patterns?: string[]
        }
        Returns: {
          cell_id: string
          leader_name: string
          meeting_day: string
          neighborhood: string
        }[]
      }
      g12_couple_options: {
        Args: { _limit?: number; _offset?: number; _patterns?: string[] }
        Returns: {
          g12_id: string
          name: string
        }[]
      }
      grant_certification: {
        Args: {
          _completed_on: string
          _member_id: string
          _notes?: string
          _school_id: string
        }
        Returns: string
      }
      is_placeholder_email: { Args: { _email: string }; Returns: boolean }
      is_valid_cpf: { Args: { _digits: string }; Returns: boolean }
      is_valid_email: { Args: { _email: string }; Returns: boolean }
      is_valid_meeting_time: { Args: { _t: string }; Returns: boolean }
      is_valid_person_name: { Args: { _name: string }; Returns: boolean }
      legacy_author_label: { Args: { _name: string }; Returns: string }
      log_auth_event: {
        Args: {
          _action: Database["public"]["Enums"]["event_action"]
          _identifier?: string
          _reason?: string
          _success: boolean
        }
        Returns: undefined
      }
      member_account_email: { Args: { _member_id: string }; Returns: string }
      member_descendants_among: {
        Args: { _candidate_ids: string[]; _member_id: string }
        Returns: string[]
      }
      member_has_login_identifier: {
        Args: { _cpf: string; _email: string; _mobile: string }
        Returns: boolean
      }
      member_names: {
        Args: { _ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      members_list: {
        Args: {
          _cell_links?: Database["public"]["Enums"]["member_cell_link"][]
          _city?: string
          _created_from?: string
          _created_to?: string
          _is_active?: boolean
          _is_baptized?: boolean
          _leader_ids?: string[]
          _leadership?: Database["public"]["Enums"]["member_leadership_status"][]
          _levels?: number[]
          _limit?: number
          _neighborhood?: string
          _offset?: number
          _registration_sources?: Database["public"]["Enums"]["member_registration_source"][]
          _search?: string[]
        }
        Returns: {
          auth_user_id: string | null
          avatar_url: string | null
          baptism_date: string | null
          birth_date: string | null
          cell_links: Database["public"]["Enums"]["member_cell_link"][] | null
          city: string | null
          complement: string | null
          cpf: string | null
          created_at: string | null
          created_by_kind: Database["public"]["Enums"]["author_kind"] | null
          created_by_name: string | null
          email: string | null
          female_cells: number | null
          g12_id: string | null
          g12_level: number | null
          g12_name: string | null
          gender: string | null
          has_leadership: boolean | null
          id: string | null
          instagram: string | null
          is_active: boolean | null
          is_baptized: boolean | null
          is_pastor: boolean | null
          leader_id: string | null
          leader_name: string | null
          leadership_status:
            | Database["public"]["Enums"]["member_leadership_status"]
            | null
          male_cells: number | null
          mobile_whatsapp: string | null
          name: string | null
          neighborhood: string | null
          notes: string | null
          number: string | null
          password_reset_status: string | null
          phone: string | null
          registration_source:
            | Database["public"]["Enums"]["member_registration_source"]
            | null
          registration_source_id: string | null
          registration_source_name: string | null
          role_id: string | null
          search_text: string | null
          sensitive_visible: boolean | null
          spouse_id: string | null
          spouse_name: string | null
          state: string | null
          street: string | null
          total_cells: number | null
          total_disciples: number | null
          updated_at: string | null
          updated_by_kind: Database["public"]["Enums"]["author_kind"] | null
          updated_by_name: string | null
          zip_code: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "members_view"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      members_list_count: {
        Args: {
          _cell_links?: Database["public"]["Enums"]["member_cell_link"][]
          _city?: string
          _created_from?: string
          _created_to?: string
          _is_active?: boolean
          _is_baptized?: boolean
          _leader_ids?: string[]
          _leadership?: Database["public"]["Enums"]["member_leadership_status"][]
          _levels?: number[]
          _neighborhood?: string
          _registration_sources?: Database["public"]["Enums"]["member_registration_source"][]
          _search?: string[]
        }
        Returns: number
      }
      ministry_tree_nodes: {
        Args: { _parent_ids?: string[] }
        Returns: {
          direct_disciples: number
          g12_level: number
          is_pastor: boolean
          kind: string
          level_gender: string
          level_is_pastor: boolean
          level_member_id: string
          member_gender: string
          member_id: string
          member_name: string
          spouse_id: string
          spouse_is_pastor: boolean
          spouse_name: string
          total_cells: number
          total_disciples: number
        }[]
      }
      mobile_match_key: { Args: { _value: string }; Returns: string }
      my_access: {
        Args: never
        Returns: {
          can_assign_roles: boolean
          can_create_member: boolean
          can_submit_some_report: boolean
          member_id: string
          permissions: Database["public"]["Enums"]["permission_action"][]
          role_id: string
          role_is_protected: boolean
          role_name: string
          sees_ministry: boolean
          sees_ministry_reports: boolean
          sees_whole_church: boolean
          sees_whole_church_reports: boolean
          teaches_class: boolean
        }[]
      }
      my_password_status: {
        Args: never
        Returns: {
          must_change_password: boolean
        }[]
      }
      my_registrations: {
        Args: {
          _limit?: number
          _offset?: number
          _statuses?: Database["public"]["Enums"]["registration_status"][]
        }
        Returns: {
          amount: number
          created_at: string
          end_date: string
          enrollment_id: string
          enrollment_step: Database["public"]["Enums"]["registration_enrollment_step"]
          expires_at: string
          is_direct: boolean
          is_self: boolean
          kind: Database["public"]["Enums"]["registration_target"]
          made_by: string
          name: string
          person_name: string
          receipt_method: Database["public"]["Enums"]["receipt_method"]
          receipt_number: string
          registration_id: string
          school_name: string
          start_date: string
          starts_at: string
          status: Database["public"]["Enums"]["registration_status"]
          target_id: string
        }[]
      }
      my_registrations_count: {
        Args: {
          _statuses?: Database["public"]["Enums"]["registration_status"][]
        }
        Returns: number
      }
      normalize_digits: { Args: { _value: string }; Returns: string }
      normalize_email: { Args: { _value: string }; Returns: string }
      normalize_meeting_time: { Args: { _t: string }; Returns: string }
      normalize_mobile: { Args: { _value: string }; Returns: string }
      normalize_person_name: { Args: { _name: string }; Returns: string }
      person_options: {
        Args: {
          _class_id?: string
          _event_id?: string
          _limit?: number
          _offset?: number
          _patterns?: string[]
          _purpose: Database["public"]["Enums"]["person_option_purpose"]
          _school_id?: string
        }
        Returns: {
          already_certified: boolean
          already_in_class: boolean
          block_code: string
          block_message: string
          in_consolidation: boolean
          in_progress_class_name: string
          last_failed_class_name: string
          member_id: string
          missing_prerequisites: string[]
          name: string
          registered_elsewhere: boolean
          registration_status: Database["public"]["Enums"]["registration_status"]
          teacher_of_class: boolean
        }[]
      }
      placeholder_email_domain: { Args: never; Returns: string }
      placeholder_email_domains: { Args: never; Returns: string[] }
      registration_approve: { Args: { _ids: string[] }; Returns: number }
      registration_cancel: { Args: { _id: string }; Returns: undefined }
      registration_config: {
        Args: {
          _id?: string
          _kind: Database["public"]["Enums"]["registration_target"]
        }
        Returns: Json
      }
      registration_cpf_check: { Args: { _cpf: string }; Returns: Json }
      registration_page: {
        Args: {
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
        }
        Returns: Json
      }
      registration_public_identify: {
        Args: {
          _birth_date: string
          _cpf: string
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _origin: string
        }
        Returns: Json
      }
      registration_public_options: {
        Args: {
          _g12_id?: string
          _limit?: number
          _offset?: number
          _patterns?: string[]
          _token: string
          _what: string
        }
        Returns: Json
      }
      registration_public_page: {
        Args: {
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
        }
        Returns: Json
      }
      registration_public_status: {
        Args: {
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _token: string
        }
        Returns: Json
      }
      registration_public_submit: {
        Args: {
          _consent_version: string
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _origin: string
          _person: Json
          _registration_id: string
          _token: string
        }
        Returns: Json
      }
      registration_receipt: { Args: { _id: string }; Returns: Json }
      registration_refuse: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      registration_submit: {
        Args: {
          _channel: Database["public"]["Enums"]["registration_channel"]
          _consent_version?: string
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _member_id?: string
          _person?: Json
          _target_id: string
        }
        Returns: Json
      }
      registration_target_summary: {
        Args: {
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
        }
        Returns: Json
      }
      registrations_list: {
        Args: {
          _cell_ids?: string[]
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _limit?: number
          _offset?: number
          _patterns?: string[]
          _statuses?: Database["public"]["Enums"]["registration_status"][]
          _steps?: Database["public"]["Enums"]["registration_enrollment_step"][]
        }
        Returns: {
          amount: number
          cancel_reason: string
          cancelled_at: string
          cancelled_by_name: string
          cell_id: string
          cell_leader_name: string
          cell_meeting_day: string
          cell_neighborhood: string
          channel: Database["public"]["Enums"]["registration_channel"]
          confirmed_at: string
          created_at: string
          declared_guest: boolean
          enrollment_id: string
          enrollment_status: Database["public"]["Enums"]["school_enrollment_status"]
          enrollment_step: Database["public"]["Enums"]["registration_enrollment_step"]
          expires_at: string
          id: string
          is_self: boolean
          member_cpf: string
          member_deleted: boolean
          member_id: string
          member_in_consolidation: boolean
          member_name: string
          ministry_name: string
          receipt_method: Database["public"]["Enums"]["receipt_method"]
          receipt_number: string
          refund_due: boolean
          registered_by_name: string
          status: Database["public"]["Enums"]["registration_status"]
          step_reason: string
        }[]
      }
      registrations_list_count: {
        Args: {
          _cell_ids?: string[]
          _id: string
          _kind: Database["public"]["Enums"]["registration_target"]
          _patterns?: string[]
          _statuses?: Database["public"]["Enums"]["registration_status"][]
          _steps?: Database["public"]["Enums"]["registration_enrollment_step"][]
        }
        Returns: number
      }
      remove_enrollment: {
        Args: { _enrollment_id: string }
        Returns: undefined
      }
      reopen_school_class: { Args: { _class_id: string }; Returns: undefined }
      reset_member_password: { Args: { _member_id: string }; Returns: Json }
      restore_cell: { Args: { _cell_id: string }; Returns: undefined }
      restore_cell_report: { Args: { _report_id: string }; Returns: undefined }
      restore_member: {
        Args: { _member_id: string }
        Returns: {
          previous_leader_name: string
          restored_without_leader: boolean
          role_name: string
          role_reset_to_default: boolean
        }[]
      }
      revoke_certification: {
        Args: { _certification_id: string }
        Returns: undefined
      }
      role_effective_permissions: {
        Args: { _role_id: string }
        Returns: Database["public"]["Enums"]["permission_action"][]
      }
      role_options: { Args: { _member_id?: string }; Returns: Json }
      save_attendance: {
        Args: { _class_lesson_id: string; _entries: Json }
        Returns: number
      }
      save_cell_report: {
        Args: { _participant_ids?: string[]; _report: Json; _report_id: string }
        Returns: {
          changed: boolean
          report_id: string
        }[]
      }
      save_church_event: {
        Args: {
          _description: string
          _ends_at: string
          _id: string
          _image_path: string
          _location: string
          _receipt_prefix: string
          _registration: Json
          _starts_at: string
          _title: string
        }
        Returns: string
      }
      save_class_lessons: {
        Args: { _class_id: string; _lessons: Json }
        Returns: undefined
      }
      save_consolidation_person: {
        Args: { _member_id: string; _person: Json }
        Returns: boolean
      }
      save_role: {
        Args: {
          _description: string
          _expected_updated_at?: string
          _is_default: boolean
          _name: string
          _permissions: Database["public"]["Enums"]["permission_action"][]
          _role_id: string
        }
        Returns: string
      }
      save_school: {
        Args: {
          _description: string
          _id: string
          _image_path?: string
          _lesson_titles: string[]
          _name: string
          _prerequisite_ids: string[]
          _primary_color: string
          _receipt_prefix?: string
          _secondary_color: string
        }
        Returns: string
      }
      save_school_class: {
        Args: {
          _end_date: string
          _id: string
          _location: string
          _materials: string
          _meeting_day: string
          _meeting_time: string
          _name: string
          _registration?: Json
          _school_id: string
          _start_date: string
          _teacher_ids: string[]
        }
        Returns: string
      }
      school_open_classes: {
        Args: { _school_id: string }
        Returns: {
          amount: number
          amount_until: string
          blocked_code: string
          blocked_message: string
          end_date: string
          id: string
          last_day: string
          location: string
          meeting_day: string
          meeting_time: string
          name: string
          next_amount: number
          seats_left: number
          start_date: string
          teacher_names: string[]
        }[]
      }
      search_normalize: { Args: { _value: string }; Returns: string }
      server_weeks: {
        Args: { _at?: string }
        Returns: {
          last_week_end: string
          last_week_start: string
          this_week_end: string
          this_week_start: string
          today: string
          week_before_last_end: string
          week_before_last_start: string
        }[]
      }
      set_enrollment_status: {
        Args: {
          _class_id: string
          _enrollment_ids: string[]
          _reason?: string
          _status: Database["public"]["Enums"]["school_enrollment_status"]
        }
        Returns: number
      }
      set_initial_password: {
        Args: {
          _auth_user_id: string
          _birth_date: string
          _cpf: string
          _email: string
          _member_id: string
          _mobile: string
          _password: string
        }
        Returns: undefined
      }
      set_school_active: {
        Args: { _id: string; _is_active: boolean }
        Returns: undefined
      }
      sign_in_attempt: {
        Args: { _identifier: string; _origin: string; _password: string }
        Returns: Json
      }
      sign_in_discard_link: {
        Args: { _auth_user_id: string }
        Returns: undefined
      }
      sign_in_record_login: {
        Args: {
          _auth_user_id: string
          _credential?: string
          _identifier_masked: string
          _identifier_type: string
          _member_id: string
        }
        Returns: undefined
      }
      sp_day_start: { Args: { _day: string }; Returns: string }
      sp_instant: { Args: { _local: string }; Returns: string }
      sp_local: { Args: { _at: string }; Returns: string }
      sp_now: { Args: never; Returns: string }
      sp_today: { Args: never; Returns: string }
      submit_cell_report: {
        Args: { _participant_ids?: string[]; _report: Json; _report_id: string }
        Returns: {
          outcome: Database["public"]["Enums"]["report_submit_outcome"]
          report_id: string
          same_content: boolean
        }[]
      }
      user_has_permission: {
        Args: {
          _permission: Database["public"]["Enums"]["permission_action"]
          _user_id: string
        }
        Returns: boolean
      }
      viewer_can_insert_cell: { Args: never; Returns: boolean }
      viewer_covers_role: { Args: { _role_id: string }; Returns: boolean }
      viewer_has: {
        Args: { _permission: Database["public"]["Enums"]["permission_action"] }
        Returns: boolean
      }
      viewer_is_cell_person: { Args: { _cell_id: string }; Returns: boolean }
      viewer_member_id: { Args: never; Returns: string }
      viewer_ministry_member_ids: { Args: never; Returns: string[] }
      viewer_permissions: {
        Args: never
        Returns: Database["public"]["Enums"]["permission_action"][]
      }
      viewer_scope_contains_any: {
        Args: { _member_ids: string[] }
        Returns: boolean
      }
      viewer_sees_cell: { Args: { _cell_id: string }; Returns: boolean }
      viewer_sees_cell_people: {
        Args: { _host_id: string; _leader_id: string; _timothy_id: string }
        Returns: boolean
      }
      viewer_sees_member: { Args: { _member_id: string }; Returns: boolean }
      viewer_sees_report_people: {
        Args: { _host: string; _leader: string; _timothy: string }
        Returns: boolean
      }
      viewer_taught_class_ids: { Args: never; Returns: string[] }
      viewer_tree_roots: { Args: never; Returns: string[] }
      week_start: { Args: { _day: string }; Returns: string }
      weekday_index: { Args: { _meeting_day: string }; Returns: number }
    }
    Enums: {
      author_kind:
        | "member"
        | "system"
        | "legacy"
        | "unknown"
        | "registration_page"
      cell_filter_person: "leader" | "g12"
      cell_report_status:
        | "sent_held"
        | "sent_not_held"
        | "not_yet"
        | "pending"
        | "next_week"
        | "no_meeting_day"
      certification_source: "enrollment" | "manual"
      class_enrollment_mode: "automatic" | "approval"
      event_action:
        | "create"
        | "update"
        | "delete"
        | "login"
        | "login_failed"
        | "logout"
        | "password_changed"
        | "restore"
        | "login_blocked"
        | "password_reset"
        | "password_reset_refused"
        | "password_change_failed"
        | "password_change_blocked"
        | "password_change_required"
        | "export"
      event_actor_kind: "member" | "system" | "none" | "registration_page"
      event_entity:
        | "member"
        | "cell"
        | "cell_report"
        | "cell_report_participant"
        | "auth"
        | "role"
        | "school"
        | "school_class"
        | "school_enrollment"
        | "school_attendance"
        | "member_certification"
        | "church_event"
        | "registration"
      member_cell_link: "leader" | "timothy" | "host" | "attendee" | "none"
      member_leadership_status: "with_leader" | "no_leadership" | "pastor"
      member_registration_source:
        | "manual"
        | "class_registration"
        | "event_registration"
        | "legacy_import"
      payment_fee_mode: "add" | "absorb"
      payment_method: "pix" | "credit_card"
      permission_action:
        | "create_member"
        | "view_members"
        | "edit_member"
        | "delete_member"
        | "manage_roles"
        | "view_roles"
        | "view_dashboard"
        | "create_cell"
        | "edit_cell"
        | "delete_cell"
        | "view_all_church"
        | "view_own_ministry"
        | "edit_own_data"
        | "view_own_reports"
        | "view_all_reports"
        | "submit_own_cell_report"
        | "submit_any_visible_report"
        | "assign_role"
        | "view_sensitive_data"
        | "change_member_password"
        | "view_own_ministry_dashboard"
        | "edit_cell_report"
        | "delete_cell_report"
        | "view_audit_log"
        | "export_cell_reports"
        | "view_schools"
        | "create_schools"
        | "manage_schools"
        | "manage_consolidation"
        | "create_events"
        | "manage_events"
      person_option_purpose:
        | "student"
        | "teacher"
        | "certification"
        | "registration"
      receipt_method: "free" | "exempt" | "pix" | "credit_card"
      registration_channel: "self" | "other" | "public" | "staff"
      registration_enrollment_step: "awaiting_approval" | "pending" | "enrolled"
      registration_status:
        | "pending_payment"
        | "confirmed"
        | "expired"
        | "cancelled"
      registration_target: "class" | "event"
      report_launch_status:
        | "can_submit"
        | "already_sent"
        | "not_yet"
        | "cell_inactive"
        | "cell_deleted"
        | "not_found"
        | "not_allowed"
        | "no_permission"
      report_submit_outcome: "created" | "replayed"
      school_attendance_status: "present" | "absent" | "makeup"
      school_enrollment_status: "in_progress" | "approved" | "failed"
      school_lesson_state: "present" | "absent" | "absent_justified" | "makeup"
      school_viewer_role: "manager" | "teacher" | "student"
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
  public: {
    Enums: {
      author_kind: [
        "member",
        "system",
        "legacy",
        "unknown",
        "registration_page",
      ],
      cell_filter_person: ["leader", "g12"],
      cell_report_status: [
        "sent_held",
        "sent_not_held",
        "not_yet",
        "pending",
        "next_week",
        "no_meeting_day",
      ],
      certification_source: ["enrollment", "manual"],
      class_enrollment_mode: ["automatic", "approval"],
      event_action: [
        "create",
        "update",
        "delete",
        "login",
        "login_failed",
        "logout",
        "password_changed",
        "restore",
        "login_blocked",
        "password_reset",
        "password_reset_refused",
        "password_change_failed",
        "password_change_blocked",
        "password_change_required",
        "export",
      ],
      event_actor_kind: ["member", "system", "none", "registration_page"],
      event_entity: [
        "member",
        "cell",
        "cell_report",
        "cell_report_participant",
        "auth",
        "role",
        "school",
        "school_class",
        "school_enrollment",
        "school_attendance",
        "member_certification",
        "church_event",
        "registration",
      ],
      member_cell_link: ["leader", "timothy", "host", "attendee", "none"],
      member_leadership_status: ["with_leader", "no_leadership", "pastor"],
      member_registration_source: [
        "manual",
        "class_registration",
        "event_registration",
        "legacy_import",
      ],
      payment_fee_mode: ["add", "absorb"],
      payment_method: ["pix", "credit_card"],
      permission_action: [
        "create_member",
        "view_members",
        "edit_member",
        "delete_member",
        "manage_roles",
        "view_roles",
        "view_dashboard",
        "create_cell",
        "edit_cell",
        "delete_cell",
        "view_all_church",
        "view_own_ministry",
        "edit_own_data",
        "view_own_reports",
        "view_all_reports",
        "submit_own_cell_report",
        "submit_any_visible_report",
        "assign_role",
        "view_sensitive_data",
        "change_member_password",
        "view_own_ministry_dashboard",
        "edit_cell_report",
        "delete_cell_report",
        "view_audit_log",
        "export_cell_reports",
        "view_schools",
        "create_schools",
        "manage_schools",
        "manage_consolidation",
        "create_events",
        "manage_events",
      ],
      person_option_purpose: [
        "student",
        "teacher",
        "certification",
        "registration",
      ],
      receipt_method: ["free", "exempt", "pix", "credit_card"],
      registration_channel: ["self", "other", "public", "staff"],
      registration_enrollment_step: [
        "awaiting_approval",
        "pending",
        "enrolled",
      ],
      registration_status: [
        "pending_payment",
        "confirmed",
        "expired",
        "cancelled",
      ],
      registration_target: ["class", "event"],
      report_launch_status: [
        "can_submit",
        "already_sent",
        "not_yet",
        "cell_inactive",
        "cell_deleted",
        "not_found",
        "not_allowed",
        "no_permission",
      ],
      report_submit_outcome: ["created", "replayed"],
      school_attendance_status: ["present", "absent", "makeup"],
      school_enrollment_status: ["in_progress", "approved", "failed"],
      school_lesson_state: ["present", "absent", "absent_justified", "makeup"],
      school_viewer_role: ["manager", "teacher", "student"],
    },
  },
} as const

