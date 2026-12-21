import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  calculateShiftDurationMinutes,
  formatDurationHM,
  LOCATION_PERMISSION_DISCLOSURE,
  type Language,
  type Shop
} from '@quickcut/shared';
import { AppText, Button, Card, StatusPill, useTheme } from '@quickcut/ui';
import { AttendanceQRScannerModal } from './AttendanceQRScannerModal';
import { TempAccessRequestSheet } from './TempAccessRequestSheet';
import {
  captureForegroundLocation,
  checkInAtSalon,
  checkOutFromSalon,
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

const RECHECK_INTERVAL_MS = 5 * 60 * 1000;

export function WorkplaceVerificationCard({
  assignedShop,
  language,
  isOnBreak,
  onStartBreak,
  onResumeWork,
  onVerificationStateChange
}: WorkplaceVerificationCardProps) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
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
    setInitializing(false);
    return today;
  }, []);

  const runVerification = useCallback(
    async (requestPermission = false): Promise<{
      sample: CapturedGpsSample | null;
      result: VerificationResult | null;
    }> => {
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
    [assignedShop.id, hasShopCoords, language, syncSession]
  );

  // Notify parent of operational access state
  useEffect(() => {
    const checkedIn = Boolean(activeSession && !activeSession.check_out_at);
    const status =
      verification?.status || activeSession?.verification_status || (checkedIn ? 'verified' : 'unverified');
    const geofencingDisabled = Boolean(verification?.geofencing_disabled);
    const expOk =
      activeSession?.verification_expires_at &&
      Date.parse(activeSession.verification_expires_at) > nowMs;
    const operationalAllowed =
      geofencingDisabled ||
      (checkedIn &&
        (status === 'verified' ||
          status === 'temp_approved' ||
          (status === 'warning' && Boolean(expOk))));

    onVerificationStateChange?.({ checkedIn, operationalAllowed, status });
  }, [activeSession, nowMs, onVerificationStateChange, verification]);

  // Initial load (does NOT force OS permission prompt before disclosure)
  useEffect(() => {
    void (async () => {
      const today = await syncSession();
      if (!mountedRef.current) return;
      if (hasShopCoords) {
        const sample = await captureForegroundLocation(false);
        if (!mountedRef.current) return;
        if (sample.ok) {
          setGpsIssue('none');
          const res = await verifyWorkplaceLocation(assignedShop.id, sample);
          if (mountedRef.current) setVerification(res);
        } else if (sample.reason && today) {
          setGpsIssue(sample.reason);
        }
      }
    })();
  }, [assignedShop.id, hasShopCoords, syncSession]);

  // Foreground-only recheck on app resume & 5-minute interval while checked in
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && hasShopCoords) {
        void runVerification(false);
      }
    });
    return () => sub.remove();
  }, [hasShopCoords, runVerification]);

  useEffect(() => {
    if (!activeSession || activeSession.check_out_at || !hasShopCoords) return;
    const id = setInterval(() => {
      if (AppState.currentState === 'active') {
        void runVerification(false);
      }
    }, RECHECK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [activeSession, hasShopCoords, runVerification]);

  const handleEnableLocation = async () => {
    setDisclosureVisible(false);
    setBusy(true);
    await runVerification(true);
    setBusy(false);
  };

  const handleVerifyOrCheckIn = async (performCheckIn: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const { sample, result } = await runVerification(false);
      if (sample && !sample.ok && sample.reason === 'permission_denied') {
        setDisclosureVisible(true);
        return;
      }
      if (performCheckIn) {
        const res = await checkInAtSalon(assignedShop.id, sample ?? undefined);
        if (!res.success) {
          Alert.alert(
            staffT('attendance.checkin_failed', language, 'Check-in Unavailable'),
            res.message
          );
        } else {
          await syncSession();
          Alert.alert(
            staffT('attendance.checked_in', language, 'Checked In'),
            res.message
          );
        }
      } else if (result?.message) {
        // Silent card update when result already renders inline
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = () => {
    Alert.alert(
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
                Alert.alert('Cannot Check Out', res.message);
                return;
              }
              await syncSession();
              Alert.alert(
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

  const handleOpenSettings = () => {
    void Linking.openSettings().catch(() => undefined);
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

  const effectiveStatus = !hasShopCoords
    ? 'missing_shop_location'
    : verification?.status || activeSession?.verification_status || 'unverified';
  const distanceText =
    typeof verification?.distance_m === 'number'
      ? `${verification.distance_m} m from salon`
      : null;

  const isInside =
    effectiveStatus === 'verified' ||
    effectiveStatus === 'temp_approved' ||
    Boolean(verification?.geofencing_disabled);
  const isWarning = effectiveStatus === 'warning';
  const isOutside = effectiveStatus === 'outside';

  if (initializing) return null;

  // Disclosure before requesting OS foreground location permission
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
          Foreground only — Trimly never tracks your location when off duty or logged out.
        </AppText>
        <View style={styles.btnRow}>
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
            style={styles.flex}
          />
        </View>
      </Card>
    );
  }

  // Case A: Checked in and verified / temp approved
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
            <Ionicons
              name="checkmark-circle"
              size={20}
              color={theme.colors.status.success.solid}
            />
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
              Check-in: <AppText variant="caption" weight="700">{checkInLabel}</AppText>
            </AppText>
            <AppText variant="caption" color="secondary">
              Working: <AppText variant="caption" weight="700">{formatDurationHM(liveWorkMinutes)}</AppText>
            </AppText>
          </View>

          <View style={styles.btnRow}>
            {isOnBreak && onResumeWork ? (
              <Button
                label="Resume"
                variant="primary"
                size="sm"
                icon="play-outline"
                onPress={onResumeWork}
                style={styles.flex}
              />
            ) : onStartBreak ? (
              <Button
                label="Start Break"
                variant="outline"
                size="sm"
                icon="cafe-outline"
                onPress={onStartBreak}
                style={styles.flex}
              />
            ) : null}
            <Button
              label={staffT('attendance.check_out', language, 'Check Out')}
              variant="danger"
              size="sm"
              icon="log-out-outline"
              loading={busy}
              onPress={handleCheckOut}
              style={styles.flex}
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
  if (!hasShopCoords || gpsIssue !== 'none') {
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
                onPress={handleOpenSettings}
              />
            ) : null}
            <Button
              label={staffT('attendance.try_again', language, 'Try Again')}
              variant="outline"
              size="sm"
              loading={busy}
              onPress={() => void handleVerifyOrCheckIn(false)}
            />
            <Button
              label={staffT('attendance.scan_qr', language, 'Scan Salon QR')}
              variant="outline"
              size="sm"
              icon="qr-code-outline"
              onPress={() => setQrOpen(true)}
            />
            <Button
              label={staffT('attendance.request_approval', language, 'Request Owner Approval')}
              variant="ghost"
              size="sm"
              onPress={() => setTempReqOpen(true)}
            />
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

  // Case C: Ready to check in (inside salon), Warning zone, or Outside salon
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
                ? `${distanceText}${verification?.allowed_radius_m ? ` (allowed ${verification.allowed_radius_m} m)` : ''}`
                : verification?.message || 'Check in to unlock salon queue operations.'}
            </AppText>
          </View>
          {activeSession ? <StatusPill label="Checked In" tone={isWarning ? 'warning' : 'danger'} /> : null}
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
          ) : (
            <Button
              label={staffT('attendance.verify_again', language, 'Verify Location Again')}
              variant="primary"
              size="sm"
              icon="refresh-outline"
              loading={busy}
              onPress={() => void handleVerifyOrCheckIn(false)}
            />
          )}
          <Button
            label={staffT('attendance.directions', language, 'Get Directions')}
            variant="outline"
            size="sm"
            icon="navigate-outline"
            onPress={handleOpenDirections}
          />
          <Button
            label={staffT('attendance.scan_qr', language, 'Scan Salon QR Code')}
            variant="outline"
            size="sm"
            icon="qr-code-outline"
            onPress={() => setQrOpen(true)}
          />
          <Button
            label={staffT('attendance.request_approval', language, 'Request Owner Approval')}
            variant="ghost"
            size="sm"
            onPress={() => setTempReqOpen(true)}
          />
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
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8
  },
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
