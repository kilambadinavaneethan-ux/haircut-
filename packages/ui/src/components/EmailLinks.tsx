import React from 'react';
import { Alert, Linking, View } from 'react-native';
import { ACTIVE_SUPPORT_EMAIL, CONTACT_EMAIL } from '@quickcut/shared';
import { AppText } from './AppText';

export function EmailLinks() {
  return (
    <View>
      {[
        [ACTIVE_SUPPORT_EMAIL, 'Support'],
        [CONTACT_EMAIL, 'General enquiries']
      ].map(([address, label]) => (
        <AppText
          key={address}
          variant="caption"
          accessibilityRole="link"
          style={{ paddingVertical: 12, textDecorationLine: 'underline' }}
          onPress={() =>
            void Linking.openURL('mailto:' + address).catch(() =>
              Alert.alert('Email Trimmly', 'Write to ' + address)
            )
          }
        >
          {label} · {address}
        </AppText>
      ))}
    </View>
  );
}
