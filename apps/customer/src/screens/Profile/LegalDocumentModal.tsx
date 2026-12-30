import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  COMPLIANCE_DEFAULT_DOCUMENTS,
  getSupabaseClient,
  type LegalDocType,
  type LegalDocumentDraft
} from '@quickcut/shared';
import { AppText, Button, ModalSheet, useTheme } from '@quickcut/ui';

interface RemoteLegalDoc {
  doc_type: LegalDocType;
  version: string;
  title_en: string;
  title_ta: string;
  summary_en: string;
  summary_ta: string;
  body_en: string;
  body_ta: string;
  status: 'draft' | 'published' | 'archived';
  effective_at: string | null;
}

interface LegalDocumentModalProps {
  docType: LegalDocType | null;
  language: 'en' | 'ta';
  onClose: () => void;
}

export function LegalDocumentModal({ docType, language, onClose }: LegalDocumentModalProps) {
  const theme = useTheme();
  const [remoteDoc, setRemoteDoc] = useState<RemoteLegalDoc | null>(null);

  useEffect(() => {
    if (!docType) {
      setRemoteDoc(null);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { data } = await getSupabaseClient().rpc('get_published_legal_documents' as never);
        const rows = (Array.isArray(data) ? data : []) as RemoteLegalDoc[];
        const found = rows.find(r => r.doc_type === docType) ?? null;
        if (alive) setRemoteDoc(found);
      } catch {
        // Gracefully display bundled draft template when remote RPC is not yet deployed
        if (alive) setRemoteDoc(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [docType]);

  const fallback: LegalDocumentDraft | undefined = docType
    ? COMPLIANCE_DEFAULT_DOCUMENTS.find(d => d.docType === docType)
    : undefined;

  const isPublished = remoteDoc?.status === 'published';
  const title = remoteDoc
    ? language === 'ta'
      ? remoteDoc.title_ta
      : remoteDoc.title_en
    : fallback
      ? language === 'ta'
        ? fallback.titleTa
        : fallback.titleEn
      : '';

  const subtitle = remoteDoc
    ? `${language === 'ta' ? 'பதிப்பு' : 'Version'} ${remoteDoc.version}${
        remoteDoc.effective_at ? ` • ${new Date(remoteDoc.effective_at).toLocaleDateString()}` : ''
      }`
    : fallback
      ? `${language === 'ta' ? 'வரைவு பதிப்பு' : 'Draft Version'} ${fallback.version}`
      : '';

  return (
    <ModalSheet
      visible={docType !== null}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <Button
          label={language === 'ta' ? 'மூடு' : 'Close'}
          variant="primary"
          fullWidth
          onPress={onClose}
        />
      }
    >
      {docType ? (
        <View style={styles.container}>
          {!isPublished ? (
            <View
              style={[
                styles.draftBanner,
                {
                  backgroundColor: theme.colors.status.warning.bg,
                  borderColor: theme.colors.status.warning.border
                }
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={theme.colors.status.warning.text}
              />
              <AppText
                variant="micro"
                weight="600"
                style={{ flex: 1, color: theme.colors.status.warning.text }}
              >
                {language === 'ta'
                  ? 'இது சட்ட மதிப்பாய்வு நிலுவையில் உள்ள வரைவுக் கொள்கையாகும். வெளியிடப்பட்ட பதிப்பல்ல.'
                  : 'DRAFT TEMPLATE — Pending qualified legal review and Super Admin publication. Not yet an active legal agreement.'}
              </AppText>
            </View>
          ) : null}

          {remoteDoc ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.borderSubtle
                }
              ]}
            >
              <AppText variant="body" color="primary" style={styles.bodyText}>
                {language === 'ta' ? remoteDoc.body_ta : remoteDoc.body_en}
              </AppText>
            </View>
          ) : fallback ? (
            fallback.sections.map(sec => (
              <View
                key={sec.headingEn}
                style={[
                  styles.sectionCard,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderColor: theme.colors.borderSubtle
                  }
                ]}
              >
                <AppText variant="caption" weight="800" color="ink">
                  {language === 'ta' ? sec.headingTa : sec.headingEn}
                </AppText>
                <AppText variant="caption" color="secondary" style={styles.bodyText}>
                  {language === 'ta' ? sec.bodyTa : sec.bodyEn}
                </AppText>
              </View>
            ))
          ) : null}
        </View>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10
  },
  draftBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1
  },
  sectionCard: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6
  },
  bodyText: {
    lineHeight: 20
  }
});
