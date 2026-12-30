import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatAvailabilityLabel,
  formatMonthsExperience,
  formatWorkerRoleLabel,
  isValidWorkerId,
  JOINING_EXPIRY_OPTIONS,
  normalizeWorkerId,
  type ProfessionalProfileLookupResult,
  type Shop
} from '@quickcut/shared';
import {
  AppText,
  Avatar,
  Button,
  Card,
  ErrorBanner,
  FilterChips,
  ModalSheet,
  SalonLogo,
  SegmentedControl,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import {
  requestFullProfileAccess,
  searchWorkerById,
  sendJoiningRequest
} from '../../services/workerProfileService';
import { WorkerProfileTabs, type WorkerProfileTabKey } from './WorkerProfileTabs';

interface HireProfessionalModalProps {
  visible: boolean;
  activeShop: Shop;
  onClose: () => void;
  onInviteSent?: () => void;
}

const ROLE_OPTIONS = [
  { key: 'barber', label: 'Stylist' },
  { key: 'senior_barber', label: 'Senior Stylist' },
  { key: 'manager', label: 'Manager' },
  { key: 'receptionist', label: 'Receptionist' }
] as const;

export function HireProfessionalModal({
  visible,
  activeShop,
  onClose,
  onInviteSent
}: HireProfessionalModalProps) {
  const theme = useTheme();
  const [workerIdInput, setWorkerIdInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [result, setResult] = useState<ProfessionalProfileLookupResult | null>(null);
  const [activeTab, setActiveTab] = useState<WorkerProfileTabKey>('overview');
  const [requestingAccess, setRequestingAccess] = useState(false);

  // Joining Request Confirmation Step
  const [confirmMode, setConfirmMode] = useState(false);
  const [proposedRole, setProposedRole] = useState<
    'barber' | 'senior_barber' | 'manager' | 'receptionist'
  >('barber');
  const [inviteMessage, setInviteMessage] = useState('');
  const [validHours, setValidHours] = useState<number>(24);
  const [sendingInvite, setSendingInvite] = useState(false);

  const handleClose = () => {
    setConfirmMode(false);
    setSearchError(null);
    onClose();
  };

  const handleSearch = async () => {
    if (searching) return;
    const clean = normalizeWorkerId(workerIdInput);
    if (!isValidWorkerId(clean)) {
      setResult(null);
      setSearchError('Invalid Worker ID.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    setResult(null);
    setConfirmMode(false);
    setActiveTab('overview');

    const res = await searchWorkerById(clean, activeShop.id);
    setSearching(false);

    if (!res.success || !res.worker) {
      setSearchError(res.message || 'Worker not found or profile unavailable.');
      return;
    }
    setResult(res);
  };

  const handleRequestAccess = async () => {
    if (!result?.worker || requestingAccess) return;
    setRequestingAccess(true);
    const res = await requestFullProfileAccess(result.worker.worker_id, activeShop.id);
    setRequestingAccess(false);
    if (!res.success) {
      trimlyAlert('Request Failed', res.message);
      return;
    }
    setResult(prev => (prev ? { ...prev, access_status: 'pending' } : prev));
    trimlyAlert('Access Requested', res.message);
  };

  const handleSendInvite = async () => {
    if (!result?.worker || sendingInvite) return;
    setSendingInvite(true);
    const res = await sendJoiningRequest({
      workerId: result.worker.worker_id,
      shopId: activeShop.id,
      proposedRole,
      message: inviteMessage,
      validHours
    });
    setSendingInvite(false);
    if (!res.success) {
      trimlyAlert('Unable to Send', res.message);
      return;
    }
    trimlyAlert('Success', 'Joining request sent successfully.');
    setConfirmMode(false);
    setInviteMessage('');
    setResult(prev =>
      prev ? { ...prev, pending_joining_request_id: res.request_id ?? 'sent' } : prev
    );
    onInviteSent?.();
  };

  const worker = result?.worker;
  const ov = result?.overview;

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      title={confirmMode ? 'Send Joining Request' : 'Search Worker by ID'}
      subtitle={
        confirmMode
          ? `Invite ${worker?.full_name ?? ''} to ${activeShop.name}`
          : 'Find a Trimmly professional by permanent Worker ID'
      }
    >
      <View style={styles.scrollContent}>
          {confirmMode && worker ? (
            <View style={styles.stack}>
              <Card style={styles.confirmCard}>
                <View style={styles.salonRow}>
                  <SalonLogo name={activeShop.name} uri={activeShop.logo_url} size={44} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="body" weight="800">{activeShop.name}</AppText>
                    <AppText variant="caption" color="secondary" numberOfLines={2}>
                      {activeShop.address}
                    </AppText>
                  </View>
                </View>
                <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
                <View style={styles.salonRow}>
                  {worker.avatar_url ? (
                    <Image
                      source={{ uri: worker.avatar_url }}
                      style={styles.confirmAvatar}
                      resizeMode="cover"
                      accessibilityLabel={worker.full_name}
                    />
                  ) : (
                    <Avatar name={worker.full_name} size="md" variant="ink" />
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="body" weight="700">{worker.full_name}</AppText>
                    <AppText variant="caption" color="accent" weight="700">
                      {worker.worker_id}
                    </AppText>
                  </View>
                </View>
              </Card>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" weight="700" color="secondary">
                  Proposed Staff Role
                </AppText>
                <FilterChips
                  scrollable
                  options={ROLE_OPTIONS.map(r => ({ key: r.key, label: r.label }))}
                  value={proposedRole}
                  onChange={v =>
                    setProposedRole(v as 'barber' | 'senior_barber' | 'manager' | 'receptionist')
                  }
                />
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" weight="700" color="secondary">
                  Invitation Expiry
                </AppText>
                <FilterChips
                  scrollable
                  options={JOINING_EXPIRY_OPTIONS.map(o => ({
                    key: String(o.hours),
                    label: o.label
                  }))}
                  value={String(validHours)}
                  onChange={v => setValidHours(Number(v) || 24)}
                />
              </View>

              <View style={styles.fieldGroup}>
                <AppText variant="caption" weight="700" color="secondary">
                  Message (Optional)
                </AppText>
                <TextInput
                  value={inviteMessage}
                  onChangeText={setInviteMessage}
                  placeholder="Share why you'd love them on your team..."
                  placeholderTextColor={theme.colors.textMuted}
                  multiline
                  maxLength={400}
                  style={[
                    styles.messageInput,
                    {
                      color: theme.colors.text,
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surface
                    }
                  ]}
                />
              </View>

              <View style={styles.actionRow}>
                <Button
                  label="Back"
                  variant="outline"
                  onPress={() => setConfirmMode(false)}
                  disabled={sendingInvite}
                />
                <Button
                  label="Confirm & Send"
                  variant="primary"
                  icon="send-outline"
                  loading={sendingInvite}
                  onPress={() => void handleSendInvite()}
                  style={styles.flex}
                />
              </View>
            </View>
          ) : (
            <View style={styles.stack}>
              {/* Worker ID Search Box */}
              <View
                style={[
                  styles.searchWrap,
                  {
                    borderColor: theme.colors.borderStrong,
                    backgroundColor: theme.colors.surface
                  }
                ]}
              >
                <Ionicons name="search-outline" size={18} color={theme.colors.textMuted} />
                <TextInput
                  value={workerIdInput}
                  onChangeText={text => {
                    setWorkerIdInput(text);
                    if (searchError) setSearchError(null);
                  }}
                  placeholder="Enter Trimmly Worker ID"
                  placeholderTextColor={theme.colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="search"
                  onSubmitEditing={() => void handleSearch()}
                  style={[styles.searchInput, { color: theme.colors.text }]}
                  accessibilityLabel="Enter Trimmly Worker ID"
                />
                {workerIdInput.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      setWorkerIdInput('');
                      setResult(null);
                      setSearchError(null);
                    }}
                    hitSlop={8}
                    accessibilityLabel="Clear Worker ID"
                  >
                    <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              <Button
                label="Search Worker"
                variant="primary"
                icon="search"
                loading={searching}
                disabled={searching || !workerIdInput.trim()}
                onPress={() => void handleSearch()}
              />

              <AppText variant="micro" color="muted" align="center">
                Exact ID match only (e.g. TR-ST-100250). Private profiles remain protected.
              </AppText>

              {searchError ? (
                <ErrorBanner
                  message={searchError}
                  onRetry={() => void handleSearch()}
                />
              ) : null}

              {worker && result ? (
                <View style={styles.stack}>
                  {result.stats_unavailable ? (
                    <ErrorBanner
                      message="Unable to load performance statistics."
                      onRetry={() => void handleSearch()}
                    />
                  ) : null}

                  {result.already_member ? (
                    <Card style={[styles.memberNotice, { borderColor: theme.colors.accentBorder }]}>
                      <Ionicons name="information-circle" size={18} color={theme.colors.accent} />
                      <AppText variant="caption" weight="700" style={styles.flex}>
                        This worker is already a member of your salon.
                      </AppText>
                    </Card>
                  ) : null}

                  {/* Premium Dark Brown & Gold Professional Header */}
                  <View style={styles.heroCard}>
                    <View style={styles.heroTop}>
                      {worker.avatar_url ? (
                        <Image
                          source={{ uri: worker.avatar_url }}
                          style={styles.heroAvatar}
                          resizeMode="cover"
                          accessibilityLabel={worker.full_name}
                        />
                      ) : (
                        <Avatar
                          name={worker.full_name}
                          size="lg"
                          variant="accent"
                        />
                      )}
                      <View style={styles.heroMeta}>
                        <View style={styles.nameRow}>
                          <AppText
                            variant="subheading"
                            weight="800"
                            style={styles.heroWhite}
                            numberOfLines={1}
                          >
                            {worker.full_name}
                          </AppText>
                          {worker.is_verified ? (
                            <Ionicons name="checkmark-circle" size={16} color="#C9A968" />
                          ) : null}
                        </View>
                        <AppText variant="caption" weight="700" style={styles.heroGold}>
                          {worker.worker_id} · {formatWorkerRoleLabel(worker.designation)}
                        </AppText>
                        <View style={styles.heroBadges}>
                          <View style={styles.heroPill}>
                            <AppText variant="micro" weight="700" style={styles.heroGold}>
                              {ov?.professional_score != null
                                ? `${Math.round(ov.professional_score)}% Score`
                                : 'New'}
                            </AppText>
                          </View>
                          <View style={[styles.heroPill, styles.heroRatingPill]}>
                            {ov?.star_average != null ? (
                              <>
                                <AppText variant="micro" weight="700" style={styles.heroWhite}>
                                  {ov.star_average.toFixed(1)}
                                </AppText>
                                <Ionicons name="star" size={11} color="#C9A968" />
                                <AppText variant="micro" weight="700" style={styles.heroWhite}>
                                  ({ov.verified_review_count})
                                </AppText>
                              </>
                            ) : (
                              <AppText variant="micro" weight="700" style={styles.heroWhite}>
                                No ratings
                              </AppText>
                            )}
                          </View>
                          <View style={styles.heroPill}>
                            <AppText variant="micro" weight="600" style={styles.heroCream}>
                              {formatAvailabilityLabel(worker.availability_status)}
                            </AppText>
                          </View>
                        </View>
                      </View>
                    </View>

                    <View style={styles.statsStrip}>
                      <View style={styles.statCell}>
                        <AppText variant="body" weight="800" style={styles.heroWhite}>
                          {formatMonthsExperience(worker.verified_experience_months)}
                        </AppText>
                        <AppText variant="micro" style={styles.heroCream}>Experience</AppText>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statCell}>
                        <AppText variant="body" weight="800" style={styles.heroWhite}>
                          {worker.customers_served}
                        </AppText>
                        <AppText variant="micro" style={styles.heroCream}>Customers</AppText>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statCell}>
                        <AppText variant="body" weight="800" style={styles.heroWhite}>
                          {worker.shops_worked}
                        </AppText>
                        <AppText variant="micro" style={styles.heroCream}>Shops Worked</AppText>
                      </View>
                    </View>
                  </View>

                  {/* 4 Compact Tabs */}
                  <SegmentedControl
                    options={[
                      { key: 'overview', label: 'Overview' },
                      { key: 'skills', label: 'Skills' },
                      { key: 'history', label: 'History' },
                      { key: 'reviews', label: 'Reviews' }
                    ]}
                    value={activeTab}
                    onChange={next => setActiveTab(next as WorkerProfileTabKey)}
                  />

                  <WorkerProfileTabs
                    tab={activeTab}
                    data={result}
                    requestingAccess={requestingAccess}
                    onRequestAccess={() => void handleRequestAccess()}
                  />

                  {/* Primary Action: Invite to Salon / Already Joined / Invitation Pending */}
                  {result.already_member ? (
                    <Button
                      label="Already Joined"
                      variant="outline"
                      icon="checkmark-circle-outline"
                      disabled
                    />
                  ) : result.pending_joining_request_id ? (
                    <Button
                      label="Invitation Pending"
                      variant="outline"
                      icon="time-outline"
                      disabled
                    />
                  ) : (
                    <Button
                      label="Invite to Salon"
                      variant="primary"
                      icon="send-outline"
                      onPress={() => setConfirmMode(true)}
                    />
                  )}
                </View>
              ) : null}
            </View>
          )}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 16 },
  stack: { gap: 12 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 8
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 10
  },
  memberNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12
  },
  heroCard: {
    backgroundColor: '#381B15',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C9A968',
    padding: 14,
    gap: 12
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroMeta: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  heroPill: {
    backgroundColor: 'rgba(201, 169, 104, 0.16)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  heroRatingPill: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  heroWhite: { color: '#FFFFFF' },
  heroGold: { color: '#C9A968' },
  heroCream: { color: '#E7DAC6' },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    borderRadius: 12,
    paddingVertical: 10
  },
  statCell: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { width: 1, height: 24, backgroundColor: 'rgba(201, 169, 104, 0.35)' },
  confirmCard: { gap: 12, padding: 14 },
  salonRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { height: StyleSheet.hairlineWidth },
  fieldGroup: { gap: 6 },
  messageInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 84,
    textAlignVertical: 'top',
    fontSize: 14
  },
  confirmAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#C9A968'
  },
  heroAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#C9A968'
  },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }
});
