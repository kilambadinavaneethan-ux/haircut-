import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../AppText';
import { Button } from '../Button';
import { Card } from '../Card';
import { ModalSheet } from '../ModalSheet';
import { useTrimlyPopup } from './TrimlyPopupProvider';
import {
  TrimlyActionSheet,
  TrimlyFormModal,
  TrimlyQRCodeModal,
  TrimlySelectionSheet
} from './TrimlySheets';

/**
 * Development-only Trimmly Popup Preview Gallery.
 * Returns null in production builds (__DEV__ === false).
 */
export function PopupPreviewGallery() {
  const popup = useTrimlyPopup();
  const [smallSheet, setSmallSheet] = useState(false);
  const [largeSheet, setLargeSheet] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [actionOpen, setActionOpen] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [selected, setSelected] = useState<string>('en');

  if (!__DEV__) return null;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <AppText variant="title" weight="800" color="ink">
        Popup Preview Gallery (Dev)
      </AppText>
      <Card style={styles.card}>
        <Button
          label="Success Dialog"
          onPress={() =>
            popup.success(
              'Booking Confirmed',
              'Your appointment has been successfully confirmed.',
              { buttonLabel: 'View Booking' }
            )
          }
        />
        <Button
          label="Error Dialog"
          variant="outline"
          onPress={() =>
            popup.error(
              'Unable to Load Profile',
              'Something went wrong while loading your profile. Please try again.',
              { referenceId: 'ERR-DEMO-102', onRetry: () => undefined }
            )
          }
        />
        <Button
          label="Warning Dialog"
          variant="outline"
          onPress={() =>
            popup.warning(
              'Large Radius Selected',
              'A larger radius allows staff to perform salon operations farther away from the workplace.'
            )
          }
        />
        <Button
          label="Info Dialog"
          variant="outline"
          onPress={() =>
            popup.info(
              'Convenience Fee Info',
              'Sorry for the extra charge! This small fee helps us maintain and improve Trimmly.'
            )
          }
        />
        <Button
          label="Confirm Dialog"
          variant="primary"
          onPress={() =>
            popup.confirm({
              title: 'Enable Location Restriction?',
              message: 'Staff members will verify workplace location before operations.',
              confirmLabel: 'Enable',
              onConfirm: () => undefined
            })
          }
        />
        <Button
          label="Destructive Confirm"
          variant="danger"
          onPress={() =>
            popup.confirm({
              title: 'Remove Staff Member?',
              message:
                'This staff member will lose access to your salon. Their professional history will be preserved.',
              confirmLabel: 'Remove Staff',
              destructive: true,
              icon: 'person-remove-outline',
              onConfirm: () => undefined
            })
          }
        />
        <Button
          label="Long Tamil Text Dialog"
          variant="outline"
          onPress={() =>
            popup.info(
              'வசதிக் கட்டணம் தகவல்',
              'கூடுதல் கட்டணத்திற்கு மன்னிக்கவும்! இந்தச் சிறிய கட்டணம் Trimmly செயலியைப் பராமரிக்கவும் மேம்படுத்தவும் உதவுகிறது. உங்கள் ஆதரவுக்கு நன்றி.'
            )
          }
        />
      </Card>

      <Card style={styles.card}>
        <Button
          label="Toast Success (2.5s)"
          onPress={() => popup.toast('Profile updated', 'success')}
        />
        <Button
          label="Toast Info (3s)"
          variant="outline"
          onPress={() => popup.toast('Address copied', 'info')}
        />
        <Button
          label="Toast Warning (4s)"
          variant="outline"
          onPress={() => popup.toast('Weak GPS accuracy', 'warning')}
        />
        <Button
          label="Toast Error (5s) + Undo"
          variant="outline"
          onPress={() =>
            popup.toast('Removed from favourites', 'error', {
              actionLabel: 'Undo',
              onAction: () => undefined
            })
          }
        />
        <Button
          label="Loading Dialog (2s)"
          variant="outline"
          onPress={() => {
            popup.showLoading('Generating QR code...');
            setTimeout(() => popup.hideLoading(), 2000);
          }}
        />
      </Card>

      <Card style={styles.card}>
        <Button label="Small Bottom Sheet (40%)" onPress={() => setSmallSheet(true)} />
        <Button
          label="Large Bottom Sheet (90%)"
          variant="outline"
          onPress={() => setLargeSheet(true)}
        />
        <Button
          label="Form Modal (unsaved guard)"
          variant="outline"
          onPress={() => setFormOpen(true)}
        />
        <Button label="Action Sheet" variant="outline" onPress={() => setActionOpen(true)} />
        <Button label="Selection Sheet" variant="outline" onPress={() => setSelectOpen(true)} />
        <Button label="QR Code Modal" variant="outline" onPress={() => setQrOpen(true)} />
      </Card>

      <ModalSheet
        visible={smallSheet}
        snapPoint="40%"
        title="Small Sheet"
        subtitle="40% snap point"
        onClose={() => setSmallSheet(false)}
      >
        <AppText variant="body" color="secondary">
          Compact bottom sheet with smooth drag handle dismissal.
        </AppText>
      </ModalSheet>
      <ModalSheet
        visible={largeSheet}
        snapPoint="90%"
        title="Large Sheet"
        subtitle="90% snap point"
        onClose={() => setLargeSheet(false)}
      >
        <View style={{ gap: 10 }}>
          {Array.from({ length: 12 }).map((_, i) => (
            <AppText key={i} variant="body" color="secondary">
              Scrollable content item #{i + 1}
            </AppText>
          ))}
        </View>
      </ModalSheet>
      <TrimlyFormModal
        visible={formOpen}
        title="Edit Service"
        subtitle="Sample form modal"
        hasUnsavedChanges
        onSubmit={() => setFormOpen(false)}
        onClose={() => setFormOpen(false)}
      >
        <AppText variant="body" color="secondary">
          Closing this modal triggers an unsaved changes confirmation.
        </AppText>
      </TrimlyFormModal>
      <TrimlyActionSheet
        visible={actionOpen}
        title="Staff Actions"
        actions={[
          { key: 'edit', label: 'Edit Profile', icon: 'create-outline', onPress: () => undefined },
          {
            key: 'remove',
            label: 'Remove from Salon',
            icon: 'person-remove-outline',
            destructive: true,
            onPress: () => undefined
          }
        ]}
        onClose={() => setActionOpen(false)}
      />
      <TrimlySelectionSheet
        visible={selectOpen}
        title="Choose Language"
        searchable
        options={[
          { key: 'en', label: 'English', subtitle: 'Default' },
          { key: 'ta', label: 'தமிழ் (Tamil)', subtitle: 'South India' }
        ]}
        selectedKey={selected}
        onSelect={setSelected}
        onClose={() => setSelectOpen(false)}
      />
      <TrimlyQRCodeModal
        visible={qrOpen}
        title="Crown & Blade Barbershop"
        subtitle="Preview Attendance QR"
        qrImageUri={null}
        statusLabel="Dev Preview"
        onClose={() => setQrOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14 },
  card: { gap: 8, padding: 14 }
});
