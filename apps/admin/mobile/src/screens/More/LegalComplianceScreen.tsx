import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  COMPLIANCE_CHECKLIST_ITEMS,
  COMPLIANCE_DEFAULT_DOCUMENTS,
  getSupabaseClient,
  hasAdminPermission,
  type LegalDocStatus,
  type LegalDocType,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
  validateLegalDocumentDraft
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  ModalSheet,
  Screen,
  SegmentedControl,
  showConfirmDialog,
  StatusPill,
  trimlyAlert,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';

type ComplianceTab = 'policies' | 'requests' | 'acceptances' | 'checklist';

interface RemoteLegalDocRow {
  id: string;
  doc_type: LegalDocType;
  version: string;
  title_en: string;
  title_ta: string;
  summary_en: string;
  summary_ta: string;
  body_en: string;
  body_ta: string;
  status: LegalDocStatus;
  effective_at: string | null;
  requires_reconsent: boolean;
  is_legal_reviewed: boolean;
  published_at: string | null;
}

interface RemotePrivacyRequestRow {
  id: string;
  reference_code: string;
  request_type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  subject: string;
  details: string;
  ack_due_at: string;
  resolution_due_at: string;
  created_at: string;
  resolution_note: string | null;
}

interface RemoteAcceptanceRow {
  id: string;
  user_id: string;
  doc_type: string;
  doc_version: string;
  consent_purpose: string;
  granted: boolean;
  source_app: string;
  accepted_at: string;
  withdrawn_at: string | null;
}

interface LegalComplianceScreenProps {
  adminScope: AdminSubrole | null;
  bottomInset: number;
  onBack: () => void;
}

const CHECKLIST_STATUS_LABELS: Record<
  string,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  completed_verified: { label: 'Verified', tone: 'success' },
  partially_completed: { label: 'Partial', tone: 'warning' },
  critical_issue: { label: 'Critical', tone: 'danger' },
  manual_config: { label: 'Config Needed', tone: 'neutral' },
  legal_review: { label: 'Legal Review', tone: 'warning' }
};

export function LegalComplianceScreen({
  adminScope,
  bottomInset,
  onBack
}: LegalComplianceScreenProps) {
  const theme = useTheme();
  const tabBarHeight = useTabBarHeight();
  const canManage = hasAdminPermission(adminScope, 'legal.manage');
  const canPublish = hasAdminPermission(adminScope, 'legal.publish');
  const canManageRequests =
    hasAdminPermission(adminScope, 'privacy.manage') ||
    hasAdminPermission(adminScope, 'grievances.manage');

  const [tab, setTab] = useState<ComplianceTab>('policies');
  const [docs, setDocs] = useState<RemoteLegalDocRow[]>([]);
  const [requests, setRequests] = useState<RemotePrivacyRequestRow[]>([]);
  const [acceptances, setAcceptances] = useState<RemoteAcceptanceRow[]>([]);
  const [loadNotice, setLoadNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Draft Editor Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftType, setDraftType] = useState<LegalDocType>('privacy_policy');
  const [draftVersion, setDraftVersion] = useState('1.0.0');
  const [draftTitleEn, setDraftTitleEn] = useState('');
  const [draftTitleTa, setDraftTitleTa] = useState('');
  const [draftBodyEn, setDraftBodyEn] = useState('');
  const [draftBodyTa, setDraftBodyTa] = useState('');
  const [draftReviewed, setDraftReviewed] = useState(false);
  const [draftReconsent, setDraftReconsent] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const loadComplianceData = useCallback(async () => {
    setLoading(true);
    setLoadNotice(null);
    const supabase = getSupabaseClient();
    try {
      const [docsRes, reqRes, accRes] = await Promise.all([
        supabase
          .from('legal_documents' as never)
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(50),
        supabase
          .from('privacy_requests' as never)
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('user_policy_acceptances' as never)
          .select('*')
          .order('accepted_at', { ascending: false })
          .limit(50)
      ]);
      if (docsRes.error && reqRes.error) {
        setLoadNotice(
          'Compliance migration (20261227000005) is not yet applied to this database. Showing bundled draft templates & checklist.'
        );
      } else {
        setDocs((docsRes.data ?? []) as RemoteLegalDocRow[]);
        setRequests((reqRes.data ?? []) as RemotePrivacyRequestRow[]);
        setAcceptances((accRes.data ?? []) as RemoteAcceptanceRow[]);
      }
    } catch {
      setLoadNotice('Could not load remote compliance records. Showing local checklist templates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadComplianceData();
  }, [loadComplianceData]);

  const openTemplateInEditor = (docType: LegalDocType) => {
    const tpl = COMPLIANCE_DEFAULT_DOCUMENTS.find(d => d.docType === docType);
    if (!tpl) return;
    setDraftType(docType);
    setDraftVersion(tpl.version);
    setDraftTitleEn(tpl.titleEn);
    setDraftTitleTa(tpl.titleTa);
    setDraftBodyEn(tpl.sections.map(s => `${s.headingEn}\n${s.bodyEn}`).join('\n\n'));
    setDraftBodyTa(tpl.sections.map(s => `${s.headingTa}\n${s.bodyTa}`).join('\n\n'));
    setDraftReviewed(false);
    setDraftReconsent(false);
    setEditorError(null);
    setEditorOpen(true);
  };

  const handleSaveDraft = async () => {
    const check = validateLegalDocumentDraft({
      version: draftVersion,
      titleEn: draftTitleEn,
      titleTa: draftTitleTa,
      bodyEn: draftBodyEn,
      bodyTa: draftBodyTa
    });
    if (!check.valid) {
      setEditorError(check.errors.join(' '));
      return;
    }
    setEditorError(null);
    setSavingDraft(true);
    try {
      const { error } = await getSupabaseClient().rpc(
        'admin_upsert_legal_document' as never,
        {
          p_doc_type: draftType,
          p_version: draftVersion.trim(),
          p_title_en: draftTitleEn.trim(),
          p_title_ta: draftTitleTa.trim(),
          p_summary_en: '',
          p_summary_ta: '',
          p_body_en: draftBodyEn.trim(),
          p_body_ta: draftBodyTa.trim(),
          p_effective_at: null,
          p_requires_reconsent: draftReconsent,
          p_is_legal_reviewed: draftReviewed
        } as never
      );
      if (error) throw error;
      setEditorOpen(false);
      trimlyAlert(
        'Draft Saved',
        'Policy draft saved without publishing. Legal review is required before publish.'
      );
      void loadComplianceData();
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublishDoc = (doc: RemoteLegalDocRow) => {
    if (!canPublish) return;
    if (!doc.is_legal_reviewed) {
      trimlyAlert(
        'Legal Review Required',
        'Mark this draft as reviewed by qualified counsel before publishing.'
      );
      return;
    }
    showConfirmDialog({
      title: 'Publish Policy Version?',
      message: `Publish ${doc.doc_type} v${doc.version}? Previous published version will be archived.${
        doc.requires_reconsent ? ' Users will be flagged for re-consent.' : ''
      }`,
      confirmLabel: 'Publish',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        const { error } = await getSupabaseClient().rpc(
          'admin_publish_legal_document' as never,
          { p_document_id: doc.id, p_requires_reconsent: doc.requires_reconsent } as never
        );
        if (error) {
          trimlyAlert('Publish Failed', error.message);
          return;
        }
        trimlyAlert('Published', `${doc.doc_type} v${doc.version} is now live.`);
        void loadComplianceData();
      }
    });
  };

  const handleUpdateRequestStatus = async (reqId: string, status: PrivacyRequestStatus) => {
    try {
      const { error } = await getSupabaseClient().rpc(
        'admin_update_privacy_request' as never,
        { p_request_id: reqId, p_status: status } as never
      );
      if (error) throw error;
      void loadComplianceData();
    } catch (err) {
      trimlyAlert(
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update request.'
      );
    }
  };

  return (
    <Screen scroll bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
      <View style={styles.headerRow}>
        <TouchableOpacity
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to More menu"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <AppText variant="title" weight="800" color="primary">
            Legal & Compliance
          </AppText>
          <AppText variant="caption" color="secondary">
            Policies, DSARs, 48h/30d grievances & 20-point launch checklist
          </AppText>
        </View>
      </View>

      {loadNotice ? (
        <View style={{ marginBottom: 12 }}>
          <ErrorBanner
            message={loadNotice}
            onRetry={() => void loadComplianceData()}
            retryLabel="Refresh"
          />
        </View>
      ) : null}

      <SegmentedControl
        options={[
          { key: 'policies', label: 'Policies' },
          { key: 'requests', label: 'Requests' },
          { key: 'acceptances', label: 'Consents' },
          { key: 'checklist', label: 'Checklist' }
        ]}
        value={tab}
        onChange={next => setTab(next as ComplianceTab)}
        style={{ marginBottom: 14 }}
      />

      {tab === 'policies' ? (
        <View style={styles.stack}>
          {canManage ? (
            <Card style={{ gap: 8 }}>
              <AppText variant="caption" weight="800" color="ink">
                Create Draft From Template (Never Auto-Publishes)
              </AppText>
              <View style={styles.chipWrap}>
                {COMPLIANCE_DEFAULT_DOCUMENTS.map(tpl => (
                  <Button
                    key={tpl.docType}
                    label={tpl.docType.replace(/_/g, ' ')}
                    size="sm"
                    variant="outline"
                    onPress={() => openTemplateInEditor(tpl.docType)}
                  />
                ))}
              </View>
            </Card>
          ) : null}

          {docs.length === 0 ? (
            <Card>
              <AppText variant="caption" color="secondary">
                {loading
                  ? 'Loading policy drafts...'
                  : 'No policy rows saved in database yet. Use the template buttons above to save a draft (Super Admin only).'}
              </AppText>
            </Card>
          ) : (
            docs.map(doc => (
              <Card key={doc.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="body" weight="800" color="primary">
                    {doc.doc_type.replace(/_/g, ' ')} • v{doc.version}
                  </AppText>
                  <StatusPill
                    label={doc.status.toUpperCase()}
                    tone={
                      doc.status === 'published'
                        ? 'success'
                        : doc.status === 'draft'
                          ? 'warning'
                          : 'neutral'
                    }
                  />
                </View>
                <AppText variant="caption" color="secondary">
                  {doc.title_en}
                </AppText>
                <AppText variant="micro" color="muted">
                  Legal reviewed: {doc.is_legal_reviewed ? 'Yes' : 'No'} • Re-consent:{' '}
                  {doc.requires_reconsent ? 'Required' : 'No'}
                </AppText>
                {doc.status === 'draft' && canPublish ? (
                  <Button
                    label="Publish Version"
                    size="sm"
                    variant="primary"
                    onPress={() => handlePublishDoc(doc)}
                  />
                ) : null}
              </Card>
            ))
          )}
        </View>
      ) : null}

      {tab === 'requests' ? (
        <View style={styles.stack}>
          {requests.length === 0 ? (
            <Card>
              <AppText variant="caption" color="secondary">
                No privacy, deletion, grievance, or refund complaint requests logged yet.
              </AppText>
            </Card>
          ) : (
            requests.map(r => (
              <Card key={r.id} style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="800" color="ink">
                    {r.reference_code} • {r.request_type.replace(/_/g, ' ')}
                  </AppText>
                  <StatusPill
                    label={r.status}
                    tone={
                      r.status === 'resolved'
                        ? 'success'
                        : r.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                    }
                  />
                </View>
                <AppText variant="body" weight="700" color="primary">
                  {r.subject}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {r.details}
                </AppText>
                <AppText variant="micro" color="muted">
                  Ack due: {new Date(r.ack_due_at).toLocaleString()} • Resolution due:{' '}
                  {new Date(r.resolution_due_at).toLocaleDateString()}
                </AppText>
                {canManageRequests && r.status !== 'resolved' ? (
                  <View style={styles.chipWrap}>
                    {r.status === 'open' ? (
                      <Button
                        label="Acknowledge"
                        size="sm"
                        variant="outline"
                        onPress={() => void handleUpdateRequestStatus(r.id, 'acknowledged')}
                      />
                    ) : null}
                    <Button
                      label="Mark Resolved"
                      size="sm"
                      variant="primary"
                      onPress={() => void handleUpdateRequestStatus(r.id, 'resolved')}
                    />
                  </View>
                ) : null}
              </Card>
            ))
          )}
        </View>
      ) : null}

      {tab === 'acceptances' ? (
        <View style={styles.stack}>
          {acceptances.length === 0 ? (
            <Card>
              <AppText variant="caption" color="secondary">
                No customer policy acceptances or consent withdrawals recorded yet.
              </AppText>
            </Card>
          ) : (
            acceptances.map(a => (
              <Card key={a.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="700" color="primary">
                    {a.consent_purpose} • {a.doc_type} v{a.doc_version}
                  </AppText>
                  <StatusPill
                    label={a.granted ? 'GRANTED' : 'WITHDRAWN'}
                    tone={a.granted ? 'success' : 'neutral'}
                  />
                </View>
                <AppText variant="micro" color="muted">
                  App: {a.source_app} • {new Date(a.accepted_at).toLocaleString()}
                </AppText>
              </Card>
            ))
          )}
        </View>
      ) : null}

      {tab === 'checklist' ? (
        <View style={styles.stack}>
          {COMPLIANCE_CHECKLIST_ITEMS.map(item => {
            const meta =
              CHECKLIST_STATUS_LABELS[item.defaultStatus] ?? CHECKLIST_STATUS_LABELS.legal_review;
            return (
              <Card key={item.itemNumber} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <AppText variant="caption" weight="800" color="primary" style={{ flex: 1 }}>
                    #{item.itemNumber} {item.title}
                  </AppText>
                  <StatusPill label={meta.label} tone={meta.tone} />
                </View>
                <AppText variant="micro" color="muted">
                  {item.category} • Priority {item.priority}
                </AppText>
                <AppText variant="caption" color="secondary">
                  {item.notes}
                </AppText>
              </Card>
            );
          })}
        </View>
      ) : null}

      <ModalSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={`Draft: ${draftType.replace(/_/g, ' ')}`}
        subtitle="Saved strictly as draft until legal review is confirmed"
        footer={
          <View style={styles.rowBetween}>
            <Button
              label="Cancel"
              variant="outline"
              onPress={() => setEditorOpen(false)}
              style={{ flex: 1 }}
            />
            <Button
              label="Save Draft"
              variant="primary"
              loading={savingDraft}
              onPress={() => void handleSaveDraft()}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        <View style={styles.stack}>
          {editorError ? <ErrorBanner message={editorError} /> : null}
          <Input label="Version (e.g. 1.0.0)" value={draftVersion} onChangeText={setDraftVersion} />
          <Input label="English Title" value={draftTitleEn} onChangeText={setDraftTitleEn} />
          <Input label="Tamil Title" value={draftTitleTa} onChangeText={setDraftTitleTa} />
          <Input
            label="English Body"
            value={draftBodyEn}
            onChangeText={setDraftBodyEn}
            multiline
            numberOfLines={4}
            style={{ minHeight: 96 }}
          />
          <Input
            label="Tamil Body"
            value={draftBodyTa}
            onChangeText={setDraftBodyTa}
            multiline
            numberOfLines={4}
            style={{ minHeight: 96 }}
          />
          <View style={styles.rowBetween}>
            <AppText variant="caption" weight="600" style={{ flex: 1 }}>
              Qualified legal counsel reviewed this draft
            </AppText>
            <Switch
              value={draftReviewed}
              onValueChange={setDraftReviewed}
              accessibilityLabel="Legal counsel reviewed"
            />
          </View>
          <View style={styles.rowBetween}>
            <AppText variant="caption" weight="600" style={{ flex: 1 }}>
              Require customer re-consent on publish
            </AppText>
            <Switch
              value={draftReconsent}
              onValueChange={setDraftReconsent}
              accessibilityLabel="Require customer re-consent"
            />
          </View>
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  stack: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }
});
