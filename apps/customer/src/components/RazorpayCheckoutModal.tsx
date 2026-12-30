import React, { useMemo } from 'react';
import { Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { BRAND_NAME, formatCurrencyINR, isStaging, TEST_PAYMENT_BANNER } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';
import { TrimlyLogo } from './Brand';

export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutModalProps {
  visible: boolean;
  keyId: string;
  orderId: string;
  amountPaise: number;
  description: string;
  prefillName?: string;
  prefillEmail?: string;
  prefillPhone?: string;
  preferredMethod?: string;
  onSuccess: (payload: RazorpaySuccessPayload) => void;
  onFailure: (message: string) => void;
  onDismiss: () => void;
}

function escapeJsonForHtml(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

/**
 * Expo-Go-compatible Razorpay Standard Checkout modal powered by WebView.
 * Uses official https://checkout.razorpay.com/v1/checkout.js so developers
 * can run real Razorpay Test Mode flows inside Expo Go or dev builds without
 * crashing on missing native modules.
 *
 * Security:
 * - Only accepts public key_id (never secrets).
 * - Blocks rzp_live_* keys in non-production environments.
 * - All amounts and order IDs must be created server-side.
 */
export function RazorpayCheckoutModal({
  visible,
  keyId,
  orderId,
  amountPaise,
  description,
  prefillName,
  prefillEmail,
  prefillPhone,
  preferredMethod,
  onSuccess,
  onFailure,
  onDismiss
}: RazorpayCheckoutModalProps) {
  const theme = useTheme();
  const staging = isStaging();
  const isBlockedLiveKey = staging && keyId.trim().startsWith('rzp_live_');

  const html = useMemo(() => {
    const config = {
      key: keyId.trim(),
      amount: Math.round(amountPaise),
      currency: 'INR',
      name: BRAND_NAME,
      description,
      order_id: orderId,
      prefill: {
        ...(prefillName ? { name: prefillName } : {}),
        ...(prefillEmail ? { email: prefillEmail } : {}),
        ...(prefillPhone ? { contact: prefillPhone } : {})
      },
      notes: {
        app: 'trimly-customer',
        ...(preferredMethod ? { preferred_method: preferredMethod } : {})
      },
      theme: {
        color: '#371A14'
      }
    };

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Trimmly Payment</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <style>
    body, .card, .btn { box-sizing:border-box; overflow-wrap:anywhere; }
    body {
      margin: 0;
      padding: clamp(12px, 4vw, 24px);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #FAF8F3;
      color: #371A14;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 90vh;
      text-align: center;
    }
    .card {
      background: #FFFFFF;
      border: 1px solid #EAE2D6;
      border-radius: 20px;
      padding: clamp(12px, 4vw, 24px);
      max-width: 320px;
      width: 100%;
    }
    .amount { font-size: 28px; font-weight: 800; margin: 10px 0; color: #371A14; }
    .btn {
      margin-top: 14px;
      background: #371A14;
      color: #E2B768;
      border: none;
      border-radius: 12px;
      padding: 13px 18px;
      font-size: 15px;
      font-weight: 700;
      width: 100%;
      cursor: pointer;
    }
    .hint { font-size: 12px; color: #6B5E53; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-weight:800;font-size:18px;">Trimmly Secure Checkout</div>
    <div class="amount">${(amountPaise / 100).toFixed(2)} INR</div>
    <div class="hint">Opening Razorpay Checkout...</div>
    <button class="btn" id="retryBtn" onclick="openCheckout()">Open Payment Options</button>
    <div class="hint">UPI · Cards · Net Banking · Wallets</div>
  </div>
  <script>
    function send(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }
    var options = ${escapeJsonForHtml(config)};
    options.handler = function (response) {
      send({ type: 'success', payload: response });
    };
    options.modal = {
      ondismiss: function () {
        send({ type: 'dismiss' });
      },
      escape: true,
      confirm_close: true
    };
    function openCheckout() {
      try {
        if (typeof Razorpay === 'undefined') {
          send({ type: 'failure', message: 'Unable to load Razorpay Checkout. Check your internet connection.' });
          return;
        }
        var rzp = new Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          var desc = (resp && resp.error && resp.error.description) ? resp.error.description : 'Payment failed.';
          send({ type: 'failure', message: desc });
        });
        rzp.open();
      } catch (e) {
        send({ type: 'failure', message: (e && e.message) ? e.message : 'Could not launch checkout.' });
      }
    }
    setTimeout(openCheckout, 250);
  </script>
</body>
</html>`;
  }, [
    amountPaise,
    description,
    keyId,
    orderId,
    prefillEmail,
    prefillName,
    prefillPhone,
    preferredMethod
  ]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        payload?: RazorpaySuccessPayload;
        message?: string;
      };
      if (
        msg.type === 'success' &&
        msg.payload?.razorpay_payment_id &&
        msg.payload?.razorpay_signature
      ) {
        onSuccess(msg.payload);
      } else if (msg.type === 'failure') {
        onFailure(msg.message || 'Payment could not be completed.');
      } else if (msg.type === 'dismiss') {
        onDismiss();
      }
    } catch {
      onFailure('Unexpected checkout response. Please check your payment status before retrying.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onDismiss}>
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <TrimlyLogo variant="transparent" size={24} accessibilityLabel="Trimmly Checkout" />
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <AppText variant="subheading" weight="800" style={{ color: '#FFFDF8' }}>
                  Trimmly Pay
                </AppText>
                {staging ? (
                  <View style={styles.betaBadge}>
                    <AppText variant="micro" weight="800" style={{ color: '#FFFFFF' }}>
                      BETA
                    </AppText>
                  </View>
                ) : null}
              </View>
              <AppText variant="micro" style={{ color: '#E2B768' }}>
                {formatCurrencyINR(amountPaise, 2)} · Order {orderId.slice(0, 14)}
              </AppText>
            </View>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close checkout"
            onPress={onDismiss}
            style={styles.closeBtn}
            hitSlop={8}
          >
            <Ionicons name="close" size={20} color="#FFFDF8" />
          </TouchableOpacity>
        </View>

        {staging ? (
          <View style={styles.testBanner}>
            <Ionicons name="flask-outline" size={14} color="#1D4ED8" />
            <AppText variant="micro" weight="800" style={{ color: '#1D4ED8', flex: 1 }}>
              {TEST_PAYMENT_BANNER}
            </AppText>
          </View>
        ) : null}

        {isBlockedLiveKey ? (
          <View style={styles.blockedBox}>
            <Ionicons name="shield-outline" size={28} color="#DC2626" />
            <AppText variant="subheading" weight="800" style={{ color: '#DC2626' }}>
              Live Payment Key Blocked
            </AppText>
            <AppText variant="caption" color="secondary" align="center">
              Staging builds only accept Razorpay Test Mode credentials (rzp_test_*).
            </AppText>
          </View>
        ) : (
          <WebView
            originWhitelist={['https://*', 'about:*']}
            source={{ html, baseUrl: 'https://checkout.razorpay.com' }}
            onMessage={handleMessage}
            javaScriptEnabled
            domStorageEnabled
            startInLoadingState
            style={styles.webview}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FAF8F3' },
  header: {
    backgroundColor: '#371A14',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  brandRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  betaBadge: {
    backgroundColor: '#2563EB',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE'
  },
  blockedBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10
  },
  webview: { flex: 1, backgroundColor: '#FAF8F3' }
});
