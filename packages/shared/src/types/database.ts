import type { UpgradeTables } from './upgrade';
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: UpgradeTables & {
      profiles: {
        Row: {
          id: string;
          account_state?: 'active' | 'deactivated' | 'suspended' | 'deletion_requested';
          admin_scope?:
            | 'super_admin'
            | 'support_admin'
            | 'finance_admin'
            | 'verification_admin'
            | 'regional_manager';
          recovery_until?: string | null;
          access_revoked_at?: string | null;
          role: 'customer' | 'staff' | 'owner' | 'admin';
          full_name: string;
          phone: string | null;
          avatar_url: string | null;
          gender?: 'male' | 'female' | 'prefer_not_to_say' | null;
          customer_code?: string | null;
          hide_name_from_shop?: boolean;
          hide_phone_from_shop?: boolean;
          referral_code?: string | null;
          referred_by_code?: string | null;
          referred_by_id?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          role?: 'customer' | 'staff' | 'owner' | 'admin';
          full_name: string;
          phone?: string | null;
          avatar_url?: string | null;
          gender?: 'male' | 'female' | 'prefer_not_to_say' | null;
          customer_code?: string | null;
          hide_name_from_shop?: boolean;
          hide_phone_from_shop?: boolean;
          referral_code?: string | null;
          referred_by_code?: string | null;
          referred_by_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          role?: 'customer' | 'staff' | 'owner' | 'admin';
          full_name?: string;
          phone?: string | null;
          avatar_url?: string | null;
          gender?: 'male' | 'female' | 'prefer_not_to_say' | null;
          customer_code?: string | null;
          hide_name_from_shop?: boolean;
          hide_phone_from_shop?: boolean;
          referral_code?: string | null;
          referred_by_code?: string | null;
          referred_by_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      shops: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          address: string;
          phone: string | null;
          latitude: number | null;
          longitude: number | null;
          status: 'pending' | 'approved' | 'suspended';
          is_queue_paused: boolean;
          queue_capacity?: number | null;
          timezone?: string;
          opening_time: string;
          closing_time: string;
          city?: string | null;
          district?: string | null;
          weekly_holidays?: number[];
          photos?: string[];
          logo_url?: string | null;
          logo_path?: string | null;
          pending_logo_path?: string | null;
          logo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          logo_size_bytes?: number | null;
          logo_width?: number | null;
          logo_height?: number | null;
          pending_logo_size_bytes?: number | null;
          pending_logo_width?: number | null;
          pending_logo_height?: number | null;
          logo_updated_at?: string | null;
          logo_uploaded_by?: string | null;
          logo_reviewed_by?: string | null;
          logo_reviewed_at?: string | null;
          logo_rejection_reason?: string | null;
          logo_version?: number;
          cover_photo_url?: string | null;
          cover_photo_path?: string | null;
          pending_cover_photo_path?: string | null;
          cover_photo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          cover_photo_size_bytes?: number | null;
          cover_photo_width?: number | null;
          cover_photo_height?: number | null;
          pending_cover_photo_size_bytes?: number | null;
          pending_cover_photo_width?: number | null;
          pending_cover_photo_height?: number | null;
          cover_photo_uploaded_at?: string | null;
          cover_photo_uploaded_by?: string | null;
          cover_photo_reviewed_by?: string | null;
          cover_photo_reviewed_at?: string | null;
          cover_photo_rejection_reason?: string | null;
          cover_photo_version?: number;
          emergency_closed?: boolean;
          offer_label?: string | null;
          referral_code?: string | null;
          salon_type?: 'men' | 'women' | 'unisex' | null;
          pending_salon_type?: 'men' | 'women' | 'unisex' | null;
          salon_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          supports_walkins?: boolean;
          number_of_chairs?: number;
          number_of_stylists?: number;
          private_room_available?: boolean;
          accepts_cash?: boolean;
          accepts_upi?: boolean;
          salon_type_confirmed?: boolean;
          salon_type_updated_at?: string | null;
          advance_booking_days?: number;
          slot_interval_minutes?: number;
          min_prep_minutes?: number;
          cancellation_window_minutes?: number;
          arrival_grace_minutes?: number;
          max_daily_appointments?: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          address: string;
          phone?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          status?: 'pending' | 'approved' | 'suspended';
          is_queue_paused?: boolean;
          queue_capacity?: number | null;
          timezone?: string;
          opening_time?: string;
          closing_time?: string;
          city?: string | null;
          district?: string | null;
          weekly_holidays?: number[];
          photos?: string[];
          logo_url?: string | null;
          logo_path?: string | null;
          pending_logo_path?: string | null;
          logo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          logo_size_bytes?: number | null;
          logo_width?: number | null;
          logo_height?: number | null;
          pending_logo_size_bytes?: number | null;
          pending_logo_width?: number | null;
          pending_logo_height?: number | null;
          logo_updated_at?: string | null;
          logo_uploaded_by?: string | null;
          logo_reviewed_by?: string | null;
          logo_reviewed_at?: string | null;
          logo_rejection_reason?: string | null;
          logo_version?: number;
          cover_photo_url?: string | null;
          cover_photo_path?: string | null;
          pending_cover_photo_path?: string | null;
          cover_photo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          cover_photo_size_bytes?: number | null;
          cover_photo_width?: number | null;
          cover_photo_height?: number | null;
          pending_cover_photo_size_bytes?: number | null;
          pending_cover_photo_width?: number | null;
          pending_cover_photo_height?: number | null;
          cover_photo_uploaded_at?: string | null;
          cover_photo_uploaded_by?: string | null;
          cover_photo_reviewed_by?: string | null;
          cover_photo_reviewed_at?: string | null;
          cover_photo_rejection_reason?: string | null;
          cover_photo_version?: number;
          emergency_closed?: boolean;
          offer_label?: string | null;
          referral_code?: string | null;
          salon_type?: 'men' | 'women' | 'unisex' | null;
          pending_salon_type?: 'men' | 'women' | 'unisex' | null;
          salon_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          supports_walkins?: boolean;
          number_of_chairs?: number;
          number_of_stylists?: number;
          private_room_available?: boolean;
          accepts_cash?: boolean;
          accepts_upi?: boolean;
          salon_type_confirmed?: boolean;
          salon_type_updated_at?: string | null;
          advance_booking_days?: number;
          slot_interval_minutes?: number;
          min_prep_minutes?: number;
          cancellation_window_minutes?: number;
          arrival_grace_minutes?: number;
          max_daily_appointments?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          address?: string;
          phone?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          status?: 'pending' | 'approved' | 'suspended';
          is_queue_paused?: boolean;
          queue_capacity?: number | null;
          timezone?: string;
          opening_time?: string;
          closing_time?: string;
          city?: string | null;
          district?: string | null;
          weekly_holidays?: number[];
          photos?: string[];
          logo_url?: string | null;
          logo_path?: string | null;
          pending_logo_path?: string | null;
          logo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          logo_size_bytes?: number | null;
          logo_width?: number | null;
          logo_height?: number | null;
          pending_logo_size_bytes?: number | null;
          pending_logo_width?: number | null;
          pending_logo_height?: number | null;
          logo_updated_at?: string | null;
          logo_uploaded_by?: string | null;
          logo_reviewed_by?: string | null;
          logo_reviewed_at?: string | null;
          logo_rejection_reason?: string | null;
          logo_version?: number;
          cover_photo_url?: string | null;
          cover_photo_path?: string | null;
          pending_cover_photo_path?: string | null;
          cover_photo_status?: 'none' | 'pending' | 'approved' | 'rejected';
          cover_photo_size_bytes?: number | null;
          cover_photo_width?: number | null;
          cover_photo_height?: number | null;
          pending_cover_photo_size_bytes?: number | null;
          pending_cover_photo_width?: number | null;
          pending_cover_photo_height?: number | null;
          cover_photo_uploaded_at?: string | null;
          cover_photo_uploaded_by?: string | null;
          cover_photo_reviewed_by?: string | null;
          cover_photo_reviewed_at?: string | null;
          cover_photo_rejection_reason?: string | null;
          cover_photo_version?: number;
          emergency_closed?: boolean;
          offer_label?: string | null;
          referral_code?: string | null;
          salon_type?: 'men' | 'women' | 'unisex' | null;
          pending_salon_type?: 'men' | 'women' | 'unisex' | null;
          salon_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          supports_walkins?: boolean;
          number_of_chairs?: number;
          number_of_stylists?: number;
          private_room_available?: boolean;
          accepts_cash?: boolean;
          accepts_upi?: boolean;
          salon_type_confirmed?: boolean;
          salon_type_updated_at?: string | null;
          advance_booking_days?: number;
          slot_interval_minutes?: number;
          min_prep_minutes?: number;
          cancellation_window_minutes?: number;
          arrival_grace_minutes?: number;
          max_daily_appointments?: number | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      shop_staff: {
        Row: {
          id: string;
          shop_id: string;
          user_id: string;
          role: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          user_id: string;
          role?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          user_id?: string;
          role?: string;
          created_at?: string;
        };
      };
      barbers: {
        Row: {
          id: string;
          shop_id: string;
          user_id: string | null;
          name: string;
          is_active: boolean;
          referral_code?: string | null;
          gender?: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
          specialization?: string | null;
          years_experience?: number | null;
          display_name?: string | null;
          bio?: string | null;
          shift_start?: string | null;
          shift_end?: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          user_id?: string | null;
          name: string;
          is_active?: boolean;
          referral_code?: string | null;
          gender?: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
          specialization?: string | null;
          years_experience?: number | null;
          display_name?: string | null;
          bio?: string | null;
          shift_start?: string | null;
          shift_end?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          user_id?: string | null;
          name?: string;
          is_active?: boolean;
          referral_code?: string | null;
          gender?: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
          specialization?: string | null;
          years_experience?: number | null;
          display_name?: string | null;
          bio?: string | null;
          shift_start?: string | null;
          shift_end?: string | null;
          created_at?: string;
        };
      };
      referrals: {
        Row: {
          id: string;
          referral_code: string;
          referrer_type: 'staff' | 'barber' | 'owner' | 'shop' | 'customer';
          referrer_user_id: string | null;
          barber_id: string | null;
          shop_id: string | null;
          customer_id: string | null;
          customer_name: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          referral_code: string;
          referrer_type: 'staff' | 'barber' | 'owner' | 'shop' | 'customer';
          referrer_user_id?: string | null;
          barber_id?: string | null;
          shop_id?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          referral_code?: string;
          referrer_type?: 'staff' | 'barber' | 'owner' | 'shop' | 'customer';
          referrer_user_id?: string | null;
          barber_id?: string | null;
          shop_id?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          created_at?: string;
        };
      };
      services: {
        Row: {
          id: string;
          shop_id: string;
          name: string;
          price: number;
          avg_minutes: number;
          is_active: boolean;
          category?: string;
          discount_paise?: number;
          image_url?: string | null;
          is_package?: boolean;
          category_id?: string | null;
          service_audience?: 'men' | 'women' | 'all';
          service_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          required_resource?: string | null;
          display_order?: number;
          package_service_ids?: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          name: string;
          price: number;
          avg_minutes: number;
          is_active?: boolean;
          category?: string;
          discount_paise?: number;
          image_url?: string | null;
          is_package?: boolean;
          category_id?: string | null;
          service_audience?: 'men' | 'women' | 'all';
          service_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          required_resource?: string | null;
          display_order?: number;
          package_service_ids?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          name?: string;
          price?: number;
          avg_minutes?: number;
          is_active?: boolean;
          category?: string;
          discount_paise?: number;
          image_url?: string | null;
          is_package?: boolean;
          category_id?: string | null;
          service_audience?: 'men' | 'women' | 'all';
          service_description?: string | null;
          supports_live_queue?: boolean;
          supports_appointments?: boolean;
          required_resource?: string | null;
          display_order?: number;
          package_service_ids?: string[];
          created_at?: string;
        };
      };
      queue_entries: {
        Row: {
          id: string;
          shop_id: string;
          customer_id: string | null;
          barber_id: string | null;
          service_id: string;
          guest_name: string | null;
          guest_phone: string | null;
          queue_number: number;
          status:
            'waiting' | 'called' | 'in_service' | 'skipped' | 'completed' | 'cancelled' | 'no_show';
          qr_code_token: string;
          checked_in_at: string | null;
          original_price_paise?: number | null;
          discount_paise?: number | null;
          final_price_paise?: number | null;
          collected_paise?: number | null;
          outstanding_paise?: number | null;
          refund_paise?: number | null;
          payment_method?: string | null;
          payment_status?: string | null;
          service_started_at?: string | null;
          fee_paise?: number | null;
          fee_collected?: boolean | null;
          called_at: string | null;
          completed_at: string | null;
          is_walkin: boolean;
          is_billable: boolean;
          platform_fee_inr?: number;
          queue_date: string;
          total_price_paise?: number | null;
          total_duration_minutes?: number | null;
          booking_type?: 'live_queue' | 'appointment';
          preferred_stylist_gender?: 'any' | 'male' | 'female' | null;
          customer_notes?: string | null;
          appointment_id?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          customer_id?: string | null;
          barber_id?: string | null;
          service_id: string;
          guest_name?: string | null;
          guest_phone?: string | null;
          queue_number?: number;
          status?: 'waiting' | 'in_service' | 'completed' | 'cancelled' | 'no_show';
          qr_code_token?: string;
          checked_in_at?: string | null;
          called_at?: string | null;
          completed_at?: string | null;
          is_walkin?: boolean;
          is_billable?: boolean;
          platform_fee_inr?: number;
          queue_date?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          customer_id?: string | null;
          barber_id?: string | null;
          service_id?: string;
          guest_name?: string | null;
          guest_phone?: string | null;
          queue_number?: number;
          status?: 'waiting' | 'in_service' | 'completed' | 'cancelled' | 'no_show';
          qr_code_token?: string;
          checked_in_at?: string | null;
          called_at?: string | null;
          completed_at?: string | null;
          is_walkin?: boolean;
          is_billable?: boolean;
          platform_fee_inr?: number;
          queue_date?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
      fee_records: {
        Row: {
          id: string;
          shop_id: string;
          month: string;
          billable_count: number;
          rate_per_service: number;
          amount: number;
          status: 'pending' | 'paid' | 'disputed' | 'waived';
          disputed_until: string;
          dispute_reason: string | null;
          admin_note?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          month: string;
          billable_count?: number;
          rate_per_service?: number;
          amount?: number;
          status?: 'pending' | 'paid' | 'disputed' | 'waived';
          disputed_until?: string;
          dispute_reason?: string | null;
          admin_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          month?: string;
          billable_count?: number;
          rate_per_service?: number;
          amount?: number;
          status?: 'pending' | 'paid' | 'disputed' | 'waived';
          disputed_until?: string;
          dispute_reason?: string | null;
          admin_note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      payments: {
        Row: {
          id: string;
          fee_record_id: string | null;
          shop_id: string;
          amount: number;
          currency: string;
          status: string;
          payment_method: string;
          transaction_ref: string | null;
          paid_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          fee_record_id?: string | null;
          shop_id: string;
          amount: number;
          currency?: string;
          status?: string;
          payment_method?: string;
          transaction_ref?: string | null;
          paid_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          fee_record_id?: string | null;
          shop_id?: string;
          amount?: number;
          currency?: string;
          status?: string;
          payment_method?: string;
          transaction_ref?: string | null;
          paid_at?: string;
          created_at?: string;
        };
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          message: string;
          type: string;
          read: boolean;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          message: string;
          type?: string;
          read?: boolean;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          message?: string;
          type?: string;
          read?: boolean;
          metadata?: Json;
          created_at?: string;
        };
      };
      support_tickets: {
        Row: {
          id: string;
          user_id: string;
          shop_id: string | null;
          subject: string;
          message: string;
          status: 'open' | 'in_progress' | 'resolved' | 'closed';
          priority: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          shop_id?: string | null;
          subject: string;
          message: string;
          status?: 'open' | 'in_progress' | 'resolved' | 'closed';
          priority?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          shop_id?: string | null;
          subject?: string;
          message?: string;
          status?: 'open' | 'in_progress' | 'resolved' | 'closed';
          priority?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
      audit_logs: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          payload: Json;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          payload?: Json;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          payload?: Json;
          ip_address?: string | null;
          created_at?: string;
        };
      };
      staff_join_codes: {
        Row: {
          id: string;
          shop_id: string;
          created_by: string;
          code_hash: string;
          label: string | null;
          staff_role: string;
          expires_at: string;
          used_at: string | null;
          used_by: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          shop_id: string;
          created_by: string;
          code_hash: string;
          label?: string | null;
          staff_role?: string;
          expires_at: string;
          used_at?: string | null;
          used_by?: string | null;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          shop_id?: string;
          created_by?: string;
          code_hash?: string;
          label?: string | null;
          staff_role?: string;
          expires_at?: string;
          used_at?: string | null;
          used_by?: string | null;
          revoked_at?: string | null;
          created_at?: string;
        };
      };
      staff_code_attempts: {
        Row: {
          user_id: string;
          failed_count: number;
          locked_until: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          failed_count?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          failed_count?: number;
          locked_until?: string | null;
          updated_at?: string;
        };
      };
    };
    Functions: {
      get_fee_policy: {
        Args: Record<PropertyKey, never>;
        Returns: {
          online_paise: number;
          walkin_paise: number;
          configured_online_paise?: number;
          configured_walkin_paise?: number;
          online_fee_enabled?: boolean;
          walkin_fee_enabled?: boolean;
          fees_enabled?: boolean;
          frequency: string;
          maintenance_mode?: boolean;
          min_app_version?: string;
          settlement_due_days?: number;
          fee_effective_at?: string;
        };
      };
      set_payment_fee_settings: {
        Args: {
          p_online_fee_enabled: boolean;
          p_walkin_fee_enabled: boolean;
          p_online_paise: number;
          p_walkin_paise: number;
          p_frequency: string;
          p_backend_ready?: boolean;
        };
        Returns: Json;
      };
      get_fee_settings_history: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_account_policy: {
        Args: Record<PropertyKey, never>;
        Returns: { recovery_days: number };
      };
      set_account_policy: {
        Args: { p_recovery_days: number };
        Returns: { recovery_days: number };
      };
      admin_set_admin_scope: {
        Args: { p_user_id: string; p_scope: string };
        Returns: Json;
      };
      set_platform_operational_settings: {
        Args: {
          p_online_paise: number;
          p_walkin_paise: number;
          p_frequency: string;
          p_fees_enabled: boolean;
          p_maintenance_mode: boolean;
          p_min_app_version: string;
          p_settlement_due_days: number;
        };
        Returns: Json;
      };
      set_feature_flag: {
        Args: { p_key: string; p_enabled: boolean };
        Returns: Json;
      };
      cancel_checkout_order: {
        Args: { p_order_id: string };
        Returns: Json;
      };
      join_zero_fee_queue: {
        Args: { p_shop_id: string; p_service_id: string; p_barber_id?: string | null };
        Returns: Json;
      };
      call_queue_entry: {
        Args: { p_entry_id: string; p_barber_id?: string | null };
        Returns: Json;
      };
      skip_queue_entry: {
        Args: { p_entry_id: string };
        Returns: Json;
      };
      recall_skipped_entry: {
        Args: { p_entry_id: string };
        Returns: Json;
      };
      reassign_queue_barber: {
        Args: { p_entry_id: string; p_barber_id?: string | null };
        Returns: Json;
      };
      admin_settlement_overview: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      report_shop_review: {
        Args: { p_queue_id: string; p_reason: string };
        Returns: undefined;
      };
      moderate_shop_review: {
        Args: { p_queue_id: string; p_status: string };
        Returns: undefined;
      };
      queue_summary_for: {
        Args: { ids: string[] };
        Returns: { shop_id: string; waiting_count: number; estimated_wait_minutes: number }[];
      };
      settlement_summary: { Args: { p_shop_id: string }; Returns: Json };
      register_push: { Args: { device: string; enabled: boolean }; Returns: undefined };
      complete_with_collection: {
        Args: { p_entry_id: string; p_method: string; p_fee_collected: boolean };
        Returns: Json;
      };
      set_chair_state: { Args: { chair: string; action: string }; Returns: undefined };
      request_my_account_deletion: { Args: Record<PropertyKey, never>; Returns: Json };
      get_shop_reviews: {
        Args: { p_shop_id: string };
        Returns: {
          queue_id: string;
          customer_id: string;
          rating: number;
          comment: string | null;
          created_at: string;
          updated_at: string;
          moderation_status: string;
        }[];
      };

      get_shops_queue_summary: {
        Args: Record<PropertyKey, never>;
        Returns: {
          shop_id: string;
          waiting_count: number;
          in_service_count: number;
          active_barbers_count: number;
          estimated_wait_minutes: number;
        }[];
      };
      get_estimated_wait_time: {
        Args: {
          target_queue_entry_id: string;
        };
        Returns: {
          estimated_minutes: number;
          people_ahead: number;
          status: string;
          is_estimate: boolean;
          disclaimer: string;
        };
      };
      get_shop_current_wait: {
        Args: {
          target_shop_id: string;
        };
        Returns: {
          estimated_minutes: number;
          waiting_count: number;
          in_service_count: number;
          is_estimate: boolean;
        };
      };
      generate_monthly_fee_record: {
        Args: {
          p_shop_id: string;
          p_month: string;
        };
        Returns: string;
      };
      start_service_atomic: {
        Args: {
          p_entry_id: string;
          p_barber_id?: string | null;
        };
        Returns: Json;
      };
      verify_qr_checkin: {
        Args: {
          p_entry_id: string;
          p_qr_token: string;
        };
        Returns: Json;
      };
      process_fee_payment: {
        Args: {
          p_fee_record_id: string;
          p_payment_method?: string;
          p_transaction_ref?: string | null;
        };
        Returns: Json;
      };
      complete_service_atomic: {
        Args: {
          p_entry_id: string;
        };
        Returns: Json;
      };
      dispute_fee_record: {
        Args: {
          p_fee_record_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      join_queue: {
        Args: {
          p_shop_id: string;
          p_service_id: string;
          p_barber_id?: string | null;
        };
        Returns: Json;
      };
      admin_set_user_role: {
        Args: {
          p_user_id: string;
          p_new_role: 'customer' | 'staff' | 'owner' | 'admin';
        };
        Returns: Json;
      };
      admin_delete_user_account: {
        Args: {
          p_user_id: string;
        };
        Returns: Json;
      };
      admin_adjust_fee_record: {
        Args: {
          p_fee_record_id: string;
          p_new_status: 'pending' | 'paid' | 'disputed' | 'waived';
          p_adjusted_amount: number;
          p_admin_note: string;
        };
        Returns: Json;
      };
      owner_create_staff_join_code: {
        Args: {
          p_shop_id: string;
          p_valid_minutes?: number;
          p_label?: string | null;
          p_staff_role?: string;
        };
        Returns: Json;
      };
      owner_revoke_staff_join_code: {
        Args: {
          p_code_id: string;
        };
        Returns: Json;
      };
      owner_list_staff_join_codes: {
        Args: {
          p_shop_id: string;
        };
        Returns: Json;
      };
      staff_redeem_shop_join_code: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      validate_referral_code: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      apply_my_referral: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      lookup_customer_by_code: {
        Args: {
          p_shop_id: string;
          p_query: string;
        };
        Returns: Json;
      };
      add_walkin_customer: {
        Args: {
          p_shop_id: string;
          p_service_id: string;
          p_guest_name?: string | null;
          p_customer_id?: string | null;
          p_barber_id?: string | null;
        };
        Returns: Json;
      };
      get_shop_queue_entries: {
        Args: {
          p_shop_id: string;
          p_statuses?: string[] | null;
          p_since?: string | null;
          p_order_desc?: boolean;
        };
        Returns: Json;
      };
      owner_release_staff_from_shop: {
        Args: {
          p_shop_id: string;
          p_barber_id?: string | null;
          p_staff_id?: string | null;
        };
        Returns: Json;
      };
      staff_leave_shop: {
        Args: {
          p_shop_id?: string | null;
        };
        Returns: Json;
      };
      join_multi_service_zero_fee_queue: {
        Args: {
          p_shop_id: string;
          p_service_ids: string[];
          p_barber_id?: string | null;
          p_preferred_gender?: string | null;
          p_customer_notes?: string | null;
        };
        Returns: Json;
      };
      book_salon_appointment: {
        Args: {
          p_shop_id: string;
          p_service_ids: string[];
          p_appointment_start: string;
          p_stylist_id?: string | null;
          p_preferred_gender?: string | null;
          p_customer_notes?: string | null;
        };
        Returns: Json;
      };
      cancel_salon_appointment: {
        Args: {
          p_appointment_id: string;
          p_reason?: string | null;
        };
        Returns: Json;
      };
      reschedule_salon_appointment: {
        Args: {
          p_appointment_id: string;
          p_new_start: string;
          p_new_stylist_id?: string | null;
        };
        Returns: Json;
      };
      update_booking_service_stage: {
        Args: {
          p_entry_service_id: string;
          p_status: string;
          p_next_stylist_id?: string | null;
        };
        Returns: Json;
      };
      owner_set_salon_profile_and_facilities: {
        Args: {
          p_shop_id: string;
          p_payload: Json;
        };
        Returns: Json;
      };
      admin_approve_salon_type: {
        Args: {
          p_shop_id: string;
          p_approved: boolean;
          p_salon_type?: string | null;
          p_note?: string | null;
        };
        Returns: Json;
      };
      add_walkin_multi_service_customer: {
        Args: {
          p_shop_id: string;
          p_service_ids: string[];
          p_guest_name?: string | null;
          p_customer_id?: string | null;
          p_barber_id?: string | null;
          p_preferred_gender?: string | null;
        };
        Returns: Json;
      };
      admin_manage_service_category: {
        Args: {
          p_action: string;
          p_payload: Json;
        };
        Returns: Json;
      };
      owner_assign_staff_services: {
        Args: {
          p_shop_id: string;
          p_barber_id: string;
          p_service_ids: string[];
        };
        Returns: Json;
      };
    };
  };
}
