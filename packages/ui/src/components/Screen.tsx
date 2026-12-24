import { useResponsiveLayout } from '../layout/responsive';
import React from 'react';
import { RefreshControl, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export interface ScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  scrollEnabled?: boolean;
  scrollRef?: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  refreshing?: boolean;
  onRefresh?: () => void;
  paddingHorizontal?: number;
  paddingTop?: number;
  bottomPadding?: number;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}

export function Screen({
  children,
  scroll = false,
  scrollEnabled = true,
  scrollRef,
  refreshing = false,
  onRefresh,
  paddingHorizontal,
  paddingTop,
  bottomPadding = 0,
  style,
  contentContainerStyle,
  edges = ['top', 'left', 'right']
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { gutter } = useResponsiveLayout();
  const horiz = paddingHorizontal ?? gutter;
  const topPad = paddingTop ?? theme.spacing.md;

  const handlesBottomInSafeArea = edges.includes('bottom');

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }, style]}
    >
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          scrollEnabled={scrollEnabled}
          style={styles.flex}
          contentContainerStyle={[
            {
              width: '100%',
              alignSelf: 'center',
              maxWidth: 1120,
              paddingHorizontal: horiz,
              paddingTop: topPad,
              paddingBottom:
                (handlesBottomInSafeArea ? 0 : insets.bottom) + bottomPadding + theme.spacing.xl
            },
            contentContainerStyle
          ]}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.ink}
                colors={[theme.colors.ink]}
              />
            ) : undefined
          }
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={[
            styles.flex,
            {
              width: '100%',
              alignSelf: 'center',
              maxWidth: 1120,
              paddingHorizontal: horiz,
              paddingTop: topPad,
              paddingBottom: bottomPadding + (handlesBottomInSafeArea ? 0 : insets.bottom)
            },
            contentContainerStyle
          ]}
        >
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1
  },
  flex: {
    flex: 1
  }
});
