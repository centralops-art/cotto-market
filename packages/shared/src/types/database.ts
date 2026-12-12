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
    PostgrestVersion: "14.5"
  }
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
          created_by: string | null
          email: string
          full_name: string
          id: string
          is_active: boolean
          is_founder: boolean
          level: Database["public"]["Enums"]["admin_level"]
          profile_id: string | null
          region_ids: string[]
          updated_at: string
          zip_codes: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          full_name: string
          id?: string
          is_active?: boolean
          is_founder?: boolean
          level: Database["public"]["Enums"]["admin_level"]
          profile_id?: string | null
          region_ids?: string[]
          updated_at?: string
          zip_codes?: string[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          is_founder?: boolean
          level?: Database["public"]["Enums"]["admin_level"]
          profile_id?: string | null
          region_ids?: string[]
          updated_at?: string
          zip_codes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "admin_users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_work_items: {
        Row: {
          claimed_at: string
          claimed_by: string | null
          id: string
          item_id: string
          item_type: string
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          snapshot: NonNullable<Json>
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          claimed_by?: string | null
          id?: string
          item_id: string
          item_type: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot?: NonNullable<Json>
          vendor_id?: string | null
        }
        Update: {
          claimed_at?: string
          claimed_by?: string | null
          id?: string
          item_id?: string
          item_type?: string
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot?: NonNullable<Json>
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_work_items_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_work_items_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_work_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_profile_id: string | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          reason: string | null
          target_id: string | null
          target_table: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_profile_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cart_items: {
        Row: {
          cart_id: string
          created_at: string
          customization: NonNullable<Json>
          id: string
          menu_item_id: string
          quantity: number
          unit_price_cents: number
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          customization?: NonNullable<Json>
          id?: string
          menu_item_id: string
          quantity: number
          unit_price_cents: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          customization?: NonNullable<Json>
          id?: string
          menu_item_id?: string
          quantity?: number
          unit_price_cents?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          status: Database["public"]["Enums"]["cart_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          profile_id: string
          status?: Database["public"]["Enums"]["cart_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          status?: Database["public"]["Enums"]["cart_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          city: string
          created_at: string
          id: string
          instructions: string | null
          is_default: boolean
          label: string
          last_used_at: string | null
          lat: number
          line1: string
          line2: string | null
          lng: number
          profile_id: string
          state: string
          updated_at: string
          zip: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          id?: string
          instructions?: string | null
          is_default?: boolean
          label: string
          last_used_at?: string | null
          lat: number
          line1: string
          line2?: string | null
          lng: number
          profile_id?: string
          state: string
          updated_at?: string
          zip: string
        }
        Update: {
          city?: string
          created_at?: string
          id?: string
          instructions?: string | null
          is_default?: boolean
          label?: string
          last_used_at?: string | null
          lat?: number
          line1?: string
          line2?: string | null
          lng?: number
          profile_id?: string
          state?: string
          updated_at?: string
          zip?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_addresses_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_bundle_claims: {
        Row: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          delivered_at: string | null
          delivery_bundle_id: string
          delivery_payout_split_pct: number
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          id: string
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          cotto_delivery_fee_cents: number
          created_at?: string
          delivered_at?: string | null
          delivery_bundle_id: string
          delivery_payout_split_pct: number
          driver_display_name?: string | null
          driver_payout_cents: number
          driver_team_member_id?: string | null
          driver_vendor_id: string
          id?: string
          release_reason?: string | null
          released_at?: string | null
          stripe_transfer_id?: string | null
          stuck_notified_at?: string | null
          updated_at?: string
        }
        Update: {
          claimed_at?: string
          cotto_delivery_fee_cents?: number
          created_at?: string
          delivered_at?: string | null
          delivery_bundle_id?: string
          delivery_payout_split_pct?: number
          driver_display_name?: string | null
          driver_payout_cents?: number
          driver_team_member_id?: string | null
          driver_vendor_id?: string
          id?: string
          release_reason?: string | null
          released_at?: string | null
          stripe_transfer_id?: string | null
          stuck_notified_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_bundle_claims_delivery_bundle_id_fkey"
            columns: ["delivery_bundle_id"]
            isOneToOne: false
            referencedRelation: "delivery_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_bundle_claims_driver_team_member_id_fkey"
            columns: ["driver_team_member_id"]
            isOneToOne: false
            referencedRelation: "vendor_team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_bundle_claims_driver_vendor_id_fkey"
            columns: ["driver_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_bundles: {
        Row: {
          base_delivery_fee_cents: number
          cancelled_at: string | null
          cart_id: string | null
          charged_delivery_fee_cents: number | null
          created_at: string
          customer_profile_id: string
          delivered_at: string | null
          delivery_address: NonNullable<Json>
          delivery_cycle: number
          delivery_fee_cents: number
          delivery_instructions: string | null
          delivery_lat: number
          delivery_lng: number
          delivery_payment_intent_id: string | null
          delivery_window_at: string
          distance_fee_cents: number
          first_stop_direct_miles: number
          free_delivery_miles: number
          id: string
          max_bundle_route_miles: number
          per_mile_fee_cents: number
          pool_clock_started_at: string | null
          refunded_delivery_fee_cents: number
          region_id: string
          retail_delivery_fee_cents: number
          retail_delivery_fee_collected_at: string | null
          retail_delivery_fee_refunded_cents: number
          retail_delivery_fee_state: string | null
          route_miles: number
          status: Database["public"]["Enums"]["delivery_bundle_status"]
          stop_fee_cents: number
          stop_fees_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_delivery_fee_cents: number
          cancelled_at?: string | null
          cart_id?: string | null
          charged_delivery_fee_cents?: number | null
          created_at?: string
          customer_profile_id: string
          delivered_at?: string | null
          delivery_address: NonNullable<Json>
          delivery_cycle?: number
          delivery_fee_cents: number
          delivery_instructions?: string | null
          delivery_lat: number
          delivery_lng: number
          delivery_payment_intent_id?: string | null
          delivery_window_at: string
          distance_fee_cents: number
          first_stop_direct_miles: number
          free_delivery_miles: number
          id?: string
          max_bundle_route_miles: number
          per_mile_fee_cents: number
          pool_clock_started_at?: string | null
          refunded_delivery_fee_cents?: number
          region_id: string
          retail_delivery_fee_cents?: number
          retail_delivery_fee_collected_at?: string | null
          retail_delivery_fee_refunded_cents?: number
          retail_delivery_fee_state?: string | null
          route_miles: number
          status?: Database["public"]["Enums"]["delivery_bundle_status"]
          stop_fee_cents: number
          stop_fees_cents: number
          updated_at?: string
        }
        Update: {
          base_delivery_fee_cents?: number
          cancelled_at?: string | null
          cart_id?: string | null
          charged_delivery_fee_cents?: number | null
          created_at?: string
          customer_profile_id?: string
          delivered_at?: string | null
          delivery_address?: NonNullable<Json>
          delivery_cycle?: number
          delivery_fee_cents?: number
          delivery_instructions?: string | null
          delivery_lat?: number
          delivery_lng?: number
          delivery_payment_intent_id?: string | null
          delivery_window_at?: string
          distance_fee_cents?: number
          first_stop_direct_miles?: number
          free_delivery_miles?: number
          id?: string
          max_bundle_route_miles?: number
          per_mile_fee_cents?: number
          pool_clock_started_at?: string | null
          refunded_delivery_fee_cents?: number
          region_id?: string
          retail_delivery_fee_cents?: number
          retail_delivery_fee_collected_at?: string | null
          retail_delivery_fee_refunded_cents?: number
          retail_delivery_fee_state?: string | null
          route_miles?: number
          status?: Database["public"]["Enums"]["delivery_bundle_status"]
          stop_fee_cents?: number
          stop_fees_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_bundles_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_bundles_customer_profile_id_fkey"
            columns: ["customer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_bundles_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_bundles_retail_delivery_fee_state_fkey"
            columns: ["retail_delivery_fee_state"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["code"]
          },
        ]
      }
      delivery_claims: {
        Row: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          customer_rating: number | null
          customer_rating_comment: string | null
          delivered_at: string | null
          delivery_bundle_claim_id: string | null
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          en_route_to_customer_at: string | null
          en_route_to_pickup_at: string | null
          id: string
          picked_up_at: string | null
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
          vendor_suborder_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          cotto_delivery_fee_cents: number
          created_at?: string
          customer_rating?: number | null
          customer_rating_comment?: string | null
          delivered_at?: string | null
          delivery_bundle_claim_id?: string | null
          driver_display_name?: string | null
          driver_payout_cents: number
          driver_team_member_id?: string | null
          driver_vendor_id: string
          en_route_to_customer_at?: string | null
          en_route_to_pickup_at?: string | null
          id?: string
          picked_up_at?: string | null
          release_reason?: string | null
          released_at?: string | null
          stripe_transfer_id?: string | null
          stuck_notified_at?: string | null
          updated_at?: string
          vendor_suborder_id: string
        }
        Update: {
          claimed_at?: string
          cotto_delivery_fee_cents?: number
          created_at?: string
          customer_rating?: number | null
          customer_rating_comment?: string | null
          delivered_at?: string | null
          delivery_bundle_claim_id?: string | null
          driver_display_name?: string | null
          driver_payout_cents?: number
          driver_team_member_id?: string | null
          driver_vendor_id?: string
          en_route_to_customer_at?: string | null
          en_route_to_pickup_at?: string | null
          id?: string
          picked_up_at?: string | null
          release_reason?: string | null
          released_at?: string | null
          stripe_transfer_id?: string | null
          stuck_notified_at?: string | null
          updated_at?: string
          vendor_suborder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_claims_delivery_bundle_claim_id_fkey"
            columns: ["delivery_bundle_claim_id"]
            isOneToOne: false
            referencedRelation: "delivery_bundle_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_claims_driver_team_member_id_fkey"
            columns: ["driver_team_member_id"]
            isOneToOne: false
            referencedRelation: "vendor_team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_claims_driver_vendor_id_fkey"
            columns: ["driver_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_claims_vendor_suborder_id_fkey"
            columns: ["vendor_suborder_id"]
            isOneToOne: false
            referencedRelation: "vendor_suborders"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_dispatch_events: {
        Row: {
          event_type: Database["public"]["Enums"]["delivery_dispatch_event_type"]
          id: string
          occurred_at: string
          payload: NonNullable<Json>
          vendor_suborder_id: string
        }
        ComputedFields: never
        Insert: {
          event_type: Database["public"]["Enums"]["delivery_dispatch_event_type"]
          id?: string
          occurred_at?: string
          payload?: NonNullable<Json>
          vendor_suborder_id: string
        }
        Update: {
          event_type?: Database["public"]["Enums"]["delivery_dispatch_event_type"]
          id?: string
          occurred_at?: string
          payload?: NonNullable<Json>
          vendor_suborder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_dispatch_events_vendor_suborder_id_fkey"
            columns: ["vendor_suborder_id"]
            isOneToOne: false
            referencedRelation: "vendor_suborders"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_job_alerts: {
        Row: {
          created_at: string
          delivery_cycle: number
          job_id: string
          job_kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_cycle: number
          job_id: string
          job_kind: string
        }
        Update: {
          created_at?: string
          delivery_cycle?: number
          job_id?: string
          job_kind?: string
        }
        Relationships: []
      }
      favorites: {
        Row: {
          created_at: string
          id: string
          menu_item_id: string | null
          profile_id: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          menu_item_id?: string | null
          profile_id: string
          vendor_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          menu_item_id?: string | null
          profile_id?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "favorites_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          allergens: string[]
          allow_special_instructions: boolean
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          image_urls: string[]
          ingredients: string | null
          is_available: boolean
          is_sold_out: boolean
          menu_category_id: string | null
          name: string
          option_groups: NonNullable<Json>
          price_cents: number
          search_tsv: unknown
          sort_order: number
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          allergens?: string[]
          allow_special_instructions?: boolean
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          image_urls?: string[]
          ingredients?: string | null
          is_available?: boolean
          is_sold_out?: boolean
          menu_category_id?: string | null
          name: string
          option_groups?: NonNullable<Json>
          price_cents: number
          search_tsv?: never
          sort_order?: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          allergens?: string[]
          allow_special_instructions?: boolean
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          image_urls?: string[]
          ingredients?: string | null
          is_available?: boolean
          is_sold_out?: boolean
          menu_category_id?: string | null
          name?: string
          option_groups?: NonNullable<Json>
          price_cents?: number
          search_tsv?: never
          sort_order?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_menu_category_id_fkey"
            columns: ["menu_category_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          created_at: string
          from_profile_id: string
          id: string
          read_at: string | null
          to_profile_id: string
          vendor_suborder_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_profile_id: string
          id?: string
          read_at?: string | null
          to_profile_id: string
          vendor_suborder_id: string
        }
        Update: {
          body?: string
          created_at?: string
          from_profile_id?: string
          id?: string
          read_at?: string | null
          to_profile_id?: string
          vendor_suborder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_from_profile_id_fkey"
            columns: ["from_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_to_profile_id_fkey"
            columns: ["to_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_vendor_suborder_id_fkey"
            columns: ["vendor_suborder_id"]
            isOneToOne: false
            referencedRelation: "vendor_suborders"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_settings: {
        Row: {
          delivery_jobs: string
          messages: string
          order_updates: string
          profile_id: string
          sound: string
          updated_at: string
          waitlist: string
        }
        ComputedFields: never
        Insert: {
          delivery_jobs?: string
          messages?: string
          order_updates?: string
          profile_id?: string
          sound?: string
          updated_at?: string
          waitlist?: string
        }
        Update: {
          delivery_jobs?: string
          messages?: string
          order_updates?: string
          profile_id?: string
          sound?: string
          updated_at?: string
          waitlist?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_settings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          customization: NonNullable<Json>
          id: string
          menu_item_id: string | null
          name_snapshot: string
          quantity: number
          unit_price_cents: number
          vendor_suborder_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customization?: NonNullable<Json>
          id?: string
          menu_item_id?: string | null
          name_snapshot: string
          quantity: number
          unit_price_cents: number
          vendor_suborder_id: string
        }
        Update: {
          created_at?: string
          customization?: NonNullable<Json>
          id?: string
          menu_item_id?: string | null
          name_snapshot?: string
          quantity?: number
          unit_price_cents?: number
          vendor_suborder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_vendor_suborder_id_fkey"
            columns: ["vendor_suborder_id"]
            isOneToOne: false
            referencedRelation: "vendor_suborders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cart_id: string | null
          created_at: string
          currency: string
          customer_profile_id: string
          delivery_fee_cents: number
          id: string
          payment_intent_id: string | null
          platform_fee_cents: number
          region_id: string
          status: Database["public"]["Enums"]["order_payment_status"]
          subtotal_cents: number
          tax_cents: number
          total_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cart_id?: string | null
          created_at?: string
          currency?: string
          customer_profile_id: string
          delivery_fee_cents?: number
          id?: string
          payment_intent_id?: string | null
          platform_fee_cents?: number
          region_id: string
          status?: Database["public"]["Enums"]["order_payment_status"]
          subtotal_cents: number
          tax_cents?: number
          total_cents: number
          updated_at?: string
        }
        Update: {
          cart_id?: string | null
          created_at?: string
          currency?: string
          customer_profile_id?: string
          delivery_fee_cents?: number
          id?: string
          payment_intent_id?: string | null
          platform_fee_cents?: number
          region_id?: string
          status?: Database["public"]["Enums"]["order_payment_status"]
          subtotal_cents?: number
          tax_cents?: number
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_profile_id_fkey"
            columns: ["customer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_verifications: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          phone: string
          profile_id: string
          purpose: string
          team_member_id: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          profile_id: string
          purpose: string
          team_member_id?: string | null
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          profile_id?: string
          purpose?: string
          team_member_id?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "phone_verifications_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "phone_verifications_team_member_id_fkey"
            columns: ["team_member_id"]
            isOneToOne: false
            referencedRelation: "vendor_team_members"
            referencedColumns: ["id"]
          },
        ]
      }
      processed_stripe_events: {
        Row: {
          event_id: string
          event_type: string
          processed_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          processed_at?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          processed_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          allergen_preferences: string[]
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          phone_verification_exempt: boolean
          phone_verified_at: string | null
          role: Database["public"]["Enums"]["user_role"]
          sms_opt_in: boolean
          status: Database["public"]["Enums"]["profile_status"]
          stripe_customer_id: string | null
          suspended_reason: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          allergen_preferences?: string[]
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          phone?: string | null
          phone_verification_exempt?: boolean
          phone_verified_at?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          sms_opt_in?: boolean
          status?: Database["public"]["Enums"]["profile_status"]
          stripe_customer_id?: string | null
          suspended_reason?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          allergen_preferences?: string[]
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          phone_verification_exempt?: boolean
          phone_verified_at?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          sms_opt_in?: boolean
          status?: Database["public"]["Enums"]["profile_status"]
          stripe_customer_id?: string | null
          suspended_reason?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          last_seen_at: string
          platform: string
          profile_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform: string
          profile_id: string
          token: string
        }
        Update: {
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          profile_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      regions: {
        Row: {
          base_delivery_fee_cents: number
          claim_window_t1_minutes: number
          claim_window_t2_minutes: number
          claim_window_t3_minutes: number
          created_at: string
          delivery_conflict_rule: Database["public"]["Enums"]["delivery_conflict_rule"]
          delivery_payout_split_pct: number
          dispatch_contact_name: string | null
          dispatch_emails: string[]
          dispatch_phone: string | null
          free_delivery_miles: number
          health_regs_url: string | null
          id: string
          is_active: boolean
          max_bundle_route_miles: number
          name: string
          per_mile_fee_cents: number
          slug: string
          state: string
          stop_fee_cents: number
          time_zone: string
          updated_at: string
          zip_codes: string[]
        }
        ComputedFields: never
        Insert: {
          base_delivery_fee_cents?: number
          claim_window_t1_minutes?: number
          claim_window_t2_minutes?: number
          claim_window_t3_minutes?: number
          created_at?: string
          delivery_conflict_rule?: Database["public"]["Enums"]["delivery_conflict_rule"]
          delivery_payout_split_pct?: number
          dispatch_contact_name?: string | null
          dispatch_emails?: string[]
          dispatch_phone?: string | null
          free_delivery_miles?: number
          health_regs_url?: string | null
          id?: string
          is_active?: boolean
          max_bundle_route_miles?: number
          name: string
          per_mile_fee_cents?: number
          slug: string
          state: string
          stop_fee_cents?: number
          time_zone: string
          updated_at?: string
          zip_codes?: string[]
        }
        Update: {
          base_delivery_fee_cents?: number
          claim_window_t1_minutes?: number
          claim_window_t2_minutes?: number
          claim_window_t3_minutes?: number
          created_at?: string
          delivery_conflict_rule?: Database["public"]["Enums"]["delivery_conflict_rule"]
          delivery_payout_split_pct?: number
          dispatch_contact_name?: string | null
          dispatch_emails?: string[]
          dispatch_phone?: string | null
          free_delivery_miles?: number
          health_regs_url?: string | null
          id?: string
          is_active?: boolean
          max_bundle_route_miles?: number
          name?: string
          per_mile_fee_cents?: number
          slug?: string
          state?: string
          stop_fee_cents?: number
          time_zone?: string
          updated_at?: string
          zip_codes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "regions_state_fkey"
            columns: ["state"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["code"]
          },
        ]
      }
      review_items: {
        Row: {
          body: string | null
          created_at: string
          id: string
          menu_item_id: string
          rating: number
          review_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          menu_item_id: string
          rating: number
          review_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          menu_item_id?: string
          rating?: number
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_items_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      review_kitchen_flags: {
        Row: {
          created_at: string
          reason: string | null
          resolved_at: string | null
          review_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          reason?: string | null
          resolved_at?: string | null
          review_id: string
        }
        Update: {
          created_at?: string
          reason?: string | null
          resolved_at?: string | null
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_kitchen_flags_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: true
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          body: string | null
          created_at: string
          customer_profile_id: string
          flagged_reason: string | null
          id: string
          image_url: string | null
          is_flagged: boolean
          rating_overall: number
          updated_at: string
          vendor_id: string
          vendor_suborder_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          customer_profile_id: string
          flagged_reason?: string | null
          id?: string
          image_url?: string | null
          is_flagged?: boolean
          rating_overall: number
          updated_at?: string
          vendor_id: string
          vendor_suborder_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          customer_profile_id?: string
          flagged_reason?: string | null
          id?: string
          image_url?: string | null
          is_flagged?: boolean
          rating_overall?: number
          updated_at?: string
          vendor_id?: string
          vendor_suborder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_customer_profile_id_fkey"
            columns: ["customer_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_vendor_suborder_id_fkey"
            columns: ["vendor_suborder_id"]
            isOneToOne: false
            referencedRelation: "vendor_suborders"
            referencedColumns: ["id"]
          },
        ]
      }
      states: {
        Row: {
          admin_notes: string | null
          code: string
          created_at: string
          delivery_fee_taxed: boolean
          is_open: boolean
          name: string
          rdf_cents: number
          rdf_effective_from: string | null
          rdf_exempt_rule: string
          rdf_min_order_cents: number
          tax_id_example: string | null
          tax_id_label: string
          tax_id_pattern: string | null
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          code: string
          created_at?: string
          delivery_fee_taxed?: boolean
          is_open?: boolean
          name: string
          rdf_cents?: number
          rdf_effective_from?: string | null
          rdf_exempt_rule?: string
          rdf_min_order_cents?: number
          tax_id_example?: string | null
          tax_id_label: string
          tax_id_pattern?: string | null
          time_zone: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          code?: string
          created_at?: string
          delivery_fee_taxed?: boolean
          is_open?: boolean
          name?: string
          rdf_cents?: number
          rdf_effective_from?: string | null
          rdf_exempt_rule?: string
          rdf_min_order_cents?: number
          tax_id_example?: string | null
          tax_id_label?: string
          tax_id_pattern?: string | null
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          admin_allow_list: string[]
          cottage_food_disclaimer_md: string
          created_at: string
          default_platform_fee_pct: number
          delivery_partner_agreement_md: string
          free_trial_default_days: number
          id: number
          support_email: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_allow_list?: string[]
          cottage_food_disclaimer_md?: string
          created_at?: string
          default_platform_fee_pct?: number
          delivery_partner_agreement_md?: string
          free_trial_default_days?: number
          id?: number
          support_email?: string
          updated_at?: string
        }
        Update: {
          admin_allow_list?: string[]
          cottage_food_disclaimer_md?: string
          created_at?: string
          default_platform_fee_pct?: number
          delivery_partner_agreement_md?: string
          free_trial_default_days?: number
          id?: number
          support_email?: string
          updated_at?: string
        }
        Relationships: []
      }
      team_member_phones: {
        Row: {
          phone: string
          team_member_id: string
          updated_at: string
          vendor_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          phone: string
          team_member_id: string
          updated_at?: string
          vendor_id: string
          verified_at: string
        }
        Update: {
          phone?: string
          team_member_id?: string
          updated_at?: string
          vendor_id?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_member_phones_team_member_id_fkey"
            columns: ["team_member_id"]
            isOneToOne: true
            referencedRelation: "vendor_team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_member_phones_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_delivery_profiles: {
        Row: {
          availability: NonNullable<Json>
          created_at: string
          default_radius_miles: number | null
          delivery_agreement_accepted_at: string | null
          drivers_license_back_url: string | null
          drivers_license_expires_on: string | null
          drivers_license_expiry_warned_at: string | null
          drivers_license_front_url: string | null
          id: string
          insurance_attested_at: string | null
          on_duty: boolean
          rejected_reason: string | null
          status: Database["public"]["Enums"]["delivery_profile_status"]
          updated_at: string
          vehicle_type: Database["public"]["Enums"]["vehicle_type"] | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          availability?: NonNullable<Json>
          created_at?: string
          default_radius_miles?: number | null
          delivery_agreement_accepted_at?: string | null
          drivers_license_back_url?: string | null
          drivers_license_expires_on?: string | null
          drivers_license_expiry_warned_at?: string | null
          drivers_license_front_url?: string | null
          id?: string
          insurance_attested_at?: string | null
          on_duty?: boolean
          rejected_reason?: string | null
          status?: Database["public"]["Enums"]["delivery_profile_status"]
          updated_at?: string
          vehicle_type?: Database["public"]["Enums"]["vehicle_type"] | null
          vendor_id: string
        }
        Update: {
          availability?: NonNullable<Json>
          created_at?: string
          default_radius_miles?: number | null
          delivery_agreement_accepted_at?: string | null
          drivers_license_back_url?: string | null
          drivers_license_expires_on?: string | null
          drivers_license_expiry_warned_at?: string | null
          drivers_license_front_url?: string | null
          id?: string
          insurance_attested_at?: string | null
          on_duty?: boolean
          rejected_reason?: string | null
          status?: Database["public"]["Enums"]["delivery_profile_status"]
          updated_at?: string
          vehicle_type?: Database["public"]["Enums"]["vehicle_type"] | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_delivery_profiles_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_suborders: {
        Row: {
          bundle_stop_index: number | null
          charge_model: string
          created_at: string
          delivery_address: Json | null
          delivery_bundle_id: string | null
          delivery_cycle: number
          delivery_fee_cents: number
          delivery_instructions: string | null
          delivery_lat: number | null
          delivery_lng: number | null
          delivery_payment_intent_id: string | null
          delivery_window_at: string | null
          fulfillment: Database["public"]["Enums"]["fulfillment_type"]
          id: string
          mapbox_eta_minutes: number | null
          order_id: string
          pickup_at: string | null
          platform_fee_cents: number
          ready_at: string | null
          retail_delivery_fee_cents: number
          retail_delivery_fee_collected_at: string | null
          retail_delivery_fee_refunded_cents: number
          retail_delivery_fee_state: string | null
          status: Database["public"]["Enums"]["suborder_status"]
          stripe_account_id: string | null
          stripe_application_fee_id: string | null
          stripe_payment_intent_id: string | null
          stripe_tax_calculation_id: string | null
          stripe_tax_reversal_id: string | null
          stripe_tax_transaction_id: string | null
          stripe_transfer_id: string | null
          stripe_transfer_reversal_id: string | null
          subtotal_cents: number
          tax_cents: number
          updated_at: string
          vendor_id: string
          vendor_payout_cents: number
        }
        ComputedFields: never
        Insert: {
          bundle_stop_index?: number | null
          charge_model?: string
          created_at?: string
          delivery_address?: Json | null
          delivery_bundle_id?: string | null
          delivery_cycle?: number
          delivery_fee_cents?: number
          delivery_instructions?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_payment_intent_id?: string | null
          delivery_window_at?: string | null
          fulfillment: Database["public"]["Enums"]["fulfillment_type"]
          id?: string
          mapbox_eta_minutes?: number | null
          order_id: string
          pickup_at?: string | null
          platform_fee_cents?: number
          ready_at?: string | null
          retail_delivery_fee_cents?: number
          retail_delivery_fee_collected_at?: string | null
          retail_delivery_fee_refunded_cents?: number
          retail_delivery_fee_state?: string | null
          status?: Database["public"]["Enums"]["suborder_status"]
          stripe_account_id?: string | null
          stripe_application_fee_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_tax_calculation_id?: string | null
          stripe_tax_reversal_id?: string | null
          stripe_tax_transaction_id?: string | null
          stripe_transfer_id?: string | null
          stripe_transfer_reversal_id?: string | null
          subtotal_cents: number
          tax_cents?: number
          updated_at?: string
          vendor_id: string
          vendor_payout_cents?: number
        }
        Update: {
          bundle_stop_index?: number | null
          charge_model?: string
          created_at?: string
          delivery_address?: Json | null
          delivery_bundle_id?: string | null
          delivery_cycle?: number
          delivery_fee_cents?: number
          delivery_instructions?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_payment_intent_id?: string | null
          delivery_window_at?: string | null
          fulfillment?: Database["public"]["Enums"]["fulfillment_type"]
          id?: string
          mapbox_eta_minutes?: number | null
          order_id?: string
          pickup_at?: string | null
          platform_fee_cents?: number
          ready_at?: string | null
          retail_delivery_fee_cents?: number
          retail_delivery_fee_collected_at?: string | null
          retail_delivery_fee_refunded_cents?: number
          retail_delivery_fee_state?: string | null
          status?: Database["public"]["Enums"]["suborder_status"]
          stripe_account_id?: string | null
          stripe_application_fee_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_tax_calculation_id?: string | null
          stripe_tax_reversal_id?: string | null
          stripe_tax_transaction_id?: string | null
          stripe_transfer_id?: string | null
          stripe_transfer_reversal_id?: string | null
          subtotal_cents?: number
          tax_cents?: number
          updated_at?: string
          vendor_id?: string
          vendor_payout_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "vendor_suborders_delivery_bundle_id_fkey"
            columns: ["delivery_bundle_id"]
            isOneToOne: false
            referencedRelation: "delivery_bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_suborders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_suborders_retail_delivery_fee_state_fkey"
            columns: ["retail_delivery_fee_state"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "vendor_suborders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_team_drivers: {
        Row: {
          created_at: string
          delivery_agreement_accepted_at: string
          drivers_license_back_url: string
          drivers_license_expires_on: string
          drivers_license_expiry_warned_at: string | null
          drivers_license_front_url: string
          id: string
          insurance_attested_at: string
          rejected_reason: string | null
          status: Database["public"]["Enums"]["team_driver_status"]
          suspended_reason: string | null
          team_member_id: string
          updated_at: string
          vehicle_type: Database["public"]["Enums"]["vehicle_type"]
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_agreement_accepted_at: string
          drivers_license_back_url: string
          drivers_license_expires_on: string
          drivers_license_expiry_warned_at?: string | null
          drivers_license_front_url: string
          id?: string
          insurance_attested_at: string
          rejected_reason?: string | null
          status?: Database["public"]["Enums"]["team_driver_status"]
          suspended_reason?: string | null
          team_member_id: string
          updated_at?: string
          vehicle_type: Database["public"]["Enums"]["vehicle_type"]
          vendor_id: string
        }
        Update: {
          created_at?: string
          delivery_agreement_accepted_at?: string
          drivers_license_back_url?: string
          drivers_license_expires_on?: string
          drivers_license_expiry_warned_at?: string | null
          drivers_license_front_url?: string
          id?: string
          insurance_attested_at?: string
          rejected_reason?: string | null
          status?: Database["public"]["Enums"]["team_driver_status"]
          suspended_reason?: string | null
          team_member_id?: string
          updated_at?: string
          vehicle_type?: Database["public"]["Enums"]["vehicle_type"]
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_team_drivers_team_member_id_fkey"
            columns: ["team_member_id"]
            isOneToOne: true
            referencedRelation: "vendor_team_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_team_drivers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_team_members: {
        Row: {
          bio: string | null
          created_at: string
          display_name: string
          id: string
          photo_url: string | null
          profile_id: string | null
          role_title: string | null
          sort_order: number
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          created_at?: string
          display_name: string
          id?: string
          photo_url?: string | null
          profile_id?: string | null
          role_title?: string | null
          sort_order?: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          bio?: string | null
          created_at?: string
          display_name?: string
          id?: string
          photo_url?: string | null
          profile_id?: string | null
          role_title?: string | null
          sort_order?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_team_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_team_members_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          cfpm_cert_expires_on: string | null
          cfpm_cert_url: string | null
          cfpm_expiry_warned_at: string | null
          city: string | null
          cottage_food_acknowledged_at: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          email: string | null
          food_tags: string[]
          free_trial_ends_at: string | null
          header_image_url: string | null
          hours: NonNullable<Json>
          id: string
          il_tax_account_id: string | null
          lat: number | null
          layout_style: Database["public"]["Enums"]["layout_style"]
          lng: number | null
          owner_profile_id: string
          phone: string | null
          platform_fee_pct: number | null
          preorder_hours: NonNullable<Json>
          published_at: string | null
          region_id: string | null
          rejected_reason: string | null
          search_tsv: unknown
          show_address: boolean | null
          slug: string
          sms_opt_in: boolean
          social_links: NonNullable<Json>
          state: string | null
          status: Database["public"]["Enums"]["vendor_status"]
          storefront_name: string
          stripe_account_id: string | null
          stripe_account_model: string | null
          stripe_charges_enabled: boolean
          stripe_tax_ready_at: string | null
          stripe_tax_registration_id: string | null
          suspended_reason: string | null
          tagline: string | null
          theme_palette: NonNullable<Json>
          updated_at: string
          vendor_types: string[]
          website: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          cfpm_cert_expires_on?: string | null
          cfpm_cert_url?: string | null
          cfpm_expiry_warned_at?: string | null
          city?: string | null
          cottage_food_acknowledged_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          email?: string | null
          food_tags?: string[]
          free_trial_ends_at?: string | null
          header_image_url?: string | null
          hours?: NonNullable<Json>
          id?: string
          il_tax_account_id?: string | null
          lat?: number | null
          layout_style?: Database["public"]["Enums"]["layout_style"]
          lng?: number | null
          owner_profile_id: string
          phone?: string | null
          platform_fee_pct?: number | null
          preorder_hours?: NonNullable<Json>
          published_at?: string | null
          region_id?: string | null
          rejected_reason?: string | null
          search_tsv?: never
          show_address?: boolean | null
          slug: string
          sms_opt_in?: boolean
          social_links?: NonNullable<Json>
          state?: string | null
          status?: Database["public"]["Enums"]["vendor_status"]
          storefront_name: string
          stripe_account_id?: string | null
          stripe_account_model?: string | null
          stripe_charges_enabled?: boolean
          stripe_tax_ready_at?: string | null
          stripe_tax_registration_id?: string | null
          suspended_reason?: string | null
          tagline?: string | null
          theme_palette?: NonNullable<Json>
          updated_at?: string
          vendor_types?: string[]
          website?: string | null
          zip?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          cfpm_cert_expires_on?: string | null
          cfpm_cert_url?: string | null
          cfpm_expiry_warned_at?: string | null
          city?: string | null
          cottage_food_acknowledged_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          email?: string | null
          food_tags?: string[]
          free_trial_ends_at?: string | null
          header_image_url?: string | null
          hours?: NonNullable<Json>
          id?: string
          il_tax_account_id?: string | null
          lat?: number | null
          layout_style?: Database["public"]["Enums"]["layout_style"]
          lng?: number | null
          owner_profile_id?: string
          phone?: string | null
          platform_fee_pct?: number | null
          preorder_hours?: NonNullable<Json>
          published_at?: string | null
          region_id?: string | null
          rejected_reason?: string | null
          search_tsv?: never
          show_address?: boolean | null
          slug?: string
          sms_opt_in?: boolean
          social_links?: NonNullable<Json>
          state?: string | null
          status?: Database["public"]["Enums"]["vendor_status"]
          storefront_name?: string
          stripe_account_id?: string | null
          stripe_account_model?: string | null
          stripe_charges_enabled?: boolean
          stripe_tax_ready_at?: string | null
          stripe_tax_registration_id?: string | null
          suspended_reason?: string | null
          tagline?: string | null
          theme_palette?: NonNullable<Json>
          updated_at?: string
          vendor_types?: string[]
          website?: string | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_region_id_fkey"
            columns: ["region_id"]
            isOneToOne: false
            referencedRelation: "regions"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_entries: {
        Row: {
          created_at: string
          id: string
          menu_item_id: string
          notified_at: string | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          menu_item_id: string
          notified_at?: string | null
          profile_id: string
        }
        Update: {
          created_at?: string
          id?: string
          menu_item_id?: string
          notified_at?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_entries_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlist_entries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_region_for_zip: { Args: { p_zip: string }; Returns: string }
      admin_can_take_over: {
        Args: { p_admin_id: string; p_holder_id: string; p_vendor_id: string }
        Returns: boolean
      }
      admin_claim_item: {
        Args: { p_admin_id: string; p_item_id: string; p_item_type: string }
        Returns: undefined
      }
      admin_level_rank: {
        Args: { p_level: Database["public"]["Enums"]["admin_level"] }
        Returns: number
      }
      admin_order_fully_in_scope: {
        Args: { p_admin_id: string; p_order_id: string }
        Returns: boolean
      }
      admin_release_item: {
        Args: { p_admin_id: string; p_item_id: string; p_item_type: string }
        Returns: undefined
      }
      admin_require_claim: {
        Args: { p_admin_id: string; p_item_id: string; p_item_type: string }
        Returns: {
          claimed_at: string
          claimed_by: string | null
          id: string
          item_id: string
          item_type: string
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          snapshot: NonNullable<Json>
          vendor_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "admin_work_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_resolve_application: {
        Args: {
          p_admin_id: string
          p_approve: boolean
          p_item_id: string
          p_item_type: string
          p_reason?: string
        }
        Returns: undefined
      }
      admin_resolve_review: {
        Args: { p_action: string; p_admin_id: string; p_review_id: string }
        Returns: string
      }
      admin_retail_delivery_fee_report: {
        Args: { p_from: string; p_to: string }
        Returns: {
          collected_cents: number
          deliveries: number
          month: string
          net_cents: number
          refunded_cents: number
          state: string
          state_name: string
        }[]
      }
      admin_scoped_orders: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          cart_id: string | null
          created_at: string
          currency: string
          customer_profile_id: string
          delivery_fee_cents: number
          id: string
          payment_intent_id: string | null
          platform_fee_cents: number
          region_id: string
          status: Database["public"]["Enums"]["order_payment_status"]
          subtotal_cents: number
          tax_cents: number
          total_cents: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_profiles: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          allergen_preferences: string[]
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          phone: string | null
          phone_verification_exempt: boolean
          phone_verified_at: string | null
          role: Database["public"]["Enums"]["user_role"]
          sms_opt_in: boolean
          status: Database["public"]["Enums"]["profile_status"]
          stripe_customer_id: string | null
          suspended_reason: string | null
          updated_at: string
          username: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_regions: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          base_delivery_fee_cents: number
          claim_window_t1_minutes: number
          claim_window_t2_minutes: number
          claim_window_t3_minutes: number
          created_at: string
          delivery_conflict_rule: Database["public"]["Enums"]["delivery_conflict_rule"]
          delivery_payout_split_pct: number
          dispatch_contact_name: string | null
          dispatch_emails: string[]
          dispatch_phone: string | null
          free_delivery_miles: number
          health_regs_url: string | null
          id: string
          is_active: boolean
          max_bundle_route_miles: number
          name: string
          per_mile_fee_cents: number
          slug: string
          state: string
          stop_fee_cents: number
          time_zone: string
          updated_at: string
          zip_codes: string[]
        }[]
        SetofOptions: {
          from: "*"
          to: "regions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_reviews: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          body: string | null
          created_at: string
          customer_profile_id: string
          flagged_reason: string | null
          id: string
          image_url: string | null
          is_flagged: boolean
          rating_overall: number
          updated_at: string
          vendor_id: string
          vendor_suborder_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "reviews"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_suborders: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          bundle_stop_index: number | null
          charge_model: string
          created_at: string
          delivery_address: Json | null
          delivery_bundle_id: string | null
          delivery_cycle: number
          delivery_fee_cents: number
          delivery_instructions: string | null
          delivery_lat: number | null
          delivery_lng: number | null
          delivery_payment_intent_id: string | null
          delivery_window_at: string | null
          fulfillment: Database["public"]["Enums"]["fulfillment_type"]
          id: string
          mapbox_eta_minutes: number | null
          order_id: string
          pickup_at: string | null
          platform_fee_cents: number
          ready_at: string | null
          retail_delivery_fee_cents: number
          retail_delivery_fee_collected_at: string | null
          retail_delivery_fee_refunded_cents: number
          retail_delivery_fee_state: string | null
          status: Database["public"]["Enums"]["suborder_status"]
          stripe_account_id: string | null
          stripe_application_fee_id: string | null
          stripe_payment_intent_id: string | null
          stripe_tax_calculation_id: string | null
          stripe_tax_reversal_id: string | null
          stripe_tax_transaction_id: string | null
          stripe_transfer_id: string | null
          stripe_transfer_reversal_id: string | null
          subtotal_cents: number
          tax_cents: number
          updated_at: string
          vendor_id: string
          vendor_payout_cents: number
        }[]
        SetofOptions: {
          from: "*"
          to: "vendor_suborders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_vendors: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          address_line1: string | null
          address_line2: string | null
          cfpm_cert_expires_on: string | null
          cfpm_cert_url: string | null
          cfpm_expiry_warned_at: string | null
          city: string | null
          cottage_food_acknowledged_at: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          email: string | null
          food_tags: string[]
          free_trial_ends_at: string | null
          header_image_url: string | null
          hours: NonNullable<Json>
          id: string
          il_tax_account_id: string | null
          lat: number | null
          layout_style: Database["public"]["Enums"]["layout_style"]
          lng: number | null
          owner_profile_id: string
          phone: string | null
          platform_fee_pct: number | null
          preorder_hours: NonNullable<Json>
          published_at: string | null
          region_id: string | null
          rejected_reason: string | null
          search_tsv: unknown
          show_address: boolean | null
          slug: string
          sms_opt_in: boolean
          social_links: NonNullable<Json>
          state: string | null
          status: Database["public"]["Enums"]["vendor_status"]
          storefront_name: string
          stripe_account_id: string | null
          stripe_account_model: string | null
          stripe_charges_enabled: boolean
          stripe_tax_ready_at: string | null
          stripe_tax_registration_id: string | null
          suspended_reason: string | null
          tagline: string | null
          theme_palette: NonNullable<Json>
          updated_at: string
          vendor_types: string[]
          website: string | null
          zip: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "vendors"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_scoped_work_items: {
        Args: { p_admin_id: string; p_region_id?: string }
        Returns: {
          claimed_at: string
          claimed_by: string | null
          id: string
          item_id: string
          item_type: string
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          snapshot: NonNullable<Json>
          vendor_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "admin_work_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_sees_everything: {
        Args: { p_admin_id: string; p_region_id: string }
        Returns: boolean
      }
      admin_set_region_zip_codes: {
        Args: { p_region_id: string; p_zip_codes: string[] }
        Returns: undefined
      }
      admin_work_item_target: {
        Args: { p_admin_id: string; p_item_id: string; p_item_type: string }
        Returns: Record<string, unknown>
      }
      alert_delivery_job_bundle: {
        Args: { p_bundle_id: string }
        Returns: undefined
      }
      alert_delivery_job_suborder: {
        Args: { p_suborder_id: string }
        Returns: undefined
      }
      approved_team_driver_name: {
        Args: { p_team_member_id: string; p_vendor_id: string }
        Returns: string
      }
      can_view_pool_bundle: { Args: { b_id: string }; Returns: boolean }
      can_view_pool_suborder: { Args: { so_id: string }; Returns: boolean }
      cart_map_kitchens: {
        Args: { p_cart_id: string }
        Returns: {
          exact: boolean
          lat: number
          lng: number
          storefront_name: string
          vendor_id: string
        }[]
      }
      claim_delivery: {
        Args: { delivering_member_id?: string; so_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          customer_rating: number | null
          customer_rating_comment: string | null
          delivered_at: string | null
          delivery_bundle_claim_id: string | null
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          en_route_to_customer_at: string | null
          en_route_to_pickup_at: string | null
          id: string
          picked_up_at: string | null
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
          vendor_suborder_id: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_delivery_bundle: {
        Args: { delivering_member_id?: string; p_bundle_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          delivered_at: string | null
          delivery_bundle_id: string
          delivery_payout_split_pct: number
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          id: string
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_bundle_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      food_tag_candidates: { Args: { p_tag: string }; Returns: string[] }
      food_tag_is_blocked: { Args: { p_tag: string }; Returns: boolean }
      food_tag_normalize: { Args: { p_tag: string }; Returns: string }
      food_tag_problem: { Args: { p_tag: string }; Returns: string }
      food_tags_search_text: { Args: { p_tags: string[] }; Returns: string }
      is_active_driver_for_suborder: {
        Args: { so_id: string }
        Returns: boolean
      }
      is_customer_of_bundle: { Args: { b_id: string }; Returns: boolean }
      is_customer_of_order: {
        Args: { target_order_id: string }
        Returns: boolean
      }
      is_driver_of_bundle: { Args: { b_id: string }; Returns: boolean }
      is_ops_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_order_paid: { Args: { target_order_id: string }; Returns: boolean }
      is_valid_message_recipient: {
        Args: {
          recipient_profile_id: string
          sender_profile_id: string
          so_id: string
        }
        Returns: boolean
      }
      is_valid_time_zone: { Args: { p_tz: string }; Returns: boolean }
      menu_option_groups_problem: { Args: { groups: Json }; Returns: string }
      menu_option_int: { Args: { v: Json }; Returns: number }
      menu_option_trim: { Args: { t: string }; Returns: string }
      my_kitchen_stats: {
        Args: { p_bucket?: string; p_days?: number }
        Returns: Json
      }
      my_vendor: {
        Args: Record<PropertyKey, never>
        Returns: {
          address_line1: string | null
          address_line2: string | null
          cfpm_cert_expires_on: string | null
          cfpm_cert_url: string | null
          cfpm_expiry_warned_at: string | null
          city: string | null
          cottage_food_acknowledged_at: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          email: string | null
          food_tags: string[]
          free_trial_ends_at: string | null
          header_image_url: string | null
          hours: NonNullable<Json>
          id: string
          il_tax_account_id: string | null
          lat: number | null
          layout_style: Database["public"]["Enums"]["layout_style"]
          lng: number | null
          owner_profile_id: string
          phone: string | null
          platform_fee_pct: number | null
          preorder_hours: NonNullable<Json>
          published_at: string | null
          region_id: string | null
          rejected_reason: string | null
          search_tsv: unknown
          show_address: boolean | null
          slug: string
          sms_opt_in: boolean
          social_links: NonNullable<Json>
          state: string | null
          status: Database["public"]["Enums"]["vendor_status"]
          storefront_name: string
          stripe_account_id: string | null
          stripe_account_model: string | null
          stripe_charges_enabled: boolean
          stripe_tax_ready_at: string | null
          stripe_tax_registration_id: string | null
          suspended_reason: string | null
          tagline: string | null
          theme_palette: NonNullable<Json>
          updated_at: string
          vendor_types: string[]
          website: string | null
          zip: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "vendors"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      owns_vendor: { Args: { target_vendor_id: string }; Returns: boolean }
      placement_region: {
        Args: { p_state: string; p_zip: string }
        Returns: string
      }
      pool_delivery_bundles: {
        Args: Record<PropertyKey, never>
        Returns: {
          delivery_bundle_id: string
          delivery_cycle: number
          delivery_fee_cents: number
          delivery_window_at: string
          driver_payout_estimate_cents: number
          dropoff_lat: number
          dropoff_lng: number
          pool_clock_started_at: string
          ready_stop_count: number
          route_miles: number
          stop_count: number
          stops: Json
        }[]
      }
      vendors_by_distance: {
        Args: { p_lat: number; p_lng: number }
        Returns: {
          miles: number
          vendor_id: string
        }[]
      }
      pool_dropoff_coords: {
        Args: { so_ids: string[] }
        Returns: {
          lat: number
          lng: number
          suborder_id: string
        }[]
      }
      pool_pickup_coords: {
        Args: { so_ids: string[] }
        Returns: {
          lat: number
          lng: number
          suborder_id: string
        }[]
      }
      pool_suborder_customer_first_name: {
        Args: { so_id: string }
        Returns: string
      }
      rate_delivery_claim: {
        Args: { comment?: string; rating: number; so_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          customer_rating: number | null
          customer_rating_comment: string | null
          delivered_at: string | null
          delivery_bundle_claim_id: string | null
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          en_route_to_customer_at: string | null
          en_route_to_pickup_at: string | null
          id: string
          picked_up_at: string | null
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
          vendor_suborder_id: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_push_token: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      release_delivery_bundle_claim: {
        Args: { p_bundle_id: string; reason: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          delivered_at: string | null
          delivery_bundle_id: string
          delivery_payout_split_pct: number
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          id: string
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_bundle_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      release_delivery_claim: {
        Args: { reason: string; so_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          customer_rating: number | null
          customer_rating_comment: string | null
          delivered_at: string | null
          delivery_bundle_claim_id: string | null
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          en_route_to_customer_at: string | null
          en_route_to_pickup_at: string | null
          id: string
          picked_up_at: string | null
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
          vendor_suborder_id: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      report_review: {
        Args: { reason: string; review_id: string }
        Returns: undefined
      }
      reprice_cart: {
        Args: { p_cart_id: string }
        Returns: {
          cart_item_id: string
          problem: string
        }[]
      }
      request_push: { Args: { body: Json }; Returns: undefined }
      resolve_menu_customization: {
        Args: { allow_note: boolean; groups: Json; input: Json }
        Returns: Json
      }
      review_customer_first_name: {
        Args: { review_id: string }
        Returns: string
      }
      set_delivery_bundle_driver: {
        Args: { delivering_member_id?: string; p_bundle_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          delivered_at: string | null
          delivery_bundle_id: string
          delivery_payout_split_pct: number
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          id: string
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_bundle_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_delivery_driver: {
        Args: { delivering_member_id?: string; so_id: string }
        Returns: {
          claimed_at: string
          cotto_delivery_fee_cents: number
          created_at: string
          customer_rating: number | null
          customer_rating_comment: string | null
          delivered_at: string | null
          delivery_bundle_claim_id: string | null
          driver_display_name: string | null
          driver_payout_cents: number
          driver_team_member_id: string | null
          driver_vendor_id: string
          en_route_to_customer_at: string | null
          en_route_to_pickup_at: string | null
          id: string
          picked_up_at: string | null
          release_reason: string | null
          released_at: string | null
          stripe_transfer_id: string | null
          stuck_notified_at: string | null
          updated_at: string
          vendor_suborder_id: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_claims"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      suborder_customer_display_name: {
        Args: { so_id: string }
        Returns: string
      }
      suborder_customer_profile_id: { Args: { so_id: string }; Returns: string }
      suborder_driver_display_name: { Args: { so_id: string }; Returns: string }
      suborder_pending_customer_offer: {
        Args: { so_id: string }
        Returns: string
      }
      suborder_pickup_location: {
        Args: { so_id: string }
        Returns: {
          address_line1: string
          address_line2: string
          city: string
          lat: number
          lng: number
          state: string
          zip: string
        }[]
      }
      unregister_push_token: { Args: { p_token: string }; Returns: undefined }
      vendor_public_address: {
        Args: { p_vendor_id: string }
        Returns: {
          address_line1: string
          address_line2: string
          city: string
          lat: number
          lng: number
          state: string
          zip: string
        }[]
      }
      vendor_shows_address: {
        Args: { p_show_address: boolean; p_vendor_types: string[] }
        Returns: boolean
      }
      vendors_within_miles: {
        Args: { p_lat: number; p_lng: number; p_miles: number }
        Returns: {
          vendor_id: string
        }[]
      }
    }
    Enums: {
      admin_level: "global" | "regional_edit" | "regional_view" | "local_view"
      cart_status: "open" | "abandoned" | "checked_out"
      delivery_bundle_status:
        | "pending_payment"
        | "active"
        | "delivered"
        | "cancelled"
      delivery_conflict_rule: "soft_warning" | "hard_block"
      delivery_dispatch_event_type:
        | "t1_sms_sent"
        | "t2_customer_offer_sent"
        | "customer_chose_pickup"
        | "customer_chose_refund"
        | "t3_auto_refunded"
        | "claim_cancelled_pending_offer"
      delivery_profile_status:
        | "not_started"
        | "delivery_pending_review"
        | "delivery_active"
        | "delivery_suspended"
      fulfillment_type: "pickup" | "delivery"
      layout_style:
        | "compact_list"
        | "detail_list"
        | "image_grid"
        | "detail_grid"
      order_payment_status:
        | "pending_payment"
        | "paid"
        | "refunded"
        | "partially_refunded"
        | "cancelled"
      profile_status: "active" | "suspended" | "deleted"
      suborder_status:
        | "received"
        | "confirmed"
        | "preparing"
        | "ready"
        | "claimed"
        | "en_route_to_pickup"
        | "picked_up"
        | "en_route_to_customer"
        | "delivered"
        | "completed"
        | "cancelled"
        | "refunded"
      team_driver_status: "pending_review" | "active" | "rejected" | "suspended"
      user_role:
        | "customer"
        | "vendor_owner"
        | "vendor_member"
        | "ops_admin"
        | "ops_owner"
      vehicle_type:
        | "sedan"
        | "suv"
        | "truck"
        | "bike"
        | "ebike"
        | "scooter"
        | "on_foot"
      vendor_status:
        | "pending_review"
        | "active"
        | "suspended"
        | "unpublished"
        | "draft"
        | "waitlisted"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      admin_level: ["global", "regional_edit", "regional_view", "local_view"],
      cart_status: ["open", "abandoned", "checked_out"],
      delivery_bundle_status: [
        "pending_payment",
        "active",
        "delivered",
        "cancelled",
      ],
      delivery_conflict_rule: ["soft_warning", "hard_block"],
      delivery_dispatch_event_type: [
        "t1_sms_sent",
        "t2_customer_offer_sent",
        "customer_chose_pickup",
        "customer_chose_refund",
        "t3_auto_refunded",
        "claim_cancelled_pending_offer",
      ],
      delivery_profile_status: [
        "not_started",
        "delivery_pending_review",
        "delivery_active",
        "delivery_suspended",
      ],
      fulfillment_type: ["pickup", "delivery"],
      layout_style: [
        "compact_list",
        "detail_list",
        "image_grid",
        "detail_grid",
      ],
      order_payment_status: [
        "pending_payment",
        "paid",
        "refunded",
        "partially_refunded",
        "cancelled",
      ],
      profile_status: ["active", "suspended", "deleted"],
      suborder_status: [
        "received",
        "confirmed",
        "preparing",
        "ready",
        "claimed",
        "en_route_to_pickup",
        "picked_up",
        "en_route_to_customer",
        "delivered",
        "completed",
        "cancelled",
        "refunded",
      ],
      team_driver_status: ["pending_review", "active", "rejected", "suspended"],
      user_role: [
        "customer",
        "vendor_owner",
        "vendor_member",
        "ops_admin",
        "ops_owner",
      ],
      vehicle_type: [
        "sedan",
        "suv",
        "truck",
        "bike",
        "ebike",
        "scooter",
        "on_foot",
      ],
      vendor_status: [
        "pending_review",
        "active",
        "suspended",
        "unpublished",
        "draft",
        "waitlisted",
      ],
    },
  },
} as const
