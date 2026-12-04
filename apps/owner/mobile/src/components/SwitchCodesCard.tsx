import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { StaffJoinCodeItem, StaffJoinCodeRole, formatShopJoinCode } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorBanner,
  IconButton,
  Input,
  SectionCard,
  showConfirmDialog,
  useTheme
} from '@quickcut/ui';
import {
  fetchShopJoinCodes,
  generateOwnerJoinCode,
  revokeOwnerJoinCode
} from '../services/ownerOperationsService';
import { SwitchCodesList } from './SwitchCodesList';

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

export interface SwitchCodesCardProps {
  shopId: string;
  shopName: string;
}

export function SwitchCodesCard({ shopId, shopName }: SwitchCodesCardProps) {
  const theme = useTheme();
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
    const res = await fetchShopJoinCodes(shopId);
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

    const res = await generateOwnerJoinCode({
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
    showConfirmDialog({
      title: 'Revoke Switch Code',
      message: `Revoke this one-time code${
        item.label ? ` (${item.label})` : ''
      }? It will stop working immediately.`,
      confirmLabel: 'Revoke',
      cancelLabel: 'Keep Active',
      destructive: true,
      onConfirm: async () => {
        setRevokingId(item.id);
        setErrorMsg(null);
        const res = await revokeOwnerJoinCode(item.id);
        if (!res.success) {
          setErrorMsg(res.message || 'Could not revoke this code.');
        } else {
          await loadCodes();
        }
        setRevokingId(null);
      }
    });
  };

  return (
    <SectionCard
      title="Shop switch codes"
      subtitle="Generate one-time codes for barbers switching to this shop."
      rightAction={
        <IconButton
          icon="refresh"
          variant="subtle"
          accessibilityLabel="Refresh codes"
          onPress={() => void loadCodes()}
        />
      }
    >
      <View style={styles.formGap}>
        <Input
          label="Label (Optional)"
          placeholder="e.g. For Sam"
          value={label}
          onChangeText={setLabel}
          editable={!generating}
        />

        <View style={styles.groupGap}>
          <AppText variant="micro" color="muted" weight="700">
            STAFF ROLE
          </AppText>
          <View style={styles.chipRow}>
            {ROLE_OPTIONS.map(opt => (
              <Chip
                key={opt.value}
                label={opt.label}
                selected={role === opt.value}
                disabled={generating}
                onPress={() => setRole(opt.value)}
              />
            ))}
          </View>
        </View>

        <View style={styles.groupGap}>
          <AppText variant="micro" color="muted" weight="700">
            VALID FOR
          </AppText>
          <View style={styles.chipRow}>
            {VALIDITY_OPTIONS.map(opt => (
              <Chip
                key={opt.minutes}
                label={opt.label}
                selected={validMinutes === opt.minutes}
                disabled={generating}
                onPress={() => setValidMinutes(opt.minutes)}
              />
            ))}
          </View>
        </View>

        <Button
          label="Generate Switch Code"
          variant="primary"
          icon="key-outline"
          loading={generating}
          fullWidth
          onPress={handleGenerate}
        />

        {errorMsg ? <ErrorBanner message={errorMsg} onRetry={loadCodes} /> : null}

        {generated ? (
          <Card
            style={[
              styles.revealCard,
              {
                backgroundColor: theme.colors.ink,
                borderColor: theme.colors.accent
              }
            ]}
          >
            <AppText variant="title" color="accent" weight="800" align="center" selectable>
              {formatShopJoinCode(generated.code)}
            </AppText>
            {generated.label ? (
              <AppText variant="caption" color="onInk" align="center">
                For: {generated.label}
              </AppText>
            ) : null}

            <View style={styles.revealActions}>
              <Button
                label={copiedJustNow ? 'Copied' : 'Copy'}
                variant="accent"
                size="sm"
                icon={copiedJustNow ? 'checkmark' : 'copy-outline'}
                onPress={handleCopyCode}
                style={styles.revealBtn}
              />
              <Button
                label="Share"
                variant="outline"
                size="sm"
                icon="share-social-outline"
                onPress={handleShareCode}
                style={styles.revealBtn}
              />
            </View>

            <AppText variant="micro" color="onInk" align="center" style={styles.warningNote}>
              Shown only once. Whoever enters this code becomes staff of this shop. Works once and
              expires at {formatDateTime(generated.expiresAt)}.
            </AppText>
          </Card>
        ) : null}

        <View style={[styles.divider, { backgroundColor: theme.colors.borderSubtle }]} />

        <AppText variant="body" weight="700">
          Recent codes ({codes.length})
        </AppText>

        <SwitchCodesList
          codes={codes}
          loading={loading}
          revokingId={revokingId}
          onRevoke={handleRevoke}
        />
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  groupGap: {
    gap: 8
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  revealCard: {
    gap: 10
  },
  revealActions: {
    flexDirection: 'row',
    gap: 10
  },
  revealBtn: {
    flex: 1
  },
  warningNote: {
    opacity: 0.85,
    lineHeight: 16
  },
  divider: {
    height: 1,
    marginVertical: 4
  }
});
