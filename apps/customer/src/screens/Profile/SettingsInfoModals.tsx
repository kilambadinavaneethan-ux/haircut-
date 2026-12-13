import React, { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Input, type IoniconName, ModalSheet, useTheme } from '@quickcut/ui';

export type GuideTopicKey = 'checkin' | 'waittimes' | 'privacy';

interface GuideTopicContent {
  title: string;
  subtitle: string;
  points: { icon: IoniconName; heading: string; body: string }[];
}

const GUIDE_TOPICS: Record<GuideTopicKey, GuideTopicContent> = {
  checkin: {
    title: 'How Queue Check-In Works',
    subtitle: 'Join remotely, check in with your QR pass, pay at the shop',
    points: [
      {
        icon: 'ticket-outline',
        heading: '1. Join from anywhere',
        body: 'Pick a nearby barbershop and take a live queue ticket before leaving home.'
      },
      {
        icon: 'qr-code-outline',
        heading: '2. Scan on arrival',
        body: 'Open Live Queue and show your Arrival Check-In Pass QR code to your barber when you walk in.'
      },
      {
        icon: 'cash-outline',
        heading: '3. Pay the shop directly',
        body: 'Settle your haircut bill at the counter via cash, UPI, or card once your cut is done.'
      }
    ]
  },
  waittimes: {
    title: 'How Wait Times Work',
    subtitle: 'Dynamic estimates powered by live shop capacity',
    points: [
      {
        icon: 'people-outline',
        heading: 'Active barber routing',
        body: 'Wait estimates simulate active barbers and sum the service durations of tickets ahead of yours.'
      },
      {
        icon: 'sync-outline',
        heading: 'Realtime sync (30-second fallback)',
        body: 'As barbers start or complete cuts, your queue position and wait time update automatically.'
      },
      {
        icon: 'notifications-outline',
        heading: '2-ahead heads-up',
        body: 'When Queue Turn Alerts are enabled, QuickCut notifies you when only 2 customers remain ahead.'
      }
    ]
  },
  privacy: {
    title: 'Privacy & Legal',
    subtitle: 'How QuickCut protects your account & telemetry',
    points: [
      {
        icon: 'shield-checkmark-outline',
        heading: 'Protected account data',
        body: 'Your profile, phone number, and queue history are scoped strictly to your authenticated session. Use the Privacy switches in Settings to hide your name or phone number from shop owners and staff.'
      },
      {
        icon: 'location-outline',
        heading: 'On-demand location',
        body: 'GPS coordinates are only used locally to calculate distances to approved barbershops nearby.'
      },
      {
        icon: 'lock-closed-outline',
        heading: 'No third-party contact sales',
        body: 'QuickCut never sells or shares your personal contact details with advertisers.'
      }
    ]
  }
};

interface SettingsGuideModalProps {
  topic: GuideTopicKey | null;
  onClose: () => void;
}

export function SettingsGuideModal({ topic, onClose }: SettingsGuideModalProps) {
  const theme = useTheme();
  const content = topic ? GUIDE_TOPICS[topic] : null;

  return (
    <ModalSheet
      visible={topic !== null}
      onClose={onClose}
      title={content?.title}
      subtitle={content?.subtitle}
      footer={<Button label="Got it" variant="primary" fullWidth onPress={onClose} />}
    >
      {content ? (
        <View style={styles.pointsList}>
          {content.points.map(point => (
            <View
              key={point.heading}
              style={[
                styles.pointCard,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.borderSubtle,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <View
                style={[
                  styles.pointIconBox,
                  {
                    backgroundColor: theme.colors.accentSoft,
                    borderRadius: theme.radius.sm
                  }
                ]}
              >
                <Ionicons name={point.icon} size={18} color={theme.colors.ink} />
              </View>
              <View style={styles.pointText}>
                <AppText variant="body" weight="700" color="primary">
                  {point.heading}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {point.body}
                </AppText>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ModalSheet>
  );
}

interface FeedbackModalProps {
  visible: boolean;
  userEmail?: string;
  onClose: () => void;
}

export function FeedbackModal({ visible, userEmail, onClose }: FeedbackModalProps) {
  const [message, setMessage] = useState('');

  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed) {
      Alert.alert('Message Needed', 'Please enter your idea or question before sending.');
      return;
    }

    const subject = encodeURIComponent('QuickCut Customer Feedback');
    const body = encodeURIComponent(
      `${trimmed}\n\n---\nAccount: ${userEmail || 'QuickCut Customer'}`
    );
    const mailUrl = `mailto:support@quickcut.com?subject=${subject}&body=${body}`;

    Linking.canOpenURL(mailUrl)
      .then(async supported => {
        if (supported) {
          await Linking.openURL(mailUrl);
          setMessage('');
          onClose();
          Alert.alert(
            'Thank You',
            'Your note is ready for our team at support@quickcut.com. We read every message.'
          );
        } else {
          Alert.alert(
            'Email App Unavailable',
            'Please write to support@quickcut.com with your feedback.'
          );
        }
      })
      .catch(() => {
        Alert.alert(
          'Email App Unavailable',
          'Please write to support@quickcut.com with your feedback.'
        );
      });
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Got an Idea?"
      subtitle="We read every message — share feedback or ask for help"
      footer={
        <View style={styles.footerRow}>
          <Button label="Cancel" variant="outline" onPress={onClose} style={styles.footerBtn} />
          <Button
            label="Send Message"
            variant="primary"
            icon="send-outline"
            onPress={handleSend}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <Input
        label="Your message"
        placeholder="Tell us what would make QuickCut better for your visits..."
        value={message}
        onChangeText={setMessage}
        multiline
        numberOfLines={4}
        textAlignVertical="top"
        style={styles.multilineInput}
      />
      <AppText variant="caption" color="muted">
        Direct concierge email: support@quickcut.com
      </AppText>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  pointsList: {
    gap: 10
  },
  pointCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderWidth: 1
  },
  pointIconBox: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pointText: {
    flex: 1,
    gap: 2
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  },
  multilineInput: {
    minHeight: 96,
    paddingTop: 10
  }
});
