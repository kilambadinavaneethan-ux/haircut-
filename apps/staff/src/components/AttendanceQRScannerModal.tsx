import { useResponsiveLayout } from '@quickcut/ui';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, Button, ErrorBanner, ModalSheet, trimlyPopup, useTheme } from '@quickcut/ui';

interface AttendanceQRScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScannedToken: (token: string) => Promise<{ success: boolean; message: string }>;
}

export function AttendanceQRScannerModal({
  visible,
  onClose,
  onScannedToken
}: AttendanceQRScannerModalProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (visible) {
      scanLockRef.current = false;
      setBusy(false);
      setErrorMsg(null);
    }
  }, [visible]);

  const handleBarcode = async (raw: string) => {
    const trimmed = String(raw || '').trim();
    if (scanLockRef.current || busy || !trimmed) return;
    scanLockRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await onScannedToken(trimmed);
      if (!res.success) {
        setErrorMsg(res.message || 'Unable to verify QR code.');
        setBusy(false);
        scanLockRef.current = false;
        return;
      }
      trimlyPopup.success(
        'Workplace Verified Successfully',
        res.message || 'Workplace Verified Successfully'
      );
      onClose();
    } catch {
      setErrorMsg('Unable to verify QR code. Please try again.');
      setBusy(false);
      scanLockRef.current = false;
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Scan Salon QR Code"
      subtitle="Scan the live 60-second attendance QR shown in the Owner App"
    >
      <View style={styles.container}>
        {!permission?.granted ? (
          <View style={styles.permBox}>
            <AppText variant="body" weight="700" align="center">
              Camera Permission Required
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              Allow camera access to scan your salon&apos;s dynamic attendance QR code.
            </AppText>
            <Button
              label="Allow Camera"
              variant="primary"
              onPress={() => void requestPermission()}
            />
          </View>
        ) : (
          <View
            style={[
              styles.cameraFrame,
              { height: Math.max(180, Math.min(320, layout.usableHeight * 0.42)) },
              { borderColor: theme.colors.accent }
            ]}
          >
            <CameraView
              style={styles.camera}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={event => {
                void handleBarcode(event.data);
              }}
            />
          </View>
        )}

        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        <Button label="Cancel" variant="outline" onPress={onClose} />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  permBox: { gap: 10, alignItems: 'center', paddingVertical: 16 },
  cameraFrame: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2
  },
  camera: { flex: 1 }
});
