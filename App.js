import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  Image,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Platform
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  APP_NAMES,
  BRAND_NAME,
  getCurrentAppEnvironment,
  getEnvironmentBadgeMeta,
  teardownActiveSupabaseClient
} from '@quickcut/shared';

const ThemeGallery = __DEV__ ? require('./packages/ui/src/dev/ThemeGallery').default : null;
const MicroInteractionPlayground = __DEV__
  ? require('./packages/ui/src/motion/MicroInteractionPlayground').default
  : null;

/**
 * Lazy-load each app only when selected so module-level side effects
 * (e.g. notification handlers, WebBrowser auth session completion) never
 * leak across unrelated apps at launcher startup.
 */
function loadSelectedApp(appKey) {
  switch (appKey) {
    case 'customer':
      return require('./apps/customer/App').default;
    case 'staff':
      return require('./apps/staff/App').default;
    case 'owner':
      return require('./apps/owner/mobile/App').default;
    case 'admin':
      return require('./apps/admin/mobile/App').default;
    default:
      return null;
  }
}

/**
 * Trimmly Monorepo Unified Root Entry Point
 *
 * Each application is a complete, standalone mobile app:
 * - 📱 Customer App (apps/customer)
 * - 💈 Staff App (apps/staff)
 * - 🏪 Owner Mobile App (apps/owner/mobile)
 * - 👑 Admin Mobile App (apps/admin/mobile)
 *
 * To launch any app directly without this selector:
 *   npm run customer       (or npm run dev:customer)
 *   npm run staff          (or npm run dev:staff)
 *   npm run owner:mobile   (or npm run dev:owner:mobile)
 *   npm run admin:mobile   (or npm run dev:admin:mobile)
 */
export default function RootMonorepoApp() {
  const appEnv = getCurrentAppEnvironment();
  const isProd = appEnv === 'production';
  const envBadge = getEnvironmentBadgeMeta(appEnv);
  const target = process.env.EXPO_PUBLIC_APP_TARGET;
  const [customerHomeVisible, setCustomerHomeVisible] = useState(false);
  const [selectedApp, setSelectedApp] = useState(target || (isProd ? 'customer' : null));

  const handleSelectApp = useCallback(appKey => {
    teardownActiveSupabaseClient();
    setSelectedApp(appKey);
  }, []);

  const handleBackToApps = useCallback(() => {
    teardownActiveSupabaseClient();
    setSelectedApp(null);
  }, []);

  // 1. Standalone Customer App
  if (selectedApp === 'customer') {
    const CustomerApp = loadSelectedApp('customer');
    return (
      <View key="customer" style={styles.fullScreenWrapper}>
        {!isProd && __DEV__ && !customerHomeVisible ? (
          <View style={styles.customerDevBar}>
            <TouchableOpacity
              style={styles.customerDevBackPill}
              onPress={handleBackToApps}
              activeOpacity={0.8}
              accessibilityLabel="Back to All Apps"
            >
              <Text style={styles.floatingBackButtonArrow}>←</Text>
              <Text style={styles.floatingBackButtonText}>Back to All Apps</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.appContentFlex}>
          <CustomerApp
            onBack={handleBackToApps}
            onHomeVisibilityChange={!isProd && __DEV__ ? setCustomerHomeVisible : undefined}
          />
        </View>
      </View>
    );
  }

  // 2. Standalone Staff App
  if (selectedApp === 'staff') {
    const StaffApp = loadSelectedApp('staff');
    return (
      <View key="staff" style={styles.fullScreenWrapper}>
        <StaffApp onBack={handleBackToApps} />
        {!isProd && __DEV__ ? (
          <TouchableOpacity
            style={styles.floatingBackButton}
            onPress={handleBackToApps}
            activeOpacity={0.8}
            accessibilityLabel="Back to All Apps"
          >
            <Text style={styles.floatingBackButtonArrow}>←</Text>
            <Text style={styles.floatingBackButtonText}>Back to All Apps</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // 3. Standalone Owner Mobile App
  if (selectedApp === 'owner') {
    const OwnerMobileApp = loadSelectedApp('owner');
    return (
      <View key="owner" style={styles.fullScreenWrapper}>
        <OwnerMobileApp onBack={handleBackToApps} />
        {!isProd && __DEV__ ? (
          <TouchableOpacity
            style={styles.floatingBackButton}
            onPress={handleBackToApps}
            activeOpacity={0.8}
            accessibilityLabel="Back to All Apps"
          >
            <Text style={styles.floatingBackButtonArrow}>←</Text>
            <Text style={styles.floatingBackButtonText}>Back to All Apps</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // 4. Standalone Admin Mobile App (RootNavigator renders its own top-left back button via onBack)
  if (selectedApp === 'admin') {
    const AdminMobileApp = loadSelectedApp('admin');
    return (
      <View key="admin" style={styles.fullScreenWrapper}>
        <AdminMobileApp onBack={handleBackToApps} />
      </View>
    );
  }

  // 5. Dev-only UI Gallery & Micro-Interaction Playground
  if (__DEV__ && selectedApp === 'ui-gallery' && ThemeGallery) {
    return <ThemeGallery onBack={handleBackToApps} />;
  }
  if (__DEV__ && selectedApp === 'motion-playground' && MicroInteractionPlayground) {
    return <MicroInteractionPlayground onBack={handleBackToApps} />;
  }

  // 5. Clean App Selector (Shown when root `expo start` is run without target)
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.headerLogoBadge}>
              <Image
                source={require('./assets/trimly-logo-transparent.png')}
                style={{ width: 62, height: 62 }}
                resizeMode="contain"
                accessibilityLabel={BRAND_NAME}
              />
            </View>
            <Text style={styles.brandTitle}>{BRAND_NAME}</Text>
            {envBadge.label ? (
              <View
                style={{
                  backgroundColor: envBadge.color || '#D97706',
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                  borderRadius: 999,
                  marginTop: 6
                }}
              >
                <Text
                  style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }}
                >
                  {envBadge.label === 'BETA' ? 'BETA · STAGING' : 'DEVELOPMENT'}
                </Text>
              </View>
            ) : null}
            <Text style={styles.brandSubtitle}>
              Your style. Your time. • Select an application:
            </Text>
          </View>

          {/* Option 1: Customer App */}
          <TouchableOpacity
            style={styles.appCard}
            onPress={() => handleSelectApp('customer')}
            activeOpacity={0.85}
          >
            <View style={styles.iconCircle}>
              <Image
                source={require('./assets/trimly-icon.png')}
                style={styles.cardLogoImage}
                resizeMode="cover"
                accessibilityLabel={APP_NAMES.customer}
              />
            </View>
            <View style={styles.cardDetails}>
              <Text style={styles.cardTitle}>{APP_NAMES.customer}</Text>
              <Text style={styles.cardDesc}>
                Barbershop discovery, live queue wait-times, and personal QR arrival pass.
              </Text>
              <View style={styles.badgeRow}>
                <Text style={styles.badgeCustomer}>Separate Customer App</Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 2: Staff App */}
          <TouchableOpacity
            style={styles.appCard}
            onPress={() => handleSelectApp('staff')}
            activeOpacity={0.85}
          >
            <View style={[styles.iconCircle, { borderColor: '#3B82F6' }]}>
              <Image
                source={require('./assets/trimly-icon.png')}
                style={styles.cardLogoImage}
                resizeMode="cover"
                accessibilityLabel={APP_NAMES.staff}
              />
            </View>
            <View style={styles.cardDetails}>
              <Text style={styles.cardTitle}>{APP_NAMES.staff}</Text>
              <Text style={styles.cardDesc}>
                Manage shop queue, call next customer, QR arrival pass scanner, and walk-ins.
              </Text>
              <View style={styles.badgeRow}>
                <Text style={styles.badgeStaff}>Separate Staff App</Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 3: Owner Mobile App */}
          <TouchableOpacity
            style={styles.appCard}
            onPress={() => handleSelectApp('owner')}
            activeOpacity={0.85}
          >
            <View style={[styles.iconCircle, { borderColor: '#60A5FA' }]}>
              <Image
                source={require('./assets/trimly-icon.png')}
                style={styles.cardLogoImage}
                resizeMode="cover"
                accessibilityLabel={APP_NAMES.owner}
              />
            </View>
            <View style={styles.cardDetails}>
              <Text style={styles.cardTitle}>{APP_NAMES.owner}</Text>
              <Text style={styles.cardDesc}>
                Monitor live shop queue, add services & pricing, and track 100% of revenue.
              </Text>
              <View style={styles.badgeRow}>
                <Text style={[styles.badgeStaff, { color: '#60A5FA' }]}>Separate Owner App</Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 4: Admin Mobile App */}
          <TouchableOpacity
            style={styles.appCard}
            onPress={() => handleSelectApp('admin')}
            activeOpacity={0.85}
          >
            <View style={[styles.iconCircle, { borderColor: '#EAB308' }]}>
              <Image
                source={require('./assets/trimly-icon.png')}
                style={styles.cardLogoImage}
                resizeMode="cover"
                accessibilityLabel={APP_NAMES.admin}
              />
            </View>
            <View style={styles.cardDetails}>
              <Text style={styles.cardTitle}>{APP_NAMES.admin}</Text>
              <Text style={styles.cardDesc}>
                Approve barbershops, provision accounts, audit platform actions, and review tickets.
              </Text>
              <View style={styles.badgeRow}>
                <Text style={[styles.badgeStaff, { color: '#EAB308' }]}>Separate Admin App</Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Option 5 (Dev-only): UI Gallery */}
          {__DEV__ ? (
            <TouchableOpacity
              style={styles.appCard}
              onPress={() => handleSelectApp('ui-gallery')}
              activeOpacity={0.85}
            >
              <View style={[styles.iconCircle, { borderColor: '#C8A96E' }]}>
                <Text style={styles.cardEmoji}>🎨</Text>
              </View>
              <View style={styles.cardDetails}>
                <Text style={styles.cardTitle}>UI Gallery</Text>
                <Text style={styles.cardDesc}>
                  Review all white-mixed @quickcut/ui theme tokens and components in Expo Go.
                </Text>
                <View style={styles.badgeRow}>
                  <Text style={[styles.badgeStaff, { color: '#C8A96E' }]}>
                    Dev Only • Design System
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Option 6 (Dev-only): Micro-Interaction Testing Playground */}
          {__DEV__ ? (
            <TouchableOpacity
              style={styles.appCard}
              onPress={() => handleSelectApp('motion-playground')}
              activeOpacity={0.85}
            >
              <View style={[styles.iconCircle, { borderColor: '#E4BA68' }]}>
                <Text style={styles.cardEmoji}>✨</Text>
              </View>
              <View style={styles.cardDetails}>
                <Text style={styles.cardTitle}>Micro-Interaction Playground</Text>
                <Text style={styles.cardDesc}>
                  Test all 11 Trimmly animations with synthetic data, Light/Dark &amp; reduced
                  motion.
                </Text>
                <View style={styles.badgeRow}>
                  <Text style={[styles.badgeStaff, { color: '#E4BA68' }]}>
                    Dev Only • 11 Animations
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Terminal Commands Guide */}
          <View style={styles.terminalBox}>
            <Text style={styles.terminalTitle}>💻 Run Separately From Terminal:</Text>
            <Text style={styles.terminalCode}>npm run customer # Customer App (Port 8081)</Text>
            <Text style={styles.terminalCode}>npm run staff # Staff Barber App (Port 8082)</Text>
            <Text style={styles.terminalCode}>
              npm run owner:mobile # Owner Mobile App (Port 8084)
            </Text>
            <Text style={styles.terminalCode}>
              npm run admin:mobile # Admin Console (Port 8083)
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fullScreenWrapper: {
    flex: 1,
    backgroundColor: '#090D16'
  },
  appContentFlex: {
    flex: 1
  },
  customerDevBar: {
    backgroundColor: '#12100F',
    paddingTop: Platform.OS === 'ios' ? 44 : 24,
    paddingBottom: 6,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#3A2C23',
    flexDirection: 'row',
    alignItems: 'center'
  },
  customerDevBackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#241914',
    borderWidth: 1,
    borderColor: '#49372C',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5
  },
  floatingBackButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 36,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: '#475569',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    zIndex: 99999,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    gap: 5
  },
  floatingBackButtonArrow: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800'
  },
  floatingBackButtonText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700'
  },
  container: {
    flex: 1,
    backgroundColor: '#090D16'
  },
  scroll: {
    padding: 20,
    paddingTop: 36
  },
  header: {
    alignItems: 'center',
    marginBottom: 24
  },
  headerLogoBadge: {
    width: 82,
    height: 82,
    borderRadius: 20,
    backgroundColor: '#381B15',
    borderWidth: 1.5,
    borderColor: '#C9A968',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC'
  },
  brandSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 6
  },
  appCard: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    alignItems: 'center'
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#381B15',
    borderWidth: 2,
    borderColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
    overflow: 'hidden'
  },
  cardLogoImage: {
    width: 52,
    height: 52
  },
  cardEmoji: {
    fontSize: 26
  },
  cardDetails: {
    flex: 1
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#F8FAFC'
  },
  cardDesc: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 16,
    marginTop: 4
  },
  badgeRow: {
    marginTop: 8
  },
  badgeCustomer: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  badgeStaff: {
    color: '#60A5FA',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  terminalBox: {
    marginTop: 16,
    backgroundColor: '#0B0F19',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1E293B'
  },
  terminalTitle: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8
  },
  terminalCode: {
    color: '#10B981',
    fontSize: 11,
    fontFamily: Platform?.OS === 'ios' ? 'Courier' : 'monospace',
    marginBottom: 4
  }
});
