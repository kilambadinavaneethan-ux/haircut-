import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  StaffJoinCodeItem,
  StaffJoinCodeRole,
  createStaffJoinCode,
  formatShopJoinCode,
  listStaffJoinCodes,
  revokeStaffJoinCode
} from '@quickcut/shared';
import { ownerTheme } from '../theme';
import { SectionCard } from './SectionCard';

const ROLE_OPTIONS: { value: StaffJoinCodeRole; label: string }[] = [
  { value: 'barber', label: 'Barber' },
  { value: 'senior_barber', label: 'Senior' },
  { value: 'manager', label: 'Manager' }
];

const VALIDITY_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 60, label: '1 hour' },
  { minutes: 1440, label: '24 hours' },
  { minutes: 10080, label: '7 days' }
];

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getStatusPill(item: StaffJoinCodeItem) {
  switch (item.status) {
    case 'active':
      return {
        label: 'Active',
        textColor: ownerTheme.success,
        bgColor: ownerTheme.successBg,
        borderColor: ownerTheme.successBorder
      };
    case 'used':
      return {
        label: `Used by ${item.used_by_name || 'staff'}`,
        textColor: ownerTheme.accent,
        bgColor: ownerTheme.accentSoft,
        borderColor: ownerTheme.accentBorder
      };
    case 'expired':
      return {
        label: 'Expired',
        textColor: ownerTheme.warning,
        bgColor: ownerTheme.warningBg,
        borderColor: ownerTheme.warningBorder
      };
    case 'revoked':
      return {
        label: 'Revoked',
        textColor: ownerTheme.danger,
        bgColor: ownerTheme.dangerBg,
        borderColor: ownerTheme.dangerBorder
      };
  }
}

export interface SwitchCodesCardProps {
  shopId: string;
  shopName: string;
}

export function SwitchCodesCard({ shopId, shopName }: SwitchCodesCardProps) {
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<StaffJoinCodeRole>('barber');
  const [validMinutes, setValidMinutes] = useState<number>(1440);

  const [codes, setCodes] = useState<StaffJoinCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  const [generated, setGenerated] = useState<{
    code: string;
    expiresAt: string;
    label: string | null;
  } | null>(null);

  const loadCodes = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await listStaffJoinCodes(shopId);
    if (!res.success) {
      setErrorMsg(res.message || 'Could not load shop switch codes.');
    } else {
      setCodes(res.codes);
    }
    setLoading(false);
  }, [shopId]);

  useEffect(() => {
    setGenerated(null);
    setCopiedJustNow(false);
    setErrorMsg(null);
    void loadCodes();
  }, [loadCodes]);

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg(null);
    setCopiedJustNow(false);

    const res = await createStaffJoinCode({
      shopId,
      validMinutes,
      label: label.trim() || null,
      staffRole: role
    });

    if (!res.success || !res.code || !res.expires_at) {
      setErrorMsg(res.message || 'Could not generate shop switch code.');
      setGenerating(false);
      return;
    }

    setGenerated({
      code: res.code,
      expiresAt: res.expires_at,
      label: res.label ?? null
    });
    setLabel('');
    setGenerating(false);
    await loadCodes();
  };

  const handleCopyCode = async () => {
    if (!generated) return;
    await Clipboard.setStringAsync(formatShopJoinCode(generated.code));
    setCopiedJustNow(true);
    setTimeout(() => setCopiedJustNow(false), 2000);
  };

  const handleShareCode = async () => {
    if (!generated) return;
    const formatted = formatShopJoinCode(generated.code);
    try {
      await Share.share({
        message: `QuickCut Staff Switch Code for ${shopName}: ${formatted} (expires ${formatDateTime(
          generated.expiresAt
        )}). Enter this one-time code in the Staff App.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
    }
  };

  const handleRevoke = (item: StaffJoinCodeItem) => {
    Alert.alert(
      'Revoke Switch Code',
      `Revoke this one-time code${item.label ? ` (${item.label})` : ''}? It will stop working immediately.`,
      [
        { text: 'Keep Active', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            setRevokingId(item.id);
            setErrorMsg(null);
            const res = await revokeStaffJoinCode(item.id);
            if (!res.success) {
              setErrorMsg(res.message || 'Could not revoke this code.');
            } else {
              await loadCodes();
            }
            setRevokingId(null);
          }
        }
      ]
    );
  };

  return (
    <SectionCard
      title="Shop switch codes"
      subtitle="Generate one-time codes for barbers switching to this shop."
      rightSlot={
        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={() => void loadCodes()}
          activeOpacity={0.8}
          accessibilityLabel="Refresh codes"
        >
          <Ionicons name="refresh" size={16} color={ownerTheme.textSecondary} />
        </TouchableOpacity>
      }
    >
      {/* Form */}
      <Text style={styles.fieldLabel}>LABEL (OPTIONAL)</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. For Sam"
        placeholderTextColor={ownerTheme.textMuted}
        value={label}
        onChangeText={setLabel}
        editable={!generating}
      />

      <Text style={styles.fieldLabel}>STAFF ROLE</Text>
      <View style={styles.chipRow}>
        {ROLE_OPTIONS.map((opt) => {
          const active = role === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setRole(opt.value)}
              disabled={generating}
              activeOpacity={0.85}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.fieldLabel}>VALID FOR</Text>
      <View style={styles.chipRow}>
        {VALIDITY_OPTIONS.map((opt) => {
          const active = validMinutes === opt.minutes;
          return (
            <TouchableOpacity
              key={opt.minutes}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setValidMinutes(opt.minutes)}
              disabled={generating}
              activeOpacity={0.85}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity
        style={[styles.generateBtn, generating && styles.btnDisabled]}
        onPress={handleGenerate}
        disabled={generating}
        activeOpacity={0.85}
      >
        {generating ? (
          <ActivityIndicator size="small" color={ownerTheme.accentText} />
        ) : (
          <>
            <Ionicons
              name="key-outline"
              size={17}
              color={ownerTheme.accentText}
            />
            <Text style={styles.generateBtnText}>Generate Switch Code</Text>
          </>
        )}
      </TouchableOpacity>

      {/* Error */}
      {errorMsg ? (
        <View style={styles.errorBox}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={ownerTheme.danger}
          />
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* One-time reveal box */}
      {generated ? (
        <View style={styles.revealCard}>
          <Text style={styles.revealCode} selectable>
            {formatShopJoinCode(generated.code)}
          </Text>
          {generated.label ? (
            <Text style={styles.revealLabel}>For: {generated.label}</Text>
          ) : null}

          <View style={styles.revealActions}>
            <TouchableOpacity
              style={styles.copyBtn}
              onPress={handleCopyCode}
              activeOpacity={0.85}
            >
              <Ionicons
                name={copiedJustNow ? 'checkmark' : 'copy-outline'}
                size={15}
                color={ownerTheme.accentText}
              />
              <Text style={styles.copyBtnText}>
                {copiedJustNow ? 'Copied' : 'Copy'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shareBtn}
              onPress={handleShareCode}
              activeOpacity={0.85}
            >
              <Ionicons
                name="share-social-outline"
                size={15}
                color={ownerTheme.accent}
              />
              <Text style={styles.shareBtnText}>Share</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.warningText}>
            Shown only once. Whoever enters this code becomes staff of this shop. Share it only with the barber. It works once and expires at{' '}
            {formatDateTime(generated.expiresAt)}.
          </Text>
        </View>
      ) : null}

      {/* History List */}
      <View style={styles.listDivider} />
      <Text style={styles.listHeading}>Recent codes ({codes.length})</Text>

      {loading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color={ownerTheme.accent} />
          <Text style={styles.stateText}>Loading codes...</Text>
        </View>
      ) : codes.length === 0 ? (
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>
            No switch codes generated for this shop yet.
          </Text>
        </View>
      ) : (
        codes.map((item) => {
          const pill = getStatusPill(item);
          const isRevoking = revokingId === item.id;

          return (
            <View key={item.id} style={styles.codeRow}>
              <View style={styles.codeRowTop}>
                <View style={styles.codeMetaLeft}>
                  <Text style={styles.codeRowLabel}>
                    {item.label || 'One-time code'}
                  </Text>
                  <Text style={styles.codeRowRole}>
                    Role: {item.staff_role.replace('_', ' ')}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: pill.bgColor,
                      borderColor: pill.borderColor
                    }
                  ]}
                >
                  <Text
                    style={[styles.statusPillText, { color: pill.textColor }]}
                  >
                    {pill.label}
                  </Text>
                </View>
              </View>

              <View style={styles.codeRowBottom}>
                <Text style={styles.codeTime}>
                  Created {formatDateTime(item.created_at)} • Expires{' '}
                  {formatDateTime(item.expires_at)}
                </Text>
                {item.status === 'active' ? (
                  <TouchableOpacity
                    style={styles.revokeBtn}
                    onPress={() => handleRevoke(item)}
                    disabled={isRevoking}
                    activeOpacity={0.8}
                  >
                    {isRevoking ? (
                      <ActivityIndicator
                        size="small"
                        color={ownerTheme.danger}
                      />
                    ) : (
                      <Text style={styles.revokeBtnText}>Revoke</Text>
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.surface2,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: ownerTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 6,
    marginTop: 4
  },
  input: {
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: ownerTheme.textPrimary,
    marginBottom: 10
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10
  },
  chip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    alignItems: 'center'
  },
  chipActive: {
    backgroundColor: ownerTheme.accentSoft,
    borderColor: ownerTheme.accent
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  chipTextActive: {
    color: ownerTheme.accent
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
    paddingVertical: 13,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  btnDisabled: {
    opacity: 0.55
  },
  generateBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  revealCard: {
    marginTop: 14,
    padding: 16,
    borderRadius: ownerTheme.radii.lg,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.accent,
    alignItems: 'center'
  },
  revealCode: {
    fontSize: 28,
    fontWeight: '900',
    color: ownerTheme.accent,
    letterSpacing: 3,
    fontVariant: ['tabular-nums']
  },
  revealLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary,
    marginTop: 4
  },
  revealActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    width: '100%'
  },
  copyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  copyBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accent
  },
  warningText: {
    marginTop: 12,
    fontSize: 11,
    color: ownerTheme.warning,
    lineHeight: 16,
    textAlign: 'center'
  },
  listDivider: {
    height: 1,
    backgroundColor: ownerTheme.borderSubtle,
    marginVertical: 14
  },
  listHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: ownerTheme.textSecondary,
    marginBottom: 8
  },
  stateBox: {
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6
  },
  stateText: {
    fontSize: 12,
    color: ownerTheme.textMuted,
    textAlign: 'center'
  },
  codeRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: ownerTheme.borderSubtle
  },
  codeRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  codeMetaLeft: {
    flex: 1,
    minWidth: 0
  },
  codeRowLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textPrimary
  },
  codeRowRole: {
    fontSize: 11,
    color: ownerTheme.textMuted,
    marginTop: 2,
    textTransform: 'capitalize'
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800'
  },
  codeRowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6
  },
  codeTime: {
    flex: 1,
    fontSize: 11,
    color: ownerTheme.textMuted
  },
  revokeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder
  },
  revokeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.danger
  }
});
