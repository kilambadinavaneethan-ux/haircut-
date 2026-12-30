import { ACTIVE_SUPPORT_EMAIL } from '@quickcut/shared';
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  ErrorBanner,
  Input,
  type IoniconName,
  ModalSheet,
  useTheme
} from '@quickcut/ui';

export type GuideTopicKey = 'checkin' | 'waittimes' | 'privacy' | 'faqs' | 'legal';

interface GuideTopicContent {
  title: string;
  subtitle: string;
  points: { icon: IoniconName; heading: string; body: string }[];
}

const GUIDE_TOPICS: Record<GuideTopicKey, GuideTopicContent> = {
  checkin: {
    title: 'How Check-In Works',
    subtitle: 'Join remotely, scan on arrival, pay the salon directly',
    points: [
      {
        icon: 'ticket-outline',
        heading: '1. Join or book remotely',
        body: 'Select an open salon and join the live queue or book an appointment slot before leaving home.'
      },
      {
        icon: 'qr-code-outline',
        heading: '2. Show QR pass on arrival',
        body: 'Open My Queue and present your arrival QR pass or Customer ID at the front desk to check in.'
      },
      {
        icon: 'cash-outline',
        heading: '3. Pay service fee at salon',
        body: 'Settle your haircut or grooming service total at the shop via cash, UPI, or card once complete.'
      }
    ]
  },
  waittimes: {
    title: 'How Wait Times Work',
    subtitle: 'Real-time estimates from active stylists and queue capacity',
    points: [
      {
        icon: 'people-outline',
        heading: 'Active stylist simulation',
        body: 'Estimates model active stylists and sum service durations across active tickets and overlapping appointments.'
      },
      {
        icon: 'sync-outline',
        heading: 'Live updates',
        body: 'Wait times refresh via Supabase Realtime with automatic 30-second fallback polling when enabled.'
      },
      {
        icon: 'notifications-outline',
        heading: 'Turn alerts',
        body: 'When Queue turn alerts are enabled, Trimmly notifies you as your chair turn approaches.'
      }
    ]
  },
  faqs: {
    title: 'Frequently Asked Questions',
    subtitle: 'Quick answers about queues, appointments, and fees',
    points: [
      {
        icon: 'card-outline',
        heading: 'How do convenience fees work?',
        body: 'When enabled, Trimmly charges one small convenience fee per booking. Haircut charges are paid directly at the salon.'
      },
      {
        icon: 'calendar-outline',
        heading: 'Live queue vs appointment?',
        body: 'Live Queue holds your place right away during open hours. Appointments let you reserve a future date and time slot.'
      },
      {
        icon: 'shield-checkmark-outline',
        heading: 'Can I hide my phone or name?',
        body: 'Yes. Open Settings > Privacy to show only your Customer QC ID to salon staff instead of your name or phone.'
      }
    ]
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Trimmly handles your account and location data',
    points: [
      {
        icon: 'shield-checkmark-outline',
        heading: 'Scoped customer records',
        body: 'Your profile, phone number, and queue history are scoped to your authenticated account with Row Level Security.'
      },
      {
        icon: 'location-outline',
        heading: 'Foreground location only',
        body: 'Location is used only to discover nearby salons, calculate distances, and sync authorized preferences in the foreground.'
      },
      {
        icon: 'lock-closed-outline',
        heading: 'No third-party ad sales',
        body: 'Trimmly never sells your contact details or personal queue history to third-party advertisers.'
      }
    ]
  },
  legal: {
    title: 'Legal Information',
    subtitle: 'Terms of service, payments, and account recovery',
    points: [
      {
        icon: 'document-text-outline',
        heading: 'Independent salon services',
        body: 'Salons and stylists operate independently and receive 100% of haircut service revenue paid at the counter.'
      },
      {
        icon: 'receipt-outline',
        heading: 'Booking records & receipts',
        body: 'Platform transaction ledgers retain historical fee snapshots for accounting and customer refund protection.'
      },
      {
        icon: 'time-outline',
        heading: 'Account deletion recovery window',
        body: 'Deletion requests immediately disable sign-in access while keeping statutory records during the recovery period.'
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
      footer={<Button label="Close" variant="primary" fullWidth onPress={onClose} />}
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
  mode?: 'feedback' | 'contact';
  userEmail?: string;
  onClose: () => void;
  onSuccessMessage?: (msg: string) => void;
}

export function FeedbackModal({
  visible,
  mode = 'feedback',
  userEmail,
  onClose,
  onSuccessMessage
}: FeedbackModalProps) {
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isContact = mode === 'contact';
  const title = isContact ? 'Contact Trimmly Team' : 'Send Feedback';
  const subtitle = isContact
    ? `Reach our support team at ${ACTIVE_SUPPORT_EMAIL}`
    : 'Share suggestions or report an issue with Trimmly';

  const handleClose = () => {
    setErrorMsg(null);
    onClose();
  };

  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your message before sending.');
      return;
    }
    setErrorMsg(null);

    const subject = encodeURIComponent(
      isContact ? 'Trimmly Customer Support Request' : 'Trimmly Customer Feedback'
    );
    const body = encodeURIComponent(
      `${trimmed}\n\n---\nAccount: ${userEmail || 'Trimmly Customer'}`
    );
    const mailUrl = `mailto:${ACTIVE_SUPPORT_EMAIL}?subject=${subject}&body=${body}`;

    Linking.canOpenURL(mailUrl)
      .then(async supported => {
        if (!supported) {
          setErrorMsg(`No email app found. Write directly to ${ACTIVE_SUPPORT_EMAIL}.`);
          return;
        }
        await Linking.openURL(mailUrl);
        setMessage('');
        onClose();
        onSuccessMessage?.(
          isContact
            ? `Email composer opened for ${ACTIVE_SUPPORT_EMAIL}.`
            : 'Feedback ready in your email app.'
        );
      })
      .catch(() => {
        setErrorMsg(`Unable to open email app. Write directly to ${ACTIVE_SUPPORT_EMAIL}.`);
      });
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      title={title}
      subtitle={subtitle}
      footer={
        <View style={styles.footerRow}>
          <Button label="Cancel" variant="outline" onPress={handleClose} style={styles.footerBtn} />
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
      <View style={styles.modalStack}>
        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}
        <Input
          label="Your message"
          placeholder={
            isContact
              ? 'Describe how our team can help you...'
              : 'Tell us what would make Trimmly better...'
          }
          value={message}
          onChangeText={val => {
            setMessage(val);
            if (errorMsg) setErrorMsg(null);
          }}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          style={styles.multilineInput}
        />
        <AppText variant="caption" color="muted">
          Support email: {ACTIVE_SUPPORT_EMAIL}
        </AppText>
      </View>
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
  modalStack: {
    gap: 10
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
