import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AppText,
  Avatar,
  Button,
  Card,
  DetailRow,
  DisplaySettings,
  Screen,
  SectionCard,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';
import { AdminRoleBadge } from '../../components/AdminRoleBadge';
import { AdminUser } from '../../constants/admin';

export interface ProfileScreenProps {
  adminUser: AdminUser;
  bottomInset: number;
  onBack?: () => void;
  onSignOut: () => void;
}

export function ProfileScreen({ adminUser, bottomInset, onBack, onSignOut }: ProfileScreenProps) {
  return (
    <Screen
      scroll
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset + 12}
      edges={['left', 'right']}
    >
      {onBack ? (
        <Button
          label="Back to More"
          icon="arrow-back"
          variant="outline"
          size="sm"
          onPress={onBack}
          style={styles.backBtn}
        />
      ) : null}

      <Card padding={22} style={styles.identityCard}>
        <Avatar name={adminUser.name} size="lg" variant="ink" />
        <AppText variant="heading" weight="800" color="primary" style={styles.name}>
          {adminUser.name}
        </AppText>
        <AdminRoleBadge scope={adminUser.adminScope} style={styles.roleBadge} />
      </Card>

      <SectionCard title="Administrator details" style={styles.sectionCard}>
        <DetailRow label="Full Name" value={adminUser.name} icon="person-outline" />
        <DetailRow
          label="Email (Read-Only)"
          value={adminUser.email}
          icon="mail-outline"
          selectable
          locked
        />
        <DetailRow label="Account ID" value={adminUser.id} icon="key-outline" selectable isLast />
      </SectionCard>

      <View style={styles.actionsWrap}>
        <DisplaySettings />

        <Button
          label="Sign Out"
          icon="log-out-outline"
          variant="danger"
          size="lg"
          fullWidth
          onPress={onSignOut}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 14
  },
  identityCard: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 14
  },
  name: {
    marginTop: 10,
    textAlign: 'center'
  },
  roleBadge: {
    alignSelf: 'center',
    marginTop: 8
  },
  sectionCard: {
    marginBottom: 14
  },
  actionsWrap: {
    gap: 4
  }
});
