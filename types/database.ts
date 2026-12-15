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
    PostgrestVersion: "14.18"
  }
  eschool: {
    Tables: {
      academic_years: {
        Row: {
          created_at: string
          end_date: string | null
          ends_on: string
          id: string
          is_current: boolean
          name: string
          school_id: string
          start_date: string | null
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          ends_on: string
          id?: string
          is_current?: boolean
          name: string
          school_id: string
          start_date?: string | null
          starts_on: string
          status?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          ends_on?: string
          id?: string
          is_current?: boolean
          name?: string
          school_id?: string
          start_date?: string | null
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "academic_years_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_notifications: {
        Row: {
          announcement_id: string
          created_at: string
          id: string
          read_at: string | null
          school_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string
          id?: string
          read_at?: string | null
          school_id: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string
          id?: string
          read_at?: string | null
          school_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_notifications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string[]
          audience_roles: string[]
          audience_scope: string
          body: string
          class_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          priority: string
          publish_at: string
          published_at: string | null
          school_id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string[]
          audience_roles?: string[]
          audience_scope?: string
          body: string
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          priority?: string
          publish_at?: string
          published_at?: string | null
          school_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string[]
          audience_roles?: string[]
          audience_scope?: string
          body?: string
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          priority?: string
          publish_at?: string
          published_at?: string | null
          school_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_categories: {
        Row: {
          academic_year_id: string
          created_at: string
          default_weight: number
          id: string
          name: string
          school_id: string
          status: string
          term_id: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          created_at?: string
          default_weight?: number
          id?: string
          name: string
          school_id: string
          status?: string
          term_id?: string | null
        }
        Update: {
          academic_year_id?: string
          created_at?: string
          default_weight?: number
          id?: string
          name?: string
          school_id?: string
          status?: string
          term_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_categories_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_categories_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_categories_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_scores: {
        Row: {
          assessment_id: string
          created_at: string
          entered_by: string | null
          id: string
          remarks: string | null
          school_id: string
          score: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          entered_by?: string | null
          id?: string
          remarks?: string | null
          school_id: string
          score: number
          student_id: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          created_at?: string
          entered_by?: string | null
          id?: string
          remarks?: string | null
          school_id?: string
          score?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_scores_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_scores_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_scores_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          academic_year_id: string | null
          approved_at: string | null
          approved_by: string | null
          assessment_category_id: string | null
          assessment_date: string | null
          assessment_type: string
          class_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          max_score: number
          maximum_score: number | null
          published_at: string | null
          school_id: string
          status: string
          subject_id: string
          submitted_at: string | null
          teacher_id: string | null
          term_id: string | null
          title: string
          weight_percentage: number
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assessment_category_id?: string | null
          assessment_date?: string | null
          assessment_type?: string
          class_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          max_score: number
          maximum_score?: number | null
          published_at?: string | null
          school_id: string
          status?: string
          subject_id: string
          submitted_at?: string | null
          teacher_id?: string | null
          term_id?: string | null
          title: string
          weight_percentage?: number
        }
        Update: {
          academic_year_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          assessment_category_id?: string | null
          assessment_date?: string | null
          assessment_type?: string
          class_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          max_score?: number
          maximum_score?: number | null
          published_at?: string | null
          school_id?: string
          status?: string
          subject_id?: string
          submitted_at?: string | null
          teacher_id?: string | null
          term_id?: string | null
          title?: string
          weight_percentage?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessments_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eschool_assessment_category_fk"
            columns: ["assessment_category_id"]
            isOneToOne: false
            referencedRelation: "assessment_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          attendance_session_id: string | null
          created_at: string
          id: string
          remark: string | null
          remarks: string | null
          school_id: string
          session_id: string
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          attendance_session_id?: string | null
          created_at?: string
          id?: string
          remark?: string | null
          remarks?: string | null
          school_id: string
          session_id: string
          status: string
          student_id: string
        }
        Update: {
          attendance_session_id?: string | null
          created_at?: string
          id?: string
          remark?: string | null
          remarks?: string | null
          school_id?: string
          session_id?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_attendance_session_id_fkey"
            columns: ["attendance_session_id"]
            isOneToOne: false
            referencedRelation: "attendance_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "attendance_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_sessions: {
        Row: {
          academic_year_id: string | null
          attendance_date: string
          class_id: string
          created_at: string
          id: string
          notes: string | null
          recorded_by: string | null
          school_id: string
          status: string
          taken_by: string | null
          term_id: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          attendance_date: string
          class_id: string
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
          school_id: string
          status?: string
          taken_by?: string | null
          term_id?: string | null
        }
        Update: {
          academic_year_id?: string | null
          attendance_date?: string
          class_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
          school_id?: string
          status?: string
          taken_by?: string | null
          term_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_sessions_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_sessions_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_sessions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_sessions_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          metadata: NonNullable<Json>
          new_values: Json | null
          old_values: Json | null
          reason: string | null
          school_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          metadata?: NonNullable<Json>
          new_values?: Json | null
          old_values?: Json | null
          reason?: string | null
          school_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          metadata?: NonNullable<Json>
          new_values?: Json | null
          old_values?: Json | null
          reason?: string | null
          school_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_profiles_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      class_levels: {
        Row: {
          code: string | null
          created_at: string
          id: string
          name: string
          school_id: string
          sequence_number: number
          status: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          name: string
          school_id: string
          sequence_number?: number
          status?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          sequence_number?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_levels_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      class_subjects: {
        Row: {
          class_id: string
          created_at: string
          id: string
          school_id: string
          subject_id: string
          teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          school_id: string
          subject_id: string
          teacher_id?: string | null
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          school_id?: string
          subject_id?: string
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "class_subjects_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subjects_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subjects_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subjects_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      class_timetable_entries: {
        Row: {
          academic_year_id: string
          class_id: string
          created_at: string
          created_by: string | null
          day_of_week: number
          end_time: string
          id: string
          room: string | null
          school_id: string
          start_time: string
          status: string
          subject_id: string
          teacher_id: string | null
          term_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          class_id: string
          created_at?: string
          created_by?: string | null
          day_of_week: number
          end_time: string
          id?: string
          room?: string | null
          school_id: string
          start_time: string
          status?: string
          subject_id: string
          teacher_id?: string | null
          term_id?: string | null
          updated_at?: string
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          created_at?: string
          created_by?: string | null
          day_of_week?: number
          end_time?: string
          id?: string
          room?: string | null
          school_id?: string
          start_time?: string
          status?: string
          subject_id?: string
          teacher_id?: string | null
          term_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_timetable_entries_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_timetable_entries_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_timetable_entries_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_timetable_entries_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_timetable_entries_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_timetable_entries_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          academic_year_id: string | null
          capacity: number | null
          class_level_id: string | null
          class_teacher_id: string | null
          code: string | null
          created_at: string
          id: string
          level: string | null
          name: string
          school_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          capacity?: number | null
          class_level_id?: string | null
          class_teacher_id?: string | null
          code?: string | null
          created_at?: string
          id?: string
          level?: string | null
          name: string
          school_id: string
          status?: string
        }
        Update: {
          academic_year_id?: string | null
          capacity?: number | null
          class_level_id?: string | null
          class_teacher_id?: string | null
          code?: string | null
          created_at?: string
          id?: string
          level?: string | null
          name?: string
          school_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_class_teacher_id_fkey"
            columns: ["class_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eschool_classes_class_level_fk"
            columns: ["class_level_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      dvl_reporting_outbox: {
        Row: {
          attempts: number
          created_at: string
          delivered_at: string | null
          delivery_status: string
          dispatched_at: string | null
          event_id: string
          event_type: string
          http_request_id: number | null
          id: string
          last_error: string | null
          next_attempt_at: string
          occurred_at: string
          payload: NonNullable<Json>
          schema_version: number
          source_key: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          dispatched_at?: string | null
          event_id: string
          event_type: string
          http_request_id?: number | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          occurred_at: string
          payload: NonNullable<Json>
          schema_version?: number
          source_key?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          dispatched_at?: string | null
          event_id?: string
          event_type?: string
          http_request_id?: number | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          occurred_at?: string
          payload?: NonNullable<Json>
          schema_version?: number
          source_key?: string
        }
        Relationships: []
      }
      enrollments: {
        Row: {
          academic_year_id: string
          class_id: string
          created_at: string
          enrolled_on: string
          id: string
          school_id: string
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          class_id: string
          created_at?: string
          enrolled_on?: string
          id?: string
          school_id: string
          status?: string
          student_id: string
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          created_at?: string
          enrolled_on?: string
          id?: string
          school_id?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          school_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_categories_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_invoices: {
        Row: {
          academic_year_id: string | null
          amount_due: number
          created_at: string
          currency: string
          description: string | null
          due_date: string | null
          id: string
          invoice_number: string
          school_id: string
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          amount_due: number
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_number: string
          school_id: string
          status?: string
          student_id: string
        }
        Update: {
          academic_year_id?: string | null
          amount_due?: number
          created_at?: string
          currency?: string
          description?: string | null
          due_date?: string | null
          id?: string
          invoice_number?: string
          school_id?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_invoices_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_invoices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          invoice_id: string
          paid_at: string
          payment_method: string
          received_by: string | null
          reference: string | null
          school_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id: string
          paid_at?: string
          payment_method: string
          received_by?: string | null
          reference?: string | null
          school_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          invoice_id?: string
          paid_at?: string
          payment_method?: string
          received_by?: string | null
          reference?: string | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "fee_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_payments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      grade_bands: {
        Row: {
          created_at: string
          grade_point: number | null
          grading_scale_id: string
          id: string
          letter_grade: string
          max_score: number
          min_score: number
          remark: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade_point?: number | null
          grading_scale_id: string
          id?: string
          letter_grade: string
          max_score: number
          min_score: number
          remark?: string | null
        }
        Update: {
          created_at?: string
          grade_point?: number | null
          grading_scale_id?: string
          id?: string
          letter_grade?: string
          max_score?: number
          min_score?: number
          remark?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grade_bands_grading_scale_id_fkey"
            columns: ["grading_scale_id"]
            isOneToOne: false
            referencedRelation: "grading_scales"
            referencedColumns: ["id"]
          },
        ]
      }
      grading_scales: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_default: boolean
          name: string
          school_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          name: string
          school_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          name?: string
          school_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grading_scales_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      guardians: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          occupation: string | null
          phone: string | null
          profile_id: string | null
          relationship: string | null
          school_id: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          occupation?: string | null
          phone?: string | null
          profile_id?: string | null
          relationship?: string | null
          school_id: string
          status?: string
          user_id?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          occupation?: string | null
          phone?: string | null
          profile_id?: string | null
          relationship?: string | null
          school_id?: string
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guardians_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guardians_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          category: string
          description: string | null
          id: string
          is_public: boolean
          label: string
          setting_key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category?: string
          description?: string | null
          id?: string
          is_public?: boolean
          label?: string
          setting_key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          category?: string
          description?: string | null
          id?: string
          is_public?: boolean
          label?: string
          setting_key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          first_name: string
          id: string
          is_active: boolean
          last_name: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          first_name?: string
          id: string
          is_active?: boolean
          last_name?: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          is_active?: boolean
          last_name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      report_card_subjects: {
        Row: {
          created_at: string
          grade: string | null
          id: string
          percentage: number
          position: number | null
          report_card_id: string
          subject_id: string
          teacher_remark: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade?: string | null
          id?: string
          percentage?: number
          position?: number | null
          report_card_id: string
          subject_id: string
          teacher_remark?: string | null
        }
        Update: {
          created_at?: string
          grade?: string | null
          id?: string
          percentage?: number
          position?: number | null
          report_card_id?: string
          subject_id?: string
          teacher_remark?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_card_subjects_report_card_id_fkey"
            columns: ["report_card_id"]
            isOneToOne: false
            referencedRelation: "report_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_card_subjects_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      report_cards: {
        Row: {
          academic_year_id: string
          approved_at: string | null
          approved_by: string | null
          attendance_percentage: number | null
          class_id: string
          class_position: number | null
          created_at: string
          general_remark: string | null
          generated_at: string
          id: string
          overall_grade: string | null
          overall_percentage: number | null
          promotion_status: string | null
          published_at: string | null
          school_id: string
          status: string
          student_id: string
          term_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          approved_at?: string | null
          approved_by?: string | null
          attendance_percentage?: number | null
          class_id: string
          class_position?: number | null
          created_at?: string
          general_remark?: string | null
          generated_at?: string
          id?: string
          overall_grade?: string | null
          overall_percentage?: number | null
          promotion_status?: string | null
          published_at?: string | null
          school_id: string
          status?: string
          student_id: string
          term_id: string
          updated_at?: string
        }
        Update: {
          academic_year_id?: string
          approved_at?: string | null
          approved_by?: string | null
          attendance_percentage?: number | null
          class_id?: string
          class_position?: number | null
          created_at?: string
          general_remark?: string | null
          generated_at?: string
          id?: string
          overall_grade?: string | null
          overall_percentage?: number | null
          promotion_status?: string | null
          published_at?: string | null
          school_id?: string
          status?: string
          student_id?: string
          term_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_cards_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_cards_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_cards_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_cards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_cards_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      school_applications: {
        Row: {
          address: string | null
          approved_school_id: string | null
          city: string | null
          contact_email: string
          contact_name: string
          contact_phone: string | null
          country: string
          created_at: string
          id: string
          notes: string | null
          provisioned_user_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          school_code: string | null
          school_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          approved_school_id?: string | null
          city?: string | null
          contact_email: string
          contact_name: string
          contact_phone?: string | null
          country?: string
          created_at?: string
          id?: string
          notes?: string | null
          provisioned_user_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          school_code?: string | null
          school_name: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          approved_school_id?: string | null
          city?: string | null
          contact_email?: string
          contact_name?: string
          contact_phone?: string | null
          country?: string
          created_at?: string
          id?: string
          notes?: string | null
          provisioned_user_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          school_code?: string | null
          school_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_applications_approved_school_id_fkey"
            columns: ["approved_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_calendar_events: {
        Row: {
          academic_year_id: string | null
          class_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          event_type: string
          id: string
          school_id: string
          starts_at: string
          status: string
          term_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id?: string | null
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          event_type?: string
          id?: string
          school_id: string
          starts_at: string
          status?: string
          term_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          academic_year_id?: string | null
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          event_type?: string
          id?: string
          school_id?: string
          starts_at?: string
          status?: string
          term_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_calendar_events_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_calendar_events_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_calendar_events_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_calendar_events_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      school_subscriptions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          ends_at: string | null
          id: string
          notes: string | null
          plan_id: string | null
          school_id: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          ends_at?: string | null
          id?: string
          notes?: string | null
          plan_id?: string | null
          school_id: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          ends_at?: string | null
          id?: string
          notes?: string | null
          plan_id?: string | null
          school_id?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_subscriptions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          address: string | null
          city: string | null
          country: string
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
          school_code: string | null
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          country?: string
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
          school_code?: string | null
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          school_code?: string | null
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      student_enrollments: {
        Row: {
          academic_year_id: string
          class_id: string
          completed_at: string | null
          created_at: string
          enrollment_status: string
          id: string
          promotion_status: string | null
          school_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          class_id: string
          completed_at?: string | null
          created_at?: string
          enrollment_status?: string
          id?: string
          promotion_status?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          completed_at?: string | null
          created_at?: string
          enrollment_status?: string
          id?: string
          promotion_status?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_enrollments_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_enrollments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_guardians: {
        Row: {
          can_receive_notifications: boolean
          created_at: string
          guardian_id: string
          id: string
          is_primary: boolean
          relationship: string | null
          school_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          can_receive_notifications?: boolean
          created_at?: string
          guardian_id: string
          id?: string
          is_primary?: boolean
          relationship?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          can_receive_notifications?: boolean
          created_at?: string
          guardian_id?: string
          id?: string
          is_primary?: boolean
          relationship?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_guardians_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_guardians_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_guardians_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_scores: {
        Row: {
          assessment_id: string
          created_at: string
          entered_by: string | null
          id: string
          percentage_score: number
          raw_score: number
          school_id: string
          student_id: string
          teacher_remark: string | null
          updated_at: string
          weighted_score: number
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          entered_by?: string | null
          id?: string
          percentage_score: number
          raw_score: number
          school_id: string
          student_id: string
          teacher_remark?: string | null
          updated_at?: string
          weighted_score: number
        }
        Update: {
          assessment_id?: string
          created_at?: string
          entered_by?: string | null
          id?: string
          percentage_score?: number
          raw_score?: number
          school_id?: string
          student_id?: string
          teacher_remark?: string | null
          updated_at?: string
          weighted_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "student_scores_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_scores_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_scores_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_subject_results: {
        Row: {
          academic_year_id: string
          calculated_at: string
          class_id: string
          grade_band_id: string | null
          id: string
          percentage: number
          school_id: string
          status: string
          student_id: string
          subject_id: string
          term_id: string
          total_weighted_score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          calculated_at?: string
          class_id: string
          grade_band_id?: string | null
          id?: string
          percentage?: number
          school_id: string
          status?: string
          student_id: string
          subject_id: string
          term_id: string
          total_weighted_score?: number
          updated_at?: string
        }
        Update: {
          academic_year_id?: string
          calculated_at?: string
          class_id?: string
          grade_band_id?: string | null
          id?: string
          percentage?: number
          school_id?: string
          status?: string
          student_id?: string
          subject_id?: string
          term_id?: string
          total_weighted_score?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_subject_results_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_grade_band_id_fkey"
            columns: ["grade_band_id"]
            isOneToOne: false
            referencedRelation: "grade_bands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_subject_results_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          address: string | null
          admission_date: string
          admission_number: string
          created_at: string
          date_of_birth: string | null
          email: string | null
          first_name: string
          gender: string | null
          id: string
          last_name: string
          middle_name: string | null
          phone: string | null
          profile_id: string | null
          school_id: string
          status: string
          student_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          admission_date?: string
          admission_number: string
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          first_name: string
          gender?: string | null
          id?: string
          last_name: string
          middle_name?: string | null
          phone?: string | null
          profile_id?: string | null
          school_id: string
          status?: string
          student_number?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          admission_date?: string
          admission_number?: string
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          first_name?: string
          gender?: string | null
          id?: string
          last_name?: string
          middle_name?: string | null
          phone?: string | null
          profile_id?: string | null
          school_id?: string
          status?: string
          student_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          code: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          school_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          school_id: string
          status?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          school_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "subjects_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          notes: string | null
          payment_date: string
          payment_method: string | null
          period_end: string | null
          period_start: string | null
          recorded_by: string | null
          reference: string | null
          school_id: string
          school_subscription_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string | null
          period_end?: string | null
          period_start?: string | null
          recorded_by?: string | null
          reference?: string | null
          school_id: string
          school_subscription_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string | null
          period_end?: string | null
          period_start?: string | null
          recorded_by?: string | null
          reference?: string | null
          school_id?: string
          school_subscription_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_school_subscription_id_fkey"
            columns: ["school_subscription_id"]
            isOneToOne: false
            referencedRelation: "school_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          billing_cycle: string
          code: string | null
          created_at: string
          currency: string
          description: string | null
          features: string[]
          grace_period_days: number
          id: string
          is_active: boolean
          max_students: number | null
          max_teachers: number | null
          name: string
          price: number
          setup_fee: number
          trial_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string
          code?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          features?: string[]
          grace_period_days?: number
          id?: string
          is_active?: boolean
          max_students?: number | null
          max_teachers?: number | null
          name: string
          price?: number
          setup_fee?: number
          trial_days?: number
          updated_at?: string
        }
        Update: {
          billing_cycle?: string
          code?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          features?: string[]
          grace_period_days?: number
          id?: string
          is_active?: boolean
          max_students?: number | null
          max_teachers?: number | null
          name?: string
          price?: number
          setup_fee?: number
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      support_ticket_messages: {
        Row: {
          created_at: string
          id: string
          is_internal: boolean
          message: string
          sender_id: string
          sender_role: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_internal?: boolean
          message: string
          sender_id: string
          sender_role?: string
          ticket_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_internal?: boolean
          message?: string
          sender_id?: string
          sender_role?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_sender_profiles_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          category: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          description: string
          id: string
          last_response_at: string | null
          priority: string
          resolution_summary: string | null
          resolved_at: string | null
          school_id: string
          status: string
          subject: string
          ticket_number: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          last_response_at?: string | null
          priority?: string
          resolution_summary?: string | null
          resolved_at?: string | null
          school_id: string
          status?: string
          subject: string
          ticket_number?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          last_response_at?: string | null
          priority?: string
          resolution_summary?: string | null
          resolved_at?: string | null
          school_id?: string
          status?: string
          subject?: string
          ticket_number?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_created_by_profiles_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_assignments: {
        Row: {
          academic_year_id: string
          assignment_type: string
          class_id: string
          created_at: string
          id: string
          school_id: string
          status: string
          subject_id: string
          teacher_id: string
          term_id: string | null
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          assignment_type?: string
          class_id: string
          created_at?: string
          id?: string
          school_id: string
          status?: string
          subject_id: string
          teacher_id: string
          term_id?: string | null
        }
        Update: {
          academic_year_id?: string
          assignment_type?: string
          class_id?: string
          created_at?: string
          id?: string
          school_id?: string
          status?: string
          subject_id?: string
          teacher_id?: string
          term_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teacher_assignments_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_assignments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_assignments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_assignments_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_remarks: {
        Row: {
          academic_year_id: string
          class_id: string
          created_at: string
          id: string
          remark: string
          remark_type: string
          school_id: string
          student_id: string
          subject_id: string | null
          teacher_id: string
          term_id: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          class_id: string
          created_at?: string
          id?: string
          remark: string
          remark_type?: string
          school_id: string
          student_id: string
          subject_id?: string | null
          teacher_id: string
          term_id: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          academic_year_id?: string
          class_id?: string
          created_at?: string
          id?: string
          remark?: string
          remark_type?: string
          school_id?: string
          student_id?: string
          subject_id?: string | null
          teacher_id?: string
          term_id?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_remarks_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_remarks_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "terms"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          created_at: string
          email: string | null
          employment_status: string
          first_name: string
          hire_date: string | null
          id: string
          last_name: string
          phone: string | null
          profile_id: string | null
          school_id: string
          specialization: string | null
          staff_number: string | null
          status: string
          teacher_number: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          employment_status?: string
          first_name?: string
          hire_date?: string | null
          id?: string
          last_name?: string
          phone?: string | null
          profile_id?: string | null
          school_id: string
          specialization?: string | null
          staff_number?: string | null
          status?: string
          teacher_number?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          employment_status?: string
          first_name?: string
          hire_date?: string | null
          id?: string
          last_name?: string
          phone?: string | null
          profile_id?: string | null
          school_id?: string
          specialization?: string | null
          staff_number?: string | null
          status?: string
          teacher_number?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teachers_profiles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teachers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      terms: {
        Row: {
          academic_year_id: string
          created_at: string
          end_date: string | null
          ends_on: string
          id: string
          name: string
          school_id: string
          sequence_number: number
          start_date: string | null
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          academic_year_id: string
          created_at?: string
          end_date?: string | null
          ends_on: string
          id?: string
          name: string
          school_id: string
          sequence_number?: number
          start_date?: string | null
          starts_on: string
          status?: string
        }
        Update: {
          academic_year_id?: string
          created_at?: string
          end_date?: string | null
          ends_on?: string
          id?: string
          name?: string
          school_id?: string
          sequence_number?: number
          start_date?: string | null
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "terms_academic_year_id_fkey"
            columns: ["academic_year_id"]
            isOneToOne: false
            referencedRelation: "academic_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terms_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      user_school_roles: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          role: string
          school_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          role: string
          school_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          role?: string
          school_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_school_roles_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_school_roles_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      dispatch_dvl_reporting_events: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      has_school_access: {
        Args: { p_roles?: string[]; p_school_id: string }
        Returns: boolean
      }
      has_school_role: {
        Args: { p_roles: string[]; p_school_id: string }
        Returns: boolean
      }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      persist_term_results: {
        Args: {
          p_academic_year_id: string
          p_actor_id: string
          p_class_id: string
          p_report_card_subjects: Json
          p_report_cards: Json
          p_results: Json
          p_school_id: string
          p_term_id: string
        }
        Returns: Json
      }
      teacher_has_class_access: {
        Args: { p_class_id: string; p_school_id: string }
        Returns: boolean
      }
      user_can_view_student: {
        Args: { p_student_id: string }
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
  eschool: {
    Enums: {},
  },
} as const
