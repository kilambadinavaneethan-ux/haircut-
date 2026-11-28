import React, { useState, useEffect } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Ionicons from '@expo/vector-icons/Ionicons';

interface StaffQRScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onVerifyCode: (tokenOrNumber: string) => Promise<void>;
}

export function StaffQRScannerModal({
  visible,
  onClose,
  onVerifyCode
}: StaffQRScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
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

  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (scanned || verifying || success) return;
    setScanned(true);
    await processCode(data);
  };

  const handleManualSubmit = async () => {
    if (!manualCode.trim() || verifying || success) return;
    await processCode(manualCode.trim());
  };

  const processCode = async (code: string) => {
    setVerifying(true);
    setErrorMessage(null);
    try {
      await onVerifyCode(code);
      setSuccess(true);
      // Brief delay to showcase the verified state
      setTimeout(() => {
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

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />

        {/* Top Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={18} color="#C8A96E" />
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <Ionicons name="qr-code-outline" size={18} color="#C8A96E" />
            <Text style={styles.headerTitle}>Scan Arrival QR</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={22} color="#F5F5F5" />
          </TouchableOpacity>
        </View>

        <Text style={styles.instructionsText}>
          Align the customer&apos;s arrival pass QR code within the frame
        </Text>

        {/* Error Notification */}
        {errorMessage && (
          <View style={styles.errorAlert}>
            <Ionicons name="alert-circle-outline" size={18} color="#EF4444" />
            <Text style={styles.errorAlertText}>{errorMessage}</Text>
          </View>
        )}

        {/* Viewfinder Area */}
        <View style={styles.cameraContainer}>
          {permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['qr']
              }}
              onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
            >
              {/* Darkened overlay surrounding the scan window */}
              <View style={styles.overlay}>
                {/* Target Scan Window */}
                <View style={[styles.targetWindow, success && styles.targetWindowSuccess]}>
                  {/* Corner Accent Markers */}
                  <View style={[styles.corner, styles.cornerTopLeft, success && styles.cornerSuccess]} />
                  <View style={[styles.corner, styles.cornerTopRight, success && styles.cornerSuccess]} />
                  <View style={[styles.corner, styles.cornerBottomLeft, success && styles.cornerSuccess]} />
                  <View style={[styles.corner, styles.cornerBottomRight, success && styles.cornerSuccess]} />

                  {/* Success checkmark badge */}
                  {success && (
                    <View style={styles.successBadge}>
                      <Ionicons name="checkmark-circle" size={64} color="#22C55E" />
                      <Text style={styles.successText}>Verified!</Text>
                    </View>
                  )}
                </View>
              </View>
            </CameraView>
          ) : (
            <View style={styles.permissionContainer}>
              <View style={styles.permissionIconCircle}>
                <Ionicons name="camera-outline" size={32} color="#C8A96E" />
              </View>
              <Text style={styles.permissionHeading}>Camera Access Needed</Text>
              <Text style={styles.permissionSubtext}>
                QuickCut requires camera access to scan customer arrival passes.
              </Text>
              <TouchableOpacity
                style={styles.permissionBtn}
                onPress={requestPermission}
                activeOpacity={0.85}
              >
                <Text style={styles.permissionBtnText}>Enable Camera</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Verifying Indicator */}
          {verifying && (
            <View style={styles.verifyingOverlay}>
              <ActivityIndicator size="large" color="#C8A96E" />
              <Text style={styles.verifyingText}>Verifying arrival pass...</Text>
            </View>
          )}
        </View>

        {/* Manual Code Entry Section */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.bottomSection}
        >
          {!showManualInput ? (
            <TouchableOpacity
              style={styles.toggleManualBtn}
              onPress={() => setShowManualInput(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="keypad-outline" size={16} color="#C8A96E" />
              <Text style={styles.toggleManualText}>Enter code manually</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.manualInputCard}>
              <View style={styles.manualCardHeader}>
                <Text style={styles.manualCardTitle}>MANUAL CODE ENTRY</Text>
                <TouchableOpacity
                  onPress={() => setShowManualInput(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={18} color="#A0A0A0" />
                </TouchableOpacity>
              </View>

              <View style={styles.manualRow}>
                <View style={styles.inputWrapper}>
                  <Ionicons
                    name="ticket-outline"
                    size={18}
                    color="#A0A0A0"
                    style={styles.manualInputIcon}
                  />
                  <TextInput
                    style={styles.manualInput}
                    placeholder="Enter pass token or ID"
                    placeholderTextColor="#6B7280"
                    value={manualCode}
                    onChangeText={setManualCode}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleManualSubmit}
                  />
                </View>

                <TouchableOpacity
                  style={[
                    styles.verifyBtn,
                    (!manualCode.trim() || verifying) && styles.verifyBtnDisabled
                  ]}
                  onPress={handleManualSubmit}
                  disabled={!manualCode.trim() || verifying}
                  activeOpacity={0.85}
                >
                  {verifying ? (
                    <ActivityIndicator color="#0F0F0F" size="small" />
                  ) : (
                    <Text style={styles.verifyBtnText}>Verify</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F0F'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(200, 169, 110, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 110, 0.25)',
    gap: 4
  },
  backBtnText: {
    color: '#C8A96E',
    fontSize: 13,
    fontWeight: '600'
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#F5F5F5'
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#1A1A1A'
  },
  instructionsText: {
    fontSize: 13,
    color: '#A0A0A0',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
    paddingHorizontal: 24
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8
  },
  errorAlertText: {
    flex: 1,
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '500'
  },
  cameraContainer: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#242424',
    position: 'relative'
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  targetWindow: {
    width: 240,
    height: 240,
    borderRadius: 16,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)'
  },
  targetWindowSuccess: {
    backgroundColor: 'rgba(34, 197, 94, 0.15)'
  },
  corner: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: '#C8A96E'
  },
  cornerSuccess: {
    borderColor: '#22C55E'
  },
  cornerTopLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 12
  },
  cornerTopRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 12
  },
  cornerBottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 12
  },
  cornerBottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 12
  },
  successBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  successText: {
    color: '#22C55E',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.5
  },
  permissionContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32
  },
  permissionIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#242424',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16
  },
  permissionHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F5F5F5',
    marginBottom: 8
  },
  permissionSubtext: {
    fontSize: 13,
    color: '#A0A0A0',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20
  },
  permissionBtn: {
    backgroundColor: '#C8A96E',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10
  },
  permissionBtnText: {
    color: '#0F0F0F',
    fontSize: 14,
    fontWeight: '700'
  },
  verifyingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 15, 15, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  verifyingText: {
    color: '#F5F5F5',
    fontSize: 15,
    fontWeight: '600'
  },
  bottomSection: {
    paddingHorizontal: 16,
    paddingVertical: 16
  },
  toggleManualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12
  },
  toggleManualText: {
    color: '#C8A96E',
    fontSize: 14,
    fontWeight: '600'
  },
  manualInputCard: {
    backgroundColor: '#1A1A1A',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#242424'
  },
  manualCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  manualCardTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#A0A0A0',
    letterSpacing: 1
  },
  manualRow: {
    flexDirection: 'row',
    gap: 10
  },
  inputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F0F0F',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#242424',
    paddingHorizontal: 12
  },
  manualInputIcon: {
    marginRight: 8
  },
  manualInput: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 14,
    paddingVertical: 10
  },
  verifyBtn: {
    backgroundColor: '#C8A96E',
    borderRadius: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  verifyBtnDisabled: {
    opacity: 0.5
  },
  verifyBtnText: {
    color: '#0F0F0F',
    fontSize: 14,
    fontWeight: '700'
  }
});
