import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  calculateShiftDurationMinutes,
  type EffectiveWorkforcePolicy,
  formatDistanceShort,
  formatDurationHM,
  getSupabaseClient,
  LOCATION_PERMISSION_DISCLOSURE,
  type Language,
  type Shop
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  openDeviceLocationSettings,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import { AttendanceQRScannerModal } from './AttendanceQRScannerModal';
import { TempAccessRequestSheet } from './TempAccessRequestSheet';
import {
  captureForegroundLocation,
  checkInAtSalon,
  checkOutFromSalon,
  fetchEffectiveWorkforcePolicy,
  fetchMyAttendanceSummary,
  redeemSalonAttendanceQR,
  type AttendanceSessionRow,
  type CapturedGpsSample,
  type VerificationResult,
  verifyWorkplaceLocation
} from '../services/staffAttendanceService';
import { staffT } from '../utils/staffI18n';

export interface WorkplaceVerificationCardProps {
  assignedShop: Shop;
  language: Language;
  isOnBreak: boolean;
  onStartBreak?: () => void;
  onResumeWork?: () => void;
  onVerificationStateChange?: (state: {
    checkedIn: boolean;
    operationalAllowed: boolean;
    status: string;
  }) => void;
}

export function WorkplaceVerificationCard({
  assignedShop,
  language,
  isOnBreak,
  onStartBreak,
  onResumeWork,
  onVerificationStateChange
}: WorkplaceVerificationCardProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [policy, setPolicy] = useState<EffectiveWorkforcePolicy | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<AttendanceSessionRow | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [gpsIssue, setGpsIssue] = useState<
    'none' | 'permission_denied' | 'services_disabled' | 'unavailable'
  >('none');
  const [disclosureVisible, setDisclosureVisible] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [tempReqOpen, setTempReqOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const mountedRef = useRef(true);
  const prevEffectiveEnabledRef = useRef<boolean | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const ticker = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      mountedRef.current = false;
      clearInterval(ticker);
    };
  }, []);

  const hasShopCoords =
    assignedShop.latitude != null &&
    assignedShop.longitude != null &&
    Number.isFinite(Number(assignedShop.latitude)) &&
    Number.isFinite(Number(assignedShop.longitude));

  const syncSession = useCallback(async () => {
    const summary = await fetchMyAttendanceSummary();
    if (!mountedRef.current) return null;
    const today = summary?.today && !summary.today.check_out_at ? summary.today : null;
    setActiveSession(today);
    return today;
  }, []);

  const restrictionDisabled = Boolean(policy && policy.effective_enabled === false);
  const gpsEnabled = policy ? policy.gps_verification_enabled !== false : true;
  const qrEnabled = policy ? policy.qr_verification_enabled !== false : true;
  const tempApprovalEnabled = policy ? policy.temp_approval_enabled !== false : true;
  const autoReverifyEnabled = policy ? policy.auto_reverification_enabled !== false : true;
  const recheckIntervalMs = Math.max(1, policy?.recheck_interval_minutes ?? 5) * 60 * 1000;

  const runVerification = useCallback(
    async (
      requestPermission = false,
      policyOverride?: EffectiveWorkforcePolicy | null
    ): Promise<{
      sample: CapturedGpsSample | null;
      result: VerificationResult | null;
    }> => {
      const effectivePolicy = policyOverride ?? policy;

      // Never verify or request GPS permission when Master OFF or salon override Disabled
      if (effectivePolicy && effectivePolicy.effective_enabled === false) {
        setGpsIssue('none');
        setDisclosureVisible(false);
        const disabledRes: VerificationResult = {
          success: true,
          status: 'verified',
          geofencing_disabled: true,
          message: 'Location restrictions are disabled.'
        };
        setVerification(disabledRes);
        return { sample: null, result: disabledRes };
      }

      if (effectivePolicy && effectivePolicy.gps_verification_enabled === false) {
        setGpsIssue('none');
        const res: VerificationResult = {
          success: true,
          status: 'unverified',
          message: 'GPS verification is disabled. Use Salon QR code or request owner approval.'
        };
        setVerification(res);
        return { sample: null, result: res };
      }

      if (!hasShopCoords) {
        const res: VerificationResult = {
          success: false,
          status: 'missing_shop_location',
          message: staffT(
            'attendance.missing_coords',
            language,
            'Salon location has not been configured. Please contact your salon owner.'
          )
        };
        setVerification(res);
        setGpsIssue('none');
        return { sample: null, result: res };
      }

      const sample = await captureForegroundLocation(requestPermission);
      if (!mountedRef.current) return { sample: null, result: null };

      if (!sample.ok) {
        setGpsIssue(sample.reason || 'unavailable');
        return { sample, result: null };
      }

      setGpsIssue('none');
      const result = await verifyWorkplaceLocation(assignedShop.id, sample);
      if (!mountedRef.current) return { sample, result: null };
      setVerification(result);
      await syncSession();
      return { sample, result };
    },
    [assignedShop.id, hasShopCoords, language, policy, syncSession]
  );

  // Load authoritative effective policy + session. NEVER interpret DB error as Master OFF.
  const refreshPolicyAndState = useCallback(async () => {
    const [polRes] = await Promise.all([
      fetchEffectiveWorkforcePolicy(assignedShop.id),
      syncSession()
    ]);
    if (!mountedRef.current) return;

    if (!polRes.ok) {
      setPolicyError(polRes.error);
      setInitializing(false);
      return;
    }

    setPolicyError(null);
    const nextPolicy = polRes.policy;
    const prevEnabled = prevEffectiveEnabledRef.current;
    prevEffectiveEnabledRef.current = nextPolicy.effective_enabled;
    setPolicy(nextPolicy);
    setInitializing(false);

    // Master switched OFF -> immediately stop warnings/permission prompts
    if (!nextPolicy.effective_enabled) {
      setGpsIssue('none');
      setDisclosureVisible(false);
      setVerification({
        success: true,
        status: 'verified',
        geofencing_disabled: true
      });
      return;
    }

    // Master switched ON (initial load OR re-enabled from OFF) -> verify immediately
    if (prevEnabled === null || prevEnabled === false) {
      if (nextPolicy.gps_verification_enabled && hasShopCoords) {
        const sample = await captureForegroundLocation(false);
        if (!mountedRef.current) return;
        if (sample.ok) {
          setGpsIssue('none');
          const res = await verifyWorkplaceLocation(assignedShop.id, sample);
          if (mountedRef.current) setVerification(res);
        } else if (sample.reason) {
          setGpsIssue(sample.reason);
        }
      } else {
        await runVerification(false, nextPolicy);
      }
    }
  }, [assignedShop.id, hasShopCoords, runVerification, syncSession]);

  useEffect(() => {
    void refreshPolicyAndState();
  }, [refreshPolicyAndState]);

  // Realtime sync for global master switch + this salon's override (with refresh fallback)
  useEffect(() => {
    const client = getSupabaseClient();
    const channel = client
      .channel(`staff-workforce-policy-${assignedShop.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'workforce_global_settings' },
        () => {
          void refreshPolicyAndState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'salon_geofencing_settings',
          filter: `shop_id=eq.${assignedShop.id}`
        },
        () => {
          void refreshPolicyAndState();
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [assignedShop.id, refreshPolicyAndState]);

  // Notify parent of operational access state (fail-closed if policy failed to load!)
  useEffect(() => {
    const checkedIn = Boolean(activeSession && !activeSession.check_out_at);
    if (policyError || !policy) {
      onVerificationStateChange?.({
        checkedIn,
        operationalAllowed: false,
        status: 'policy_error'
      });
      return;
    }
    if (!policy.effective_enabled) {
      onVerificationStateChange?.({
        checkedIn,
        operationalAllowed: true,
        status: 'restriction_off'
      });
      return;
    }
    const status =
      verification?.status ||
      activeSession?.verification_status ||
      (checkedIn ? 'verified' : 'unverified');
    const expOk =
      activeSession?.verification_expires_at &&
      Date.parse(activeSession.verification_expires_at) > nowMs;
    const operationalAllowed =
      checkedIn &&
      (status === 'verified' ||
        status === 'temp_approved' ||
        (status === 'warning' && Boolean(expOk)));

    onVerificationStateChange?.({ checkedIn, operationalAllowed, status });
  }, [activeSession, nowMs, onVerificationStateChange, policy, policyError, verification]);

  // Foreground-only recheck on app resume (only when restriction ON)
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void refreshPolicyAndState();
      }
    });
    return () => sub.remove();
  }, [refreshPolicyAndState]);

  // Periodic foreground recheck ONLY when restriction ON + auto_reverification ON + checked in
  useEffect(() => {
    if (
      !policy?.effective_enabled ||
      !autoReverifyEnabled ||
      !gpsEnabled ||
      !activeSession ||
      activeSession.check_out_at ||
      !hasShopCoords
    ) {
      return;
    }
    const id = setInterval(() => {
      if (AppState.currentState === 'active') {
        void runVerification(false);
      }
    }, recheckIntervalMs);
    return () => clearInterval(id);
  }, [
    activeSession,
    autoReverifyEnabled,
    gpsEnabled,
    hasShopCoords,
    policy?.effective_enabled,
    recheckIntervalMs,
    runVerification
  ]);

  const handleEnableLocation = async () => {
    setDisclosureVisible(false);
    setBusy(true);
    await runVerification(true);
    setBusy(false);
  };

  const handleManualCheckIn = async () => {
    if (busy) return;
    setBusy(true);
    const res = await checkInAtSalon(assignedShop.id);
    setBusy(false);
    if (!res.success) {
      trimlyAlert('Check-in Unavailable', res.message);
      return;
    }
    await syncSession();
    trimlyAlert(staffT('attendance.checked_in', language, 'Checked In'), res.message);
  };

  const handleVerifyOrCheckIn = async (performCheckIn: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const { sample } = await runVerification(false);
      if (sample && !sample.ok && sample.reason === 'permission_denied') {
        setDisclosureVisible(true);
        return;
      }
      if (performCheckIn) {
        const res = await checkInAtSalon(assignedShop.id, sample ?? undefined);
        if (!res.success) {
          trimlyAlert(
            staffT('attendance.checkin_failed', language, 'Check-in Unavailable'),
            res.message
          );
        } else {
          await syncSession();
          trimlyAlert(staffT('attendance.checked_in', language, 'Checked In'), res.message);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = () => {
    trimlyAlert(
      staffT('attendance.checkout_title', language, 'Check Out?'),
      staffT(
        'attendance.checkout_msg',
        language,
        'End your current shift at this salon? You can always check out from anywhere.'
      ),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: staffT('attendance.check_out', language, 'Check Out'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              const res = await checkOutFromSalon(assignedShop.id);
              setBusy(false);
              if (!res.success) {
                trimlyAlert('Cannot Check Out', res.message);
                return;
              }
              await syncSession();
              trimlyAlert(
                staffT('attendance.checked_out', language, 'Checked Out'),
                `${res.message}${res.totalWorkMinutes != null ? ` Total work: ${formatDurationHM(res.totalWorkMinutes)}.` : ''}`
              );
            })();
          }
        }
      ]
    );
  };

  const handleOpenDirections = () => {
    if (hasShopCoords) {
      const lat = assignedShop.latitude;
      const lng = assignedShop.longitude;
      const label = encodeURIComponent(assignedShop.name);
      const url =
        Platform.select({
          ios: `maps:0,0?q=${label}@${lat},${lng}`,
          android: `geo:0,0?q=${lat},${lng}(${label})`
        }) || `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
      void Linking.openURL(url).catch(() => undefined);
      return;
    }
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${assignedShop.name} ${assignedShop.address}`)}`
    ).catch(() => undefined);
  };

  const handleScannedQR = async (token: string) => {
    const res = await redeemSalonAttendanceQR(assignedShop.id, token);
    if (res.success) {
      setVerification({
        success: true,
        status: 'verified',
        verification_expires_at: res.verification_expires_at,
        message: res.message
      });
      await syncSession();
    }
    return res;
  };

  const liveWorkMinutes = useMemo(() => {
    if (!activeSession?.check_in_at) return 0;
    const calc = calculateShiftDurationMinutes(
      activeSession.check_in_at,
      activeSession.check_out_at,
      [],
      nowMs
    );
    return Math.max(0, calc.grossMinutes - (activeSession.total_break_minutes || 0));
  }, [activeSession, nowMs]);

  if (initializing) return null;

  // Fail-closed error banner (NEVER treat a database error as Master OFF)
  if (policyError) {
    return (
      <Card style={[styles.card, { borderColor: theme.colors.status.danger.border }]}>
        <ErrorBanner message={policyError} onRetry={() => void refreshPolicyAndState()} />
        {activeSession ? (
          <Button
            label={staffT('attendance.check_out', language, 'Check Out')}
            variant="danger"
            size="sm"
            onPress={handleCheckOut}
          />
        ) : null}
      </Card>
    );
  }

  // MASTER OFF / SALON OVERRIDE DISABLED: no location warnings, no GPS requests, manual attendance available
  if (restrictionDisabled) {
    const checkInLabel = activeSession?.check_in_at
      ? new Date(activeSession.check_in_at).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit'
        })
      : null;
    return (
      <Card style={[styles.card, { borderColor: theme.colors.border }]}>
        <View style={styles.headerRow}>
          <Ionicons name="time-outline" size={20} color={theme.colors.accent} />
          <View style={styles.flex}>
            <AppText variant="body" weight="800">
              {activeSession ? 'Attendance Active' : 'Manual Attendance'}
            </AppText>
            <AppText variant="caption" color="secondary">
              {activeSession && checkInLabel
                ? `Checked in at ${checkInLabel} · Working ${formatDurationHM(liveWorkMinutes)}`
                : 'Location verification is off. Check in manually to log your shift.'}
            </AppText>
          </View>
          <StatusPill
            label={activeSession ? (isOnBreak ? 'On Break' : 'Checked In') : 'Optional'}
            tone={activeSession ? (isOnBreak ? 'warning' : 'success') : 'neutral'}
          />
        </View>
        <View style={[styles.btnRow, layout.stack && { flexDirection: 'column' }]}>
          {!activeSession ? (
            <Button
              label="Manual Check In"
              variant="primary"
              size="sm"
              icon="log-in-outline"
              loading={busy}
              onPress={() => void handleManualCheckIn()}
              style={layout.stack ? undefined : styles.flex}
            />
          ) : (
            <>
              {isOnBreak && onResumeWork ? (
                <Button
                  label="Resume"
                  variant="primary"
                  size="sm"
                  icon="play-outline"
                  onPress={onResumeWork}
                  style={layout.stack ? undefined : styles.flex}
                />
              ) : onStartBreak ? (
                <Button
                  label="Start Break"
                  variant="outline"
                  size="sm"
                  icon="cafe-outline"
                  onPress={onStartBreak}
                  style={layout.stack ? undefined : styles.flex}
                />
              ) : null}
              <Button
                label={staffT('attendance.check_out', language, 'Check Out')}
                variant="danger"
                size="sm"
                icon="log-out-outline"
                loading={busy}
                onPress={handleCheckOut}
                style={layout.stack ? undefined : styles.flex}
              />
            </>
          )}
        </View>
      </Card>
    );
  }

  const effectiveStatus = !hasShopCoords
    ? 'missing_shop_location'
    : verification?.status || activeSession?.verification_status || 'unverified';
  const distanceText =
    typeof verification?.distance_m === 'number'
      ? `${formatDistanceShort(verification.distance_m)} from salon`
      : null;

  const isInside = effectiveStatus === 'verified' || effectiveStatus === 'temp_approved';
  const isWarning = effectiveStatus === 'warning';
  const isOutside = effectiveStatus === 'outside';

  if (disclosureVisible) {
    return (
      <Card
        style={[
          styles.card,
          { borderColor: theme.colors.accentBorder, backgroundColor: theme.colors.surface }
        ]}
      >
        <View style={styles.headerRow}>
          <Ionicons name="location-outline" size={20} color={theme.colors.accent} />
          <AppText variant="body" weight="800" style={styles.flex}>
            {staffT('attendance.location_title', language, 'Workplace Location Verification')}
          </AppText>
        </View>
        <AppText variant="caption" color="secondary">
          {LOCATION_PERMISSION_DISCLOSURE}
        </AppText>
        <AppText variant="micro" color="muted">
          Foreground only — Trimmly never tracks your location when off duty or logged out.
        </AppText>
        <View style={[styles.btnRow, layout.stack && { flexDirection: 'column' }]}>
          <Button
            label="Not Now"
            variant="outline"
            size="sm"
            onPress={() => setDisclosureVisible(false)}
          />
          <Button
            label={staffT('attendance.enable_location', language, 'Enable Location')}
            variant="primary"
            size="sm"
            loading={busy}
            onPress={() => void handleEnableLocation()}
            style={layout.stack ? undefined : styles.flex}
          />
        </View>
      </Card>
    );
  }

  // Case A: Checked in & verified / temp approved
  if (activeSession && isInside) {
    const checkInLabel = new Date(activeSession.check_in_at).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });
    return (
      <>
        <Card
          style={[
            styles.card,
            {
              borderColor: theme.colors.status.success.border,
              backgroundColor: theme.colors.status.success.bg
            }
          ]}
        >
          <View style={styles.headerRow}>
            <Ionicons name="checkmark-circle" size={20} color={theme.colors.status.success.solid} />
            <View style={styles.flex}>
              <AppText variant="body" weight="800">
                {effectiveStatus === 'temp_approved'
                  ? staffT('attendance.temp_approved', language, 'Temporarily Approved')
                  : staffT('attendance.inside_salon', language, 'Inside Salon')}
              </AppText>
              <AppText variant="caption" color="secondary">
                {assignedShop.name}
                {distanceText ? ` · ${distanceText}` : ''}
              </AppText>
            </View>
            <StatusPill
              label={isOnBreak ? 'On Break' : 'Checked In'}
              tone={isOnBreak ? 'warning' : 'success'}
            />
          </View>

          <View style={styles.metaRow}>
            <AppText variant="caption" color="secondary">
              Check-in:{' '}
              <AppText variant="caption" weight="700">
                {checkInLabel}
              </AppText>
            </AppText>
            <AppText variant="caption" color="secondary">
              Working:{' '}
              <AppText variant="caption" weight="700">
                {formatDurationHM(liveWorkMinutes)}
              </AppText>
            </AppText>
          </View>

          <View style={[styles.btnRow, layout.stack && { flexDirection: 'column' }]}>
            {isOnBreak && onResumeWork ? (
              <Button
                label="Resume"
                variant="primary"
                size="sm"
                icon="play-outline"
                onPress={onResumeWork}
                style={layout.stack ? undefined : styles.flex}
              />
            ) : onStartBreak ? (
              <Button
                label="Start Break"
                variant="outline"
                size="sm"
                icon="cafe-outline"
                onPress={onStartBreak}
                style={layout.stack ? undefined : styles.flex}
              />
            ) : null}
            <Button
              label={staffT('attendance.check_out', language, 'Check Out')}
              variant="danger"
              size="sm"
              icon="log-out-outline"
              loading={busy}
              onPress={handleCheckOut}
              style={layout.stack ? undefined : styles.flex}
            />
          </View>
        </Card>

        <AttendanceQRScannerModal
          visible={qrOpen}
          onClose={() => setQrOpen(false)}
          onScannedToken={handleScannedQR}
        />
        <TempAccessRequestSheet
          visible={tempReqOpen}
          shopId={assignedShop.id}
          shopName={assignedShop.name}
          approxDistanceM={verification?.distance_m ?? null}
          onClose={() => setTempReqOpen(false)}
          onSubmitted={() => void syncSession()}
        />
      </>
    );
  }

  // Case B: Missing salon coords or GPS / permission issue
  if (gpsEnabled && (!hasShopCoords || gpsIssue !== 'none')) {
    const title = !hasShopCoords
      ? staffT('attendance.missing_coords_title', language, 'Salon Location Missing')
      : gpsIssue === 'services_disabled'
        ? staffT('attendance.gps_disabled', language, 'Location Services Off')
        : gpsIssue === 'permission_denied'
          ? staffT('attendance.permission_needed', language, 'Location Permission Required')
          : staffT('attendance.gps_unavailable', language, 'Unable to Read Location');
    const body = !hasShopCoords
      ? staffT(
          'attendance.missing_coords',
          language,
          'Salon location has not been configured. Please ask your salon owner to set the salon GPS location.'
        )
      : gpsIssue === 'services_disabled'
        ? 'Turn on device GPS to verify that you are at your assigned salon.'
        : LOCATION_PERMISSION_DISCLOSURE;

    return (
      <>
        <Card
          style={[
            styles.card,
            {
              borderColor: theme.colors.status.warning.border,
              backgroundColor: theme.colors.status.warning.bg
            }
          ]}
        >
          <View style={styles.headerRow}>
            <Ionicons name="warning-outline" size={20} color={theme.colors.status.warning.solid} />
            <View style={styles.flex}>
              <AppText variant="body" weight="800">
                {title}
              </AppText>
              <AppText variant="caption" color="secondary">
                {body}
              </AppText>
            </View>
          </View>

          <View style={styles.wrapRow}>
            {gpsIssue === 'permission_denied' ? (
              <Button
                label={staffT('attendance.enable_location', language, 'Enable Location')}
                variant="primary"
                size="sm"
                loading={busy}
                onPress={() => setDisclosureVisible(true)}
              />
            ) : null}
            {gpsIssue === 'services_disabled' || gpsIssue === 'permission_denied' ? (
              <Button
                label={staffT('attendance.open_settings', language, 'Open Settings')}
                variant="outline"
                size="sm"
                onPress={() =>
                  void (
                    gpsIssue === 'services_disabled'
                      ? openDeviceLocationSettings()
                      : Linking.openSettings()
                  ).catch(() => undefined)
                }
              />
            ) : null}
            <Button
              label={staffT('attendance.try_again', language, 'Try Again')}
              variant="outline"
              size="sm"
              loading={busy}
              onPress={() => void handleVerifyOrCheckIn(false)}
            />
            {qrEnabled ? (
              <Button
                label={staffT('attendance.scan_qr', language, 'Scan Salon QR')}
                variant="outline"
                size="sm"
                icon="qr-code-outline"
                onPress={() => setQrOpen(true)}
              />
            ) : null}
            {tempApprovalEnabled ? (
              <Button
                label={staffT('attendance.request_approval', language, 'Request Owner Approval')}
                variant="ghost"
                size="sm"
                onPress={() => setTempReqOpen(true)}
              />
            ) : null}
            {activeSession ? (
              <Button
                label={staffT('attendance.check_out', language, 'Check Out')}
                variant="danger"
                size="sm"
                onPress={handleCheckOut}
              />
            ) : null}
          </View>
        </Card>

        <AttendanceQRScannerModal
          visible={qrOpen}
          onClose={() => setQrOpen(false)}
          onScannedToken={handleScannedQR}
        />
        <TempAccessRequestSheet
          visible={tempReqOpen}
          shopId={assignedShop.id}
          shopName={assignedShop.name}
          approxDistanceM={verification?.distance_m ?? null}
          onClose={() => setTempReqOpen(false)}
          onSubmitted={() => void syncSession()}
        />
      </>
    );
  }

  // Case C: Inside ready to check in / Warning / Outside / QR-only mode
  const cardBorder = isInside
    ? theme.colors.status.success.border
    : isWarning
      ? theme.colors.status.warning.border
      : isOutside
        ? theme.colors.status.danger.border
        : theme.colors.border;
  const cardBg = isInside
    ? theme.colors.status.success.bg
    : isWarning
      ? theme.colors.status.warning.bg
      : isOutside
        ? theme.colors.status.danger.bg
        : theme.colors.surface;
  const heading = isInside
    ? staffT('attendance.ready_to_checkin', language, 'Inside Salon · Ready to Check In')
    : isWarning
      ? staffT('attendance.warning_zone', language, 'Near Salon Boundary')
      : isOutside
        ? staffT('attendance.outside_salon', language, 'Outside Salon Area')
        : staffT('attendance.verify_prompt', language, 'Verify Workplace Location');

  return (
    <>
      <Card style={[styles.card, { borderColor: cardBorder, backgroundColor: cardBg }]}>
        <View style={styles.headerRow}>
          <Ionicons
            name={isInside ? 'checkmark-circle-outline' : 'navigate-circle-outline'}
            size={20}
            color={
              isInside
                ? theme.colors.status.success.solid
                : isWarning
                  ? theme.colors.status.warning.solid
                  : isOutside
                    ? theme.colors.status.danger.solid
                    : theme.colors.accent
            }
          />
          <View style={styles.flex}>
            <AppText variant="body" weight="800">
              {heading}
            </AppText>
            <AppText variant="caption" color="secondary">
              {distanceText
                ? `${distanceText}${verification?.allowed_radius_m ? ` (allowed ${formatDistanceShort(verification.allowed_radius_m)})` : ''}`
                : verification?.message || 'Check in to unlock salon queue operations.'}
            </AppText>
          </View>
          {activeSession ? (
            <StatusPill label="Checked In" tone={isWarning ? 'warning' : 'danger'} />
          ) : null}
        </View>

        <View style={styles.wrapRow}>
          {isInside && !activeSession ? (
            <Button
              label={staffT('attendance.check_in', language, 'Check In')}
              variant="primary"
              size="sm"
              icon="log-in-outline"
              loading={busy}
              onPress={() => void handleVerifyOrCheckIn(true)}
            />
          ) : gpsEnabled ? (
            <Button
              label={staffT('attendance.verify_again', language, 'Verify Location Again')}
              variant="primary"
              size="sm"
              icon="refresh-outline"
              loading={busy}
              onPress={() => void handleVerifyOrCheckIn(false)}
            />
          ) : null}
          {gpsEnabled ? (
            <Button
              label={staffT('attendance.directions', language, 'Get Directions')}
              variant="outline"
              size="sm"
              icon="navigate-outline"
              onPress={handleOpenDirections}
            />
          ) : null}
          {qrEnabled ? (
            <Button
              label={staffT('attendance.scan_qr', language, 'Scan Salon QR Code')}
              variant="outline"
              size="sm"
              icon="qr-code-outline"
              onPress={() => setQrOpen(true)}
            />
          ) : null}
          {tempApprovalEnabled ? (
            <Button
              label={staffT('attendance.request_approval', language, 'Request Owner Approval')}
              variant="ghost"
              size="sm"
              onPress={() => setTempReqOpen(true)}
            />
          ) : null}
          {activeSession ? (
            <Button
              label={staffT('attendance.check_out', language, 'Check Out')}
              variant="danger"
              size="sm"
              onPress={handleCheckOut}
            />
          ) : null}
        </View>
      </Card>

      <AttendanceQRScannerModal
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        onScannedToken={handleScannedQR}
      />
      <TempAccessRequestSheet
        visible={tempReqOpen}
        shopId={assignedShop.id}
        shopName={assignedShop.name}
        approxDistanceM={verification?.distance_m ?? null}
        onClose={() => setTempReqOpen(false)}
        onSubmitted={() => void syncSession()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    gap: 10,
    padding: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  metaRow: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  btnRow: {
    flexDirection: 'row',
    gap: 8
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  flex: {
    flex: 1,
    minWidth: 0
  }
});
