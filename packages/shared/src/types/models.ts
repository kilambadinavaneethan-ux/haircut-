import { Database } from './database';

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Shop = Database['public']['Tables']['shops']['Row'];
export type ShopStaff = Database['public']['Tables']['shop_staff']['Row'];
export type BarberMembershipStatus = 'active' | 'inactive' | 'former';
export type Barber = Database['public']['Tables']['barbers']['Row'] & {
  membership_status?: BarberMembershipStatus;
  removed_at?: string | null;
  removed_by?: string | null;
  removal_reason?: string | null;
};
export type Service = Database['public']['Tables']['services']['Row'];
export type QueueEntry = Database['public']['Tables']['queue_entries']['Row'];
export type FeeRecord = Database['public']['Tables']['fee_records']['Row'];
export type Payment = Database['public']['Tables']['payments']['Row'];
export type Notification = Database['public']['Tables']['notifications']['Row'];
export type SupportTicket = Database['public']['Tables']['support_tickets']['Row'];
export type AuditLog = Database['public']['Tables']['audit_logs']['Row'];
export type Referral = Database['public']['Tables']['referrals']['Row'];
export type SalonType = 'men' | 'women' | 'unisex';
export type SalonFilterCategory = 'all' | SalonType;
export type ServiceAudience = 'men' | 'women' | 'all';
export type CustomerGender = 'male' | 'female' | 'prefer_not_to_say';
export type StylistGender = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';
export type StylistPreferenceGender = 'any' | 'male' | 'female';
export type BookingServiceStatus = 'pending' | 'ready' | 'in_progress' | 'completed' | 'cancelled';

export type CustomerLocationPreference =
  Database['public']['Tables']['customer_location_preferences']['Row'];
export type ServiceCategory = Database['public']['Tables']['service_categories']['Row'];
export type StaffService = Database['public']['Tables']['staff_services']['Row'];
export type StaffSchedule = Database['public']['Tables']['staff_schedules']['Row'];
export type SalonFacilities = Database['public']['Tables']['salon_facilities']['Row'];
export type SalonResource = Database['public']['Tables']['salon_resources']['Row'];
export type Appointment = Database['public']['Tables']['appointments']['Row'];
export type AppointmentService = Database['public']['Tables']['appointment_services']['Row'];
export type AppointmentReservation =
  Database['public']['Tables']['appointment_reservations']['Row'];
export type QueueEntryService = Database['public']['Tables']['queue_entry_services']['Row'];
export type CustomerSalonPreference =
  Database['public']['Tables']['customer_salon_preferences']['Row'];
export type StylistReview = Database['public']['Tables']['stylist_reviews']['Row'];

export interface ReferralValidationResult {
  valid: boolean;
  referrer_type?: 'staff' | 'barber' | 'owner' | 'shop' | 'customer';
  referrer_name?: string;
  shop_name?: string;
  shop_id?: string;
  barber_id?: string;
  referrer_user_id?: string;
  referral_code?: string;
  message?: string;
}

export interface ApplyReferralResult {
  success: boolean;
  already_applied?: boolean;
  referral_code?: string;
  error?: string;
  message?: string;
  info?: ReferralValidationResult;
}

// Extended interfaces with joins for frontend views
export interface QueueEntryWithDetails extends QueueEntry {
  service?: Service;
  services_list?: QueueEntryService[];
  barber?: Barber;
  customer?: Profile;
  shop?: Shop;
  estimated_minutes_ahead?: number;
  people_ahead?: number;
}

export interface ShopWithServices extends Shop {
  services: Service[];
  barbers: Barber[];
  facilities?: SalonFacilities | null;
  staff_services?: StaffService[];
  active_queue_count?: number;
  estimated_wait_minutes?: number;
}

export interface EstimatedWaitCalculation {
  estimatedMinutes: number;
  peopleAhead: number;
  isEstimate: true;
  disclaimer: string;
}
