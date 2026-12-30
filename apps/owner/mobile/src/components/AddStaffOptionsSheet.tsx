import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, ModalSheet, useTheme } from '@quickcut/ui';

interface AddStaffOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  onSearchWorkerById: () => void;
  onCreateStaffAccount: () => void;
  onGenerateJoiningCode: () => void;
  onOpenInvitationHistory: () => void;
}

export function AddStaffOptionsSheet({
  visible,
  onClose,
  onSearchWorkerById,
  onCreateStaffAccount,
  onGenerateJoiningCode,
  onOpenInvitationHistory
}: AddStaffOptionsSheetProps) {
  const theme = useTheme();

  return (
    <ModalSheet visible={visible} onClose={onClose} title="Add Staff">
      <View style={styles.list}>
        <Pressable
          onPress={() => {
            onClose();
            onSearchWorkerById();
          }}
          accessibilityRole="button"
          accessibilityLabel="Search Worker by ID"
          style={[
            styles.optionRow,
            {
              borderColor: theme.colors.accentBorder,
              backgroundColor: theme.colors.surface
            }
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.colors.ink }]}>
            <Ionicons name="id-card-outline" size={20} color={theme.colors.accent} />
          </View>
          <View style={styles.textCol}>
            <AppText variant="body" weight="700">
              Search Worker by ID
            </AppText>
            <AppText variant="caption" color="secondary">
              Find a Trimmly professional and view their experience, ratings and skills before
              inviting them.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.accent} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onCreateStaffAccount();
          }}
          style={[styles.optionRow, { borderColor: theme.colors.border }]}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="person-add-outline" size={20} color={theme.colors.ink} />
          </View>
          <View style={styles.textCol}>
            <AppText variant="body" weight="700">
              Create Staff Account
            </AppText>
            <AppText variant="caption" color="secondary">
              Create an account for a new employee.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onGenerateJoiningCode();
          }}
          style={[styles.optionRow, { borderColor: theme.colors.border }]}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="key-outline" size={20} color={theme.colors.ink} />
          </View>
          <View style={styles.textCol}>
            <AppText variant="body" weight="700">
              Generate Joining Code
            </AppText>
            <AppText variant="caption" color="secondary">
              Invite an existing Trimmly staff member to join this salon.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            onClose();
            onOpenInvitationHistory();
          }}
          style={[styles.optionRow, { borderColor: theme.colors.border }]}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="time-outline" size={20} color={theme.colors.ink} />
          </View>
          <View style={styles.textCol}>
            <AppText variant="body" weight="700">
              Invitation History
            </AppText>
            <AppText variant="caption" color="secondary">
              View pending, accepted, declined, expired and revoked invitations.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Pressable>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 60
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    gap: 2
  }
});
