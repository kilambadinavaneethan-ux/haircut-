import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, Button, ErrorBanner, ModalSheet, useTheme } from '@quickcut/ui';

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
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setBusy(false);
      setErrorMsg(null);
    }
  }, [visible]);

  const handleBarcode = async (raw: string) => {
    if (busy || !raw) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await onScannedToken(raw);
    if (!res.success) {
      setErrorMsg(res.message);
      setBusy(false);
      return;
    }
    onClose();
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
          <View style={[styles.cameraFrame, { borderColor: theme.colors.accent }]}>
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
    height: 260,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2
  },
  camera: { flex: 1 }
});
