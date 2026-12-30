import { useResponsiveLayout } from '@quickcut/ui';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Modal, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Ionicons from '@expo/vector-icons/Ionicons';
import { scannerSize, AppText, EmptyState, ErrorBanner, IconButton, useTheme } from '@quickcut/ui';
import { QRScannerManualEntry } from './QRScannerManualEntry';

interface StaffQRScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onVerifyCode: (tokenOrNumber: string) => Promise<void>;
}

export function StaffQRScannerModal({ visible, onClose, onVerifyCode }: StaffQRScannerModalProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const cameraHeight = Math.max(204, Math.min(480, layout.usableHeight * 0.51));
  const frame = scannerSize(layout.usableWidth, cameraHeight);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!visible && closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (visible) {
      setScanned(false);
      setManualCode('');
      setShowManualInput(false);
      setVerifying(false);
      setSuccess(false);
      setErrorMessage(null);
      if (!permission?.granted) {
        requestPermission();
      }
    }
  }, [visible, permission?.granted, requestPermission]);

  const processCode = async (code: string) => {
    setVerifying(true);
    setErrorMessage(null);
    try {
      await onVerifyCode(code);
      setSuccess(true);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, 900);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not verify QR code';
      setErrorMessage(message);
      setScanned(false);
    } finally {
      setVerifying(false);
    }
  };

  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (scanned || verifying || success) return;
    setScanned(true);
    await processCode(data);
  };

  const handleManualSubmit = async () => {
    if (!manualCode.trim() || verifying || success) return;
    await processCode(manualCode.trim());
  };

  const accentBorder = {
    borderColor: success ? theme.colors.status.success.solid : theme.colors.accent
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              {
                backgroundColor: theme.colors.surface,
                borderBottomColor: theme.colors.borderSubtle
              }
            ]}
          >
            <IconButton
              icon="arrow-back"
              variant="subtle"
              accessibilityLabel="Back"
              onPress={onClose}
            />
            <View style={styles.headerTitleContainer}>
              <Ionicons name="qr-code-outline" size={18} color={theme.colors.accent} />
              <AppText variant="subheading" weight="700" style={{ flexShrink: 1 }} align="center">
                Scan Arrival QR
              </AppText>
            </View>
            <IconButton
              icon="close"
              variant="subtle"
              accessibilityLabel="Close scanner"
              onPress={onClose}
            />
          </View>

          <View style={styles.instructionsWrap}>
            <AppText variant="caption" color="secondary" align="center">
              Align the customer&apos;s arrival pass QR code within the frame
            </AppText>
          </View>

          {errorMessage ? (
            <View style={styles.errorWrap}>
              <ErrorBanner message={errorMessage} />
            </View>
          ) : null}

          {/* Dark Camera Viewfinder using semantic overlay token */}
          <View
            style={[
              styles.cameraContainer,
              permission?.granted && { height: cameraHeight },
              { backgroundColor: theme.colors.overlay }
            ]}
          >
            {permission?.granted ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
              >
                <View style={[styles.overlay, { backgroundColor: theme.colors.overlay }]}>
                  <View
                    style={[styles.targetWindow, { width: frame, height: frame }, accentBorder]}
                  >
                    <View style={[styles.corner, styles.cornerTL, accentBorder]} />
                    <View style={[styles.corner, styles.cornerTR, accentBorder]} />
                    <View style={[styles.corner, styles.cornerBL, accentBorder]} />
                    <View style={[styles.corner, styles.cornerBR, accentBorder]} />

                    {success ? (
                      <View
                        style={[
                          styles.successBadge,
                          { backgroundColor: theme.colors.status.success.bg }
                        ]}
                      >
                        <Ionicons
                          name="checkmark-circle"
                          size={56}
                          color={theme.colors.status.success.solid}
                        />
                        <AppText variant="heading" color="success" weight="800">
                          Verified!
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                </View>
              </CameraView>
            ) : (
              <View style={[styles.permissionBox, { backgroundColor: theme.colors.background }]}>
                <EmptyState
                  icon="camera-outline"
                  title="Camera Access Needed"
                  subtitle="Trimmly Staff requires camera access to scan customer arrival passes."
                  actionLabel="Enable Camera"
                  onAction={requestPermission}
                />
              </View>
            )}

            {verifying ? (
              <View style={[styles.verifyingOverlay, { backgroundColor: theme.colors.overlay }]}>
                <ActivityIndicator size="large" color={theme.colors.accent} />
                <AppText variant="body" color="onInk" weight="600">
                  Verifying arrival pass...
                </AppText>
              </View>
            ) : null}
          </View>

          <QRScannerManualEntry
            showManualInput={showManualInput}
            manualCode={manualCode}
            verifying={verifying}
            onShowManual={setShowManualInput}
            onChangeManualCode={setManualCode}
            onSubmitManual={handleManualSubmit}
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  headerTitleContainer: {
    flex: 1,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  instructionsWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  errorWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10
  },
  cameraContainer: {
    overflow: 'hidden',
    position: 'relative'
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  targetWindow: {
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative'
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28
  },
  cornerTL: {
    top: -2,
    left: -2,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 14
  },
  cornerTR: {
    top: -2,
    right: -2,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 14
  },
  cornerBL: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 14
  },
  cornerBR: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 14
  },
  successBadge: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    gap: 6
  },
  permissionBox: {
    justifyContent: 'center',
    padding: 20
  },
  verifyingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  }
});
