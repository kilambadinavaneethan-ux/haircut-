import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { type Shop } from '@quickcut/shared';
import { AppText, Button, Input, ModalSheet, useTheme } from '@quickcut/ui';
import { type ShopConfirmActionType } from './ShopManageSheet';
import { hasValidShopCoordinates } from './shopFilters';

interface ShopActionConfirmModalProps {
  shop: Shop | null;
  action: ShopConfirmActionType | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (shop: Shop, action: ShopConfirmActionType, reason?: string) => Promise<void>;
}

export function ShopActionConfirmModal({
  shop,
  action,
  submitting,
  onClose,
  onConfirm
}: ShopActionConfirmModalProps) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (shop && action) {
      setReason('');
      setErrorMsg(null);
    }
  }, [action, shop]);

  if (!shop || !action) {
    return (
      <ModalSheet visible={false} onClose={onClose}>
        <View />
      </ModalSheet>
    );
  }

  const missingCoords = !hasValidShopCoordinates(shop);

  let title = '';
  let message = '';
  let confirmLabel = 'Confirm';
  let confirmVariant: 'accent' | 'danger' | 'primary' = 'primary';
  let showReasonInput = false;
  let reasonRequired = false;
  let reasonPlaceholder = 'Optional reason...';

  switch (action) {
    case 'suspend':
      title = 'Suspend Salon';
      message = 'Are you sure you want to suspend this salon?';
      confirmLabel = 'Suspend Salon';
      confirmVariant = 'danger';
      showReasonInput = true;
      reasonRequired = false;
      reasonPlaceholder = 'Reason for suspension (optional)...';
      break;
    case 'reject':
      title = 'Reject Salon';
      message = 'Reject this salon registration? Please enter a reason for the audit log.';
      confirmLabel = 'Reject Salon';
      confirmVariant = 'danger';
      showReasonInput = true;
      reasonRequired = true;
      reasonPlaceholder = 'Reason for rejection (required)...';
      break;
    case 'approve':
      title = 'Approve Salon';
      message = missingCoords
        ? 'Approve this salon for customer discovery? Note: GPS location is not configured yet, so it will not appear on the customer map until updated.'
        : 'Approve this salon for customer discovery?';
      confirmLabel = 'Approve';
      confirmVariant = 'accent';
      break;
    case 'reinstate':
      title = 'Reactivate Salon';
      message = 'Approve this salon for customer discovery?';
      confirmLabel = 'Reactivate';
      confirmVariant = 'accent';
      break;
    case 'pause_queue':
      title = 'Pause Queue';
      message = 'Pause new queue bookings for this salon?';
      confirmLabel = 'Pause Queue';
      confirmVariant = 'primary';
      break;
    case 'resume_queue':
      title = 'Resume Queue';
      message = 'Resume new queue bookings for this salon?';
      confirmLabel = 'Resume Queue';
      confirmVariant = 'accent';
      break;
  }

  const handlePressConfirm = () => {
    if (submitting) return;
    if (reasonRequired && !reason.trim()) {
      setErrorMsg('Please provide a reason before rejecting this salon.');
      return;
    }
    setErrorMsg(null);
    void onConfirm(shop, action, reason.trim() || undefined);
  };

  return (
    <ModalSheet
      visible={!!shop && !!action}
      onClose={submitting ? () => undefined : onClose}
      title={title}
      subtitle={shop.name}
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={submitting}
            onPress={onClose}
            style={styles.footerBtn}
          />
          <Button
            label={submitting ? 'Updating...' : confirmLabel}
            variant={confirmVariant}
            disabled={submitting}
            onPress={handlePressConfirm}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <AppText variant="body" color="primary" weight="600">
          {message}
        </AppText>

        <View
          style={[
            styles.salonBanner,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.borderSubtle
            }
          ]}
        >
          <AppText variant="caption" weight="700" color="primary">
            {shop.name}
          </AppText>
          <AppText variant="micro" color="secondary" numberOfLines={2}>
            {shop.address}
          </AppText>
        </View>

        {showReasonInput ? (
          <Input
            label={reasonRequired ? 'Reason (Required)' : 'Reason (Optional)'}
            value={reason}
            onChangeText={val => {
              setReason(val);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={reasonPlaceholder}
            multiline
            numberOfLines={3}
            editable={!submitting}
          />
        ) : null}

        {errorMsg ? (
          <AppText variant="caption" weight="600" color="danger">
            {errorMsg}
          </AppText>
        ) : null}

        {submitting ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={theme.colors.accent} />
            <AppText variant="caption" color="secondary">
              Saving changes...
            </AppText>
          </View>
        ) : null}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
    paddingVertical: 4
  },
  salonBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  footerBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0, minHeight: 48 }
});
