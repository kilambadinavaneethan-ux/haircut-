import React, { useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCustomerDataExport,
  getSupabaseClient,
  type LegalDocType,
  THIRD_PARTY_DATA_PROCESSORS,
  TRIMLY_LEGAL_BUSINESS_DETAILS
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ErrorBanner,
  Input,
  ModalSheet,
  trimlyAlert,
  useTheme
} from '@quickcut/ui';
import { LegalDocumentModal } from './LegalDocumentModal';
import { SettingsRow, SettingsSection } from './SettingsPrimitives';

interface PrivacyLegalViewProps {
  userId?: string;
  language: 'en' | 'ta';
  onOpenDeleteAccount: () => void;
  onOpenAbout: () => void;
  onNotice?: (kind: 'success' | 'error', msg: string) => void;
}

export function PrivacyLegalView({
  userId,
  language,
  onOpenDeleteAccount,
  onOpenAbout,
  onNotice
}: PrivacyLegalViewProps) {
  const theme = useTheme();
  const isTa = language === 'ta';

  const [activeDoc, setActiveDoc] = useState<LegalDocType | null>(null);
  const [marketingEmail, setMarketingEmail] = useState(false);
  const [marketingSms, setMarketingSms] = useState(false);
  const [optionalDiagnostics, setOptionalDiagnostics] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [grievanceOpen, setGrievanceOpen] = useState(false);
  const [grievanceSubject, setGrievanceSubject] = useState('');
  const [grievanceDetails, setGrievanceDetails] = useState('');
  const [grievanceError, setGrievanceError] = useState<string | null>(null);
  const [submittingGrievance, setSubmittingGrievance] = useState(false);

  const trackColor = {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };

  const recordConsentToggle = async (
    purpose: 'marketing_email' | 'marketing_sms' | 'optional_diagnostics',
    granted: boolean
  ) => {
    try {
      await getSupabaseClient().rpc(
        'record_user_consent' as never,
        {
          p_doc_type: 'privacy_policy',
          p_doc_version: '1.0.0',
          p_consent_purpose: purpose,
          p_granted: granted,
          p_source_app: 'customer'
        } as never
      );
      onNotice?.(
        'success',
        granted
          ? isTa
            ? 'விருப்பம் சேமிக்கப்பட்டது.'
            : 'Preference saved.'
          : isTa
            ? 'ஒப்புதல் விலக்கப்பட்டது.'
            : 'Consent withdrawn.'
      );
    } catch {
      onNotice?.(
        'success',
        isTa
          ? 'உள்ளூர் விருப்பம் புதுப்பிக்கப்பட்டது.'
          : 'Preference updated locally. Remote sync requires latest migration.'
      );
    }
  };

  const handleManagePermissions = () => {
    if (Platform.OS === 'web') {
      trimlyAlert(
        isTa ? 'அனுமதிகள்' : 'Device Permissions',
        isTa
          ? 'உலாவி அமைப்புகளில் இருப்பிடம் மற்றும் அறிவிப்பு அனுமதிகளை நிர்வகிக்கலாம்.'
          : 'Manage location and notification permissions in your browser site settings.'
      );
      return;
    }
    Linking.openSettings().catch(() => {
      trimlyAlert(
        isTa ? 'அமைப்புகளைத் திறக்க முடியவில்லை' : 'Unable to Open Settings',
        isTa
          ? 'தயவுசெய்து உங்கள் தொலைபேசி அமைப்புகள் → செயலிகள் → Trimmly-க்குச் செல்லவும்.'
          : 'Please open device Settings → Apps → Trimmly to manage permissions.'
      );
    });
  };

  const handleDownloadData = async () => {
    if (!userId) {
      trimlyAlert(
        isTa ? 'உள்நுழைவு தேவை' : 'Sign In Required',
        isTa ? 'உங்கள் தரவைப் பதிவிறக்க உள்நுழையவும்.' : 'Please sign in to export your personal data.'
      );
      return;
    }
    setExporting(true);
    try {
      const { data, error } = await getSupabaseClient().rpc('get_my_privacy_data_export' as never);
      const payload =
        !error && data
          ? data
          : formatCustomerDataExport({
              profile: { id: userId },
              consents: [
                { purpose: 'marketing_email', granted: marketingEmail },
                { purpose: 'marketing_sms', granted: marketingSms },
                { purpose: 'optional_diagnostics', granted: optionalDiagnostics }
              ],
              bookings: [],
              reviews: [],
              walletSummary: null,
              privacyRequests: []
            });
      await Share.share({
        title: 'Trimmly Personal Data Export',
        message: JSON.stringify(payload, null, 2)
      });
    } catch {
      onNotice?.(
        'error',
        isTa ? 'தரவு ஏற்றுமதி தோல்வியடைந்தது.' : 'Unable to export data right now. Please try again.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSubmitGrievance = async () => {
    if (grievanceSubject.trim().length < 3 || grievanceDetails.trim().length < 10) {
      setGrievanceError(
        isTa
          ? 'தலைப்பு மற்றும் குறைந்தபட்சம் 10 எழுத்துகள் கொண்ட விவரங்களை உள்ளிடவும்.'
          : 'Enter a subject and at least 10 characters describing your concern.'
      );
      return;
    }
    setGrievanceError(null);
    setSubmittingGrievance(true);
    try {
      const { data, error } = await getSupabaseClient().rpc(
        'submit_privacy_request' as never,
        {
          p_request_type: 'grievance',
          p_subject: grievanceSubject.trim(),
          p_details: grievanceDetails.trim()
        } as never
      );
      if (error) throw error;
      const refCode = (data as { reference_code?: string } | null)?.reference_code ?? 'LOGGED';
      setGrievanceSubject('');
      setGrievanceDetails('');
      setGrievanceOpen(false);
      trimlyAlert(
        isTa ? 'புகார் பதிவு செய்யப்பட்டது' : 'Grievance Submitted',
        isTa
          ? `குறிப்பு எண்: ${refCode}. 48 மணி நேரத்தில் உறுதிப்படுத்தல் மற்றும் 30 நாட்களில் தீர்வு வழங்கப்படும்.`
          : `Reference: ${refCode}. We aim to acknowledge within 48 hours and resolve within 30 days.`
      );
    } catch {
      setGrievanceError(
        isTa
          ? 'தற்போது புகாரைப் பதிவு செய்ய முடியவில்லை.'
          : 'Could not submit right now. You may also contact our Grievance Officer once configured.'
      );
    } finally {
      setSubmittingGrievance(false);
    }
  };

  return (
    <View style={styles.stack}>
      <SettingsSection title={isTa ? 'சட்டக் கொள்கைகள்' : 'Legal Policies'}>
        <SettingsRow
          icon="shield-checkmark-outline"
          title={isTa ? 'தனியுரிமைக் கொள்கை' : 'Privacy Policy'}
          subtitle={isTa ? 'வரைவு — சட்ட மதிப்பாய்வு நிலுவையில்' : 'Draft template • EN / TA'}
          onPress={() => setActiveDoc('privacy_policy')}
        />
        <SettingsRow
          icon="document-text-outline"
          title={isTa ? 'விதிமுறைகள் & நிபந்தனைகள்' : 'Terms & Conditions'}
          subtitle={isTa ? 'வரிசை, சலூன் & பயனர் விதிகள்' : 'Queues, roles & dispute rules'}
          onPress={() => setActiveDoc('terms_conditions')}
        />
        <SettingsRow
          icon="refresh-circle-outline"
          title={isTa ? 'ரத்து & பணம் திரும்பப்பெறும் கொள்கை' : 'Cancellation & Refund Policy'}
          subtitle={isTa ? 'Razorpay அசல் வழிமுறை விதிகள்' : 'Original-source & fee rules'}
          onPress={() => setActiveDoc('cancellation_refund_policy')}
        />
        <SettingsRow
          icon="wallet-outline"
          title={isTa ? 'பணப்பைக் கொள்கை' : 'Wallet Policy'}
          subtitle={isTa ? 'RBI PPI ஒழுங்குமுறை அறிவிப்பு' : 'Cash, credits & RBI notice'}
          onPress={() => setActiveDoc('wallet_policy')}
          isLast
        />
      </SettingsSection>

      <SettingsSection title={isTa ? 'தனியுரிமை விருப்பங்கள்' : 'Privacy Preferences'}>
        <SettingsRow
          icon="mail-outline"
          title={isTa ? 'சந்தைப்படுத்தல் மின்னஞ்சல்கள்' : 'Optional marketing emails'}
          subtitle={isTa ? 'இயல்புநிலையில் முடக்கம்' : 'Unchecked by default • withdraw anytime'}
          trailing={
            <Switch
              value={marketingEmail}
              onValueChange={val => {
                setMarketingEmail(val);
                void recordConsentToggle('marketing_email', val);
              }}
              accessibilityLabel="Optional marketing emails"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="chatbox-outline"
          title={isTa ? 'சந்தைப்படுத்தல் SMS' : 'Optional marketing SMS'}
          subtitle={isTa ? 'சலுகை அறிவிப்புகள் மட்டும்' : 'Promotional offers only'}
          trailing={
            <Switch
              value={marketingSms}
              onValueChange={val => {
                setMarketingSms(val);
                void recordConsentToggle('marketing_sms', val);
              }}
              accessibilityLabel="Optional marketing SMS"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
        <SettingsRow
          icon="analytics-outline"
          title={isTa ? 'விருப்பப் பிழைப் பகுப்பாய்வு' : 'Optional diagnostics'}
          subtitle={isTa ? 'தனிப்பட்ட விவரங்கள் தவிர்க்கப்படும்' : 'Redacted reliability signals only'}
          isLast
          trailing={
            <Switch
              value={optionalDiagnostics}
              onValueChange={val => {
                setOptionalDiagnostics(val);
                void recordConsentToggle('optional_diagnostics', val);
              }}
              accessibilityLabel="Optional diagnostics"
              trackColor={trackColor}
              thumbColor={theme.colors.surface}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title={isTa ? 'உங்கள் தரவு உரிமைகள்' : 'Your Data & Rights'}>
        <SettingsRow
          icon="settings-outline"
          title={isTa ? 'அனுமதிகளை நிர்வகி' : 'Manage Permissions'}
          subtitle={isTa ? 'இருப்பிடம் & அறிவிப்புகள்' : 'Location & notifications (OS settings)'}
          onPress={handleManagePermissions}
        />
        <SettingsRow
          icon="download-outline"
          title={isTa ? 'எனது தரவைப் பதிவிறக்கு' : 'Download My Data'}
          subtitle={
            exporting
              ? isTa
                ? 'தயாரிக்கப்படுகிறது...'
                : 'Preparing JSON export...'
              : 'Export account records (JSON)'
          }
          onPress={() => {
            if (!exporting) void handleDownloadData();
          }}
        />
        <SettingsRow
          icon="headset-outline"
          title={isTa ? 'ஆதரவு & புகார் அதிகாரியைத் தொடர்புகொள்' : 'Contact Support & Grievance'}
          subtitle={
            isTa
              ? '48 மணி நேரத்தில் பதில் • 30 நாட்களில் தீர்வு'
              : '48h acknowledgment • 30-day resolution SLA'
          }
          onPress={() => setGrievanceOpen(true)}
        />
        <SettingsRow
          icon="information-circle-outline"
          title={isTa ? 'டிரிம்லி பற்றி' : 'About Trimmly'}
          subtitle={isTa ? 'நிறுவன விவரங்கள் & பதிப்பு' : 'Business details & version'}
          onPress={onOpenAbout}
        />
        <SettingsRow
          icon="trash-outline"
          title={isTa ? 'எனது கணக்கை நீக்கு' : 'Delete My Account'}
          subtitle={isTa ? 'அணுகல் உடனடியாக நிறுத்தப்படும்' : 'Stop access & start recovery period'}
          destructive
          onPress={onOpenDeleteAccount}
          isLast
        />
      </SettingsSection>

      <View
        style={[
          styles.infoBox,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.borderSubtle
          }
        ]}
      >
        <View style={styles.infoHeader}>
          <Ionicons name="business-outline" size={16} color={theme.colors.ink} />
          <AppText variant="caption" weight="800" color="ink">
            {isTa ? 'நிறுவனம் & குறை தீர்ப்பு விவரங்கள்' : 'Business & Grievance Details'}
          </AppText>
        </View>
        <AppText variant="micro" color="secondary">
          {TRIMLY_LEGAL_BUSINESS_DETAILS.legalEntityName}
        </AppText>
        <AppText variant="micro" color="secondary">
          Support: {TRIMLY_LEGAL_BUSINESS_DETAILS.supportEmail}
        </AppText>
        <AppText variant="micro" color="secondary">
          Grievance Officer: {TRIMLY_LEGAL_BUSINESS_DETAILS.grievanceOfficerName}
        </AppText>
        <AppText variant="micro" color="secondary">
          Third-party processors:{' '}
          {THIRD_PARTY_DATA_PROCESSORS.map(p => p.name.split(' (')[0]).join(', ')}
        </AppText>
      </View>

      <LegalDocumentModal
        docType={activeDoc}
        language={language}
        onClose={() => setActiveDoc(null)}
      />

      <ModalSheet
        visible={grievanceOpen}
        onClose={() => setGrievanceOpen(false)}
        title={isTa ? 'புகார் / தனியுரிமை கோரிக்கை' : 'Submit Support / Grievance Request'}
        subtitle={
          isTa
            ? '48 மணி நேரத்தில் உறுதிப்படுத்தல் • 30 நாட்களுக்குள் தீர்வு'
            : 'India E-Commerce Rules SLA: 48h ack • 30-day resolution'
        }
        footer={
          <View style={styles.footerRow}>
            <Button
              label={isTa ? 'ரத்து' : 'Cancel'}
              variant="outline"
              onPress={() => setGrievanceOpen(false)}
              style={styles.flex1}
            />
            <Button
              label={isTa ? 'சமர்ப்பி' : 'Submit'}
              variant="primary"
              loading={submittingGrievance}
              onPress={() => void handleSubmitGrievance()}
              style={styles.flex1}
            />
          </View>
        }
      >
        <View style={styles.modalStack}>
          {grievanceError ? <ErrorBanner message={grievanceError} /> : null}
          <Input
            label={isTa ? 'தலைப்பு' : 'Subject'}
            placeholder={
              isTa ? 'உங்கள் புகாரின் சுருக்கம்' : 'Brief summary of your request or complaint'
            }
            value={grievanceSubject}
            onChangeText={setGrievanceSubject}
          />
          <Input
            label={isTa ? 'விவரங்கள்' : 'Details'}
            placeholder={
              isTa
                ? 'முழுமையான விவரங்களை இங்கே எழுதவும்...'
                : 'Describe your privacy, refund, or booking concern...'
            }
            value={grievanceDetails}
            onChangeText={setGrievanceDetails}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            style={{ minHeight: 96, paddingTop: 10 }}
          />
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  infoBox: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  flex1: { flex: 1 },
  modalStack: { gap: 10 }
});
