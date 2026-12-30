import {
  getSupabaseClient,
  type MyProfessionalProfileState,
  sanitizeDiagnosticText,
  type StaffIncomingAccessRequest,
  type StaffIncomingJoiningRequest,
  type WorkerAvailabilityStatus
} from '@quickcut/shared';

interface RpcCaller {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

function getRpc(): RpcCaller {
  return getSupabaseClient() as unknown as RpcCaller;
}

export async function fetchMyProfessionalProfile(): Promise<{
  success: boolean;
  profile: MyProfessionalProfileState | null;
  message?: string;
}> {
  try {
    const { data, error } = await getRpc().rpc('get_my_professional_profile');
    if (error) return { success: false, profile: null, message: sanitizeDiagnosticText(error) };
    const res = (data ?? {}) as Partial<MyProfessionalProfileState> & {
      success?: boolean;
      message?: string;
    };
    if (res.success === false || !res.professional_code) {
      return { success: false, profile: null, message: res.message };
    }
    return { success: true, profile: res as MyProfessionalProfileState };
  } catch (err) {
    return { success: false, profile: null, message: sanitizeDiagnosticText(err) };
  }
}

export async function updateMyPrivacySettings(patch: {
  is_discoverable?: boolean;
  show_photo?: boolean;
  show_skills?: boolean;
  show_performance_summary?: boolean;
  show_employment_history?: boolean;
  availability_status?: WorkerAvailabilityStatus;
  designation?: string | null;
}): Promise<{ success: boolean; profile: MyProfessionalProfileState | null; message?: string }> {
  try {
    const { data, error } = await getRpc().rpc('update_my_professional_privacy', {
      p_is_discoverable: patch.is_discoverable ?? null,
      p_show_photo: patch.show_photo ?? null,
      p_show_skills: patch.show_skills ?? null,
      p_show_performance_summary: patch.show_performance_summary ?? null,
      p_show_employment_history: patch.show_employment_history ?? null,
      p_availability_status: patch.availability_status ?? null,
      p_designation: patch.designation ?? null
    });
    if (error) return { success: false, profile: null, message: sanitizeDiagnosticText(error) };
    const res = (data ?? {}) as Partial<MyProfessionalProfileState> & {
      success?: boolean;
      message?: string;
    };
    if (res.success === false || !res.professional_code) {
      return {
        success: false,
        profile: null,
        message: res.message || 'Could not save privacy settings.'
      };
    }
    return { success: true, profile: res as MyProfessionalProfileState };
  } catch (err) {
    return { success: false, profile: null, message: sanitizeDiagnosticText(err) };
  }
}

export async function fetchStaffIncomingRequests(): Promise<{
  success: boolean;
  joiningRequests: StaffIncomingJoiningRequest[];
  accessRequests: StaffIncomingAccessRequest[];
  message?: string;
}> {
  try {
    const { data, error } = await getRpc().rpc('get_staff_joining_requests');
    if (error) {
      return {
        success: false,
        joiningRequests: [],
        accessRequests: [],
        message: sanitizeDiagnosticText(error)
      };
    }
    const res = (data ?? {}) as {
      success?: boolean;
      joining_requests?: StaffIncomingJoiningRequest[];
      access_requests?: StaffIncomingAccessRequest[];
      message?: string;
    };
    return {
      success: res.success !== false,
      joiningRequests: Array.isArray(res.joining_requests) ? res.joining_requests : [],
      accessRequests: Array.isArray(res.access_requests) ? res.access_requests : [],
      message: res.message
    };
  } catch (err) {
    return {
      success: false,
      joiningRequests: [],
      accessRequests: [],
      message: sanitizeDiagnosticText(err)
    };
  }
}

export async function acceptIncomingJoiningRequest(
  requestId: string
): Promise<{ success: boolean; message: string; shopName?: string }> {
  try {
    const { data, error } = await getRpc().rpc('accept_staff_joining_request', {
      p_request_id: requestId
    });
    if (error) return { success: false, message: sanitizeDiagnosticText(error) };
    const res = (data ?? {}) as { success?: boolean; message?: string; shop_name?: string };
    return {
      success: res.success === true,
      message:
        res.message || (res.success ? 'Joined salon successfully.' : 'Could not accept request.'),
      shopName: res.shop_name
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}

export async function declineIncomingJoiningRequest(
  requestId: string
): Promise<{ success: boolean; message: string }> {
  try {
    const { data, error } = await getRpc().rpc('decline_staff_joining_request', {
      p_request_id: requestId
    });
    if (error) return { success: false, message: sanitizeDiagnosticText(error) };
    const res = (data ?? {}) as { success?: boolean; message?: string };
    return {
      success: res.success === true,
      message: res.message || 'Joining request declined.'
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}

export async function respondToProfileAccessRequest(
  requestId: string,
  decision: 'approved' | 'rejected' | 'revoked'
): Promise<{ success: boolean; message: string }> {
  try {
    const { data, error } = await getRpc().rpc('respond_professional_profile_access', {
      p_request_id: requestId,
      p_decision: decision
    });
    if (error) return { success: false, message: sanitizeDiagnosticText(error) };
    const res = (data ?? {}) as { ok?: boolean; status?: string };
    return {
      success: res.ok !== false,
      message: `Profile access ${decision}.`
    };
  } catch (err) {
    return { success: false, message: sanitizeDiagnosticText(err) };
  }
}
