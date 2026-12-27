import React from 'react';
import {
  Platform,
  ScrollView,
  type ScrollViewProps
} from 'react-native';

export interface ElasticListProps extends ScrollViewProps {
  children: React.ReactNode;
}

/**
 * 05. Elastic Overscroll wrapper using native platform physics.
 * Preserves pull-to-refresh, bottom-sheet gestures, and horizontal carousels cleanly.
 */
export function ElasticList({ children, ...rest }: ElasticListProps) {
  return (
    <ScrollView
      bounces={Platform.OS === 'ios'}
      alwaysBounceVertical={Platform.OS === 'ios' && rest.alwaysBounceVertical !== false}
      overScrollMode={Platform.OS === 'android' ? 'always' : undefined}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}
