import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getCurrentAppEnvironment,
  getEnvironmentBadgeMeta,
  getTrimlyEnvValidation
} from '@quickcut/shared';
import { AppText } from './AppText';
import { TrimlyLogo } from './TrimlyLogo';

/**
 * Compact persistent badge identifying non-production builds.
 * Renders NOTHING in production.
 * - development: Orange DEV pill
 * - staging:     Blue STAGING pill
 */
export function EnvironmentBadge() {
  const env = getCurrentAppEnvironment();
  const meta = getEnvironmentBadgeMeta(env);
  if (!meta.label || !meta.color) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityLabel={`Environment: ${meta.label}`}
      style={[styles.pill, { backgroundColor: meta.color }]}
    >
      <AppText variant="micro" weight="800" style={styles.pillText}>
        {meta.label === 'STAGING' ? 'BETA · STAGING' : 'DEV'}
      </AppText>
    </View>
  );
}

/**
 * Safe fail-closed error screen shown if environment variables are missing
 * or violate cross-environment isolation guards (e.g. staging -> production).
 * Stops backend initialization immediately.
 */
export function EnvironmentConfigErrorScreen({ errors }: { errors: readonly string[] }) {
  return (
    <SafeAreaView style={styles.errorRoot}>
      <TrimlyLogo variant="transparent" size={76} accessibilityLabel="Trimly" />
      <AppText variant="heading" weight="800" align="center" style={styles.errorTitle}>
        Configuration Error
      </AppText>
      <AppText variant="body" align="center" style={styles.errorBody}>
        Trimly stopped safely to prevent connecting to the wrong environment or database.
      </AppText>
      <View style={styles.errorBox}>
        {errors.map((err, idx) => (
          <AppText key={`env-err-${idx}`} variant="caption" style={styles.errorLine}>
            • {err}
          </AppText>
        ))}
      </View>
    </SafeAreaView>
  );
}

/**
 * Gate wrapper that checks environment config before mounting children.
 * Never falls back silently to production.
 */
export function EnvironmentGuard({ children }: { children: React.ReactNode }) {
  const validation = getTrimlyEnvValidation();
  if (!validation.valid) {
    return <EnvironmentConfigErrorScreen errors={validation.errors} />;
  }
  return (
    <View style={styles.guardWrap}>
      {children}
      <EnvironmentBadge />
    </View>
  );
}

const styles = StyleSheet.create({
  guardWrap: {
    flex: 1
  },
  pill: {
    position: 'absolute',
    left: 10,
    bottom: 6,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    zIndex: 99998,
    elevation: 6,
    opacity: 0.9
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 9,
    letterSpacing: 0.6
  },
  errorRoot: {
    flex: 1,
    backgroundColor: '#321A13',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14
  },
  errorTitle: {
    color: '#FAF8F3'
  },
  errorBody: {
    color: '#DFD3C3',
    lineHeight: 20
  },
  errorBox: {
    width: '100%',
    backgroundColor: '#24150E',
    borderWidth: 1,
    borderColor: '#C9A968',
    borderRadius: 14,
    padding: 14,
    gap: 6
  },
  errorLine: {
    color: '#FDE68A'
  }
});
