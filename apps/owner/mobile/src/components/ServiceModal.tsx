import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  SALON_SERVICE_TEMPLATES,
  type SalonType,
  Service,
  type ServiceAudience,
  type ServiceTemplateItem
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner, Input, ModalSheet, useTheme, trimlyAlert } from '@quickcut/ui';

export interface ServiceModalProps {
  visible: boolean;
  editingService: Service | null;
  existingServices?: Service[];
  salonType?: SalonType | string | null;
  onClose: () => void;
  onManageStylists?: () => void;
  onSave: (values: {
    name: string;
    price: number;
    avg_minutes: number;
    service_audience: ServiceAudience;
    category?: string | null;
    supports_live_queue: boolean;
    supports_appointments: boolean;
    required_resource: string | null;
    is_active?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const SERVICE_CATEGORIES = [
  'Haircut',
  'Beard',
  'Hair Care',
  'Beauty',
  'Skin Care',
  'Nail Care',
  'Bridal',
  'Packages',
  'Other'
] as const;

const AUDIENCE_OPTIONS: { key: ServiceAudience; label: string }[] = [
  { key: 'men', label: 'Men' },
  { key: 'women', label: 'Women' },
  { key: 'all', label: 'Common' }
];

type BookingMode = 'both' | 'live_queue' | 'appointment';

const BOOKING_OPTIONS: { key: BookingMode; label: string }[] = [
  { key: 'both', label: 'Live Queue & Appointment' },
  { key: 'live_queue', label: 'Live Queue Only' },
  { key: 'appointment', label: 'Appointment Only' }
];

export function ServiceModal({
  visible,
  editingService,
  existingServices = [],
  salonType,
  onClose,
  onManageStylists,
  onSave
}: ServiceModalProps) {
  const theme = useTheme();

  const defaultAudience: ServiceAudience =
    salonType === 'men' ? 'men' : salonType === 'women' ? 'women' : 'all';

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Haircut');
  const [audience, setAudience] = useState<ServiceAudience>(defaultAudience);
  const [priceStr, setPriceStr] = useState('');
  const [durationStr, setDurationStr] = useState('25');
  const [bookingMode, setBookingMode] = useState<BookingMode>('both');
  const [requiresPrivateRoom, setRequiresPrivateRoom] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    price?: string;
    duration?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  const initialSnapshotRef = useRef<string>('');

  useEffect(() => {
    if (!visible) return;
    const initName = editingService?.name || '';
    const initCategory = editingService?.category || 'Haircut';
    const initAudience = (editingService?.service_audience as ServiceAudience) ?? defaultAudience;
    const initPrice = editingService ? String(editingService.price) : '';
    const initDuration = editingService ? String(editingService.avg_minutes) : '25';
    const qOk = editingService?.supports_live_queue ?? true;
    const aOk = editingService?.supports_appointments ?? true;
    const initBooking: BookingMode =
      qOk && aOk ? 'both' : qOk ? 'live_queue' : 'appointment';
    const initPrivate =
      editingService?.required_resource === 'private_room' ||
      editingService?.required_resource === 'bridal_room';
    const initActive = editingService?.is_active ?? true;

    setName(initName);
    setCategory(initCategory);
    setAudience(initAudience);
    setPriceStr(initPrice);
    setDurationStr(initDuration);
    setBookingMode(initBooking);
    setRequiresPrivateRoom(initPrivate);
    setIsActive(initActive);

    setShowSuggestions(false);
    setCategoryOpen(false);
    setAudienceOpen(false);
    setBookingOpen(false);
    setAdvancedOpen(false);
    setErrorMsg(null);
    setFieldErrors({});
    setSaving(false);

    initialSnapshotRef.current = JSON.stringify({
      initName,
      initCategory,
      initAudience,
      initPrice,
      initDuration,
      initBooking,
      initPrivate,
      initActive
    });
  }, [defaultAudience, editingService, visible]);

  const hasUnsavedChanges = useMemo(() => {
    if (!visible) return false;
    return (
      JSON.stringify({
        initName: name,
        initCategory: category,
        initAudience: audience,
        initPrice: priceStr,
        initDuration: durationStr,
        initBooking: bookingMode,
        initPrivate: requiresPrivateRoom,
        initActive: isActive
      }) !== initialSnapshotRef.current
    );
  }, [audience, bookingMode, category, durationStr, isActive, name, priceStr, requiresPrivateRoom, visible]);

  const prioritizedTemplates = useMemo(() => {
    const compat =
      salonType === 'men'
        ? SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'men' || t.audience === 'all')
        : salonType === 'women'
          ? SALON_SERVICE_TEMPLATES.filter(t => t.audience === 'women' || t.audience === 'all')
          : SALON_SERVICE_TEMPLATES;
    const q = name.trim().toLowerCase();
    if (!q) return compat.slice(0, 8);
    return compat.filter(
      t => t.name.toLowerCase().includes(q) || t.categoryName.toLowerCase().includes(q)
    );
  }, [name, salonType]);

  const groupedSuggestions = useMemo(() => {
    const groups = new Map<string, ServiceTemplateItem[]>();
    for (const tpl of prioritizedTemplates.slice(0, 10)) {
      const list = groups.get(tpl.categoryName) ?? [];
      list.push(tpl);
      groups.set(tpl.categoryName, list);
    }
    return Array.from(groups.entries());
  }, [prioritizedTemplates]);

  const handleSelectTemplate = (tpl: ServiceTemplateItem) => {
    setName(tpl.name);
    setCategory(tpl.categoryName);
    setAudience(tpl.audience);
    setDurationStr(String(tpl.recommendedMinutes));
    const mode: BookingMode =
      tpl.supportsLiveQueue && tpl.supportsAppointments
        ? 'both'
        : tpl.supportsLiveQueue
          ? 'live_queue'
          : 'appointment';
    setBookingMode(mode);
    setRequiresPrivateRoom(
      tpl.requiredResource === 'private_room' || tpl.requiredResource === 'bridal_room'
    );
    setShowSuggestions(false);
    setFieldErrors({});
  };

  const handleRequestClose = () => {
    if (saving) return;
    if (hasUnsavedChanges) {
      trimlyAlert('Discard changes?', 'You have unsaved changes. Discard them?', [
        { text: 'Keep Editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onClose }
      ]);
      return;
    }
    onClose();
  };

  const performSave = async (
    trimmedName: string,
    parsedPrice: number,
    parsedMinutes: number
  ) => {
    setSaving(true);
    setErrorMsg(null);
    const res = await onSave({
      name: trimmedName,
      price: parsedPrice,
      avg_minutes: parsedMinutes,
      service_audience: audience,
      category: category || null,
      supports_live_queue: bookingMode !== 'appointment',
      supports_appointments: bookingMode !== 'live_queue',
      required_resource: requiresPrivateRoom ? 'private_room' : null,
      is_active: isActive
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save service.');
    } else if (!editingService) {
      trimlyAlert('Service added successfully', `"${trimmedName}" is now on your service menu.`);
    }
  };

  const handleSubmit = async () => {
    if (saving) return;
    const nextErrors: { name?: string; price?: string; duration?: string } = {};
    const trimmedName = name.trim();

    if (!trimmedName) {
      nextErrors.name = 'Please enter a service name.';
    }

    const trimmedPrice = priceStr.trim();
    const parsedPrice = Number(trimmedPrice);
    if (!trimmedPrice) {
      nextErrors.price = 'Please enter the service price.';
    } else if (!Number.isFinite(parsedPrice) || !/^\d+(?:\.\d{1,2})?$/.test(trimmedPrice)) {
      nextErrors.price = 'Please enter a valid amount.';
    }

    const parsedMinutes = Number(durationStr.trim());
    if (!Number.isInteger(parsedMinutes) || parsedMinutes < 5 || parsedMinutes > 360) {
      nextErrors.duration = 'Duration must be between 5 and 360 minutes.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMsg(nextErrors.name || nextErrors.price || nextErrors.duration || null);
      return;
    }

    setFieldErrors({});
    setErrorMsg(null);

    const duplicate = existingServices.find(
      s =>
        s.id !== editingService?.id &&
        s.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        (s.service_audience || 'all') === audience
    );
    if (duplicate) {
      trimlyAlert(
        'Duplicate Service',
        `A service named "${duplicate.name}" already exists for this audience. Save anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Save Anyway',
            onPress: () => void performSave(trimmedName, parsedPrice, parsedMinutes)
          }
        ]
      );
      return;
    }

    await performSave(trimmedName, parsedPrice, parsedMinutes);
  };

  const closeAllDropdowns = () => {
    setCategoryOpen(false);
    setAudienceOpen(false);
    setBookingOpen(false);
  };

  const audienceLabel = AUDIENCE_OPTIONS.find(o => o.key === audience)?.label || 'Common';
  const bookingLabel =
    BOOKING_OPTIONS.find(o => o.key === bookingMode)?.label || 'Live Queue & Appointment';

  return (
    <ModalSheet
      visible={visible}
      onClose={handleRequestClose}
      title={editingService ? 'Edit Service' : 'Add Service'}
      footer={
        <Button
          label={editingService ? 'Save Changes' : 'Save Service'}
          variant="primary"
          loading={saving}
          disabled={saving}
          fullWidth
          onPress={() => void handleSubmit()}
        />
      }
    >
      <View style={styles.formGap}>
        {errorMsg ? <ErrorBanner message={errorMsg} /> : null}

        {/* 1. Service Name (Searchable Autocomplete) */}
        <View>
          <Input
            label="Service Name"
            placeholder="Search or enter service name"
            value={name}
            onFocus={() => {
              closeAllDropdowns();
              if (!editingService) setShowSuggestions(true);
            }}
            onChangeText={val => {
              setName(val);
              if (!editingService) setShowSuggestions(true);
            }}
            editable={!saving}
            leftIcon="cut-outline"
          />
          {fieldErrors.name ? (
            <AppText variant="micro" color="danger" style={styles.fieldErrText}>
              {fieldErrors.name}
            </AppText>
          ) : null}

          {showSuggestions && !editingService && groupedSuggestions.length > 0 ? (
            <View
              style={[
                styles.suggestCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <View style={styles.suggestHeader}>
                <AppText variant="micro" weight="800" color="secondary">
                  SUGGESTIONS
                </AppText>
                <Pressable onPress={() => setShowSuggestions(false)} hitSlop={8}>
                  <AppText variant="micro" weight="700" color="accent">
                    Hide
                  </AppText>
                </Pressable>
              </View>
              {groupedSuggestions.map(([catName, items]) => (
                <View key={catName} style={styles.suggestGroup}>
                  <AppText variant="micro" color="muted" weight="700" style={styles.catGroupTitle}>
                    {catName}
                  </AppText>
                  {items.map(tpl => (
                    <Pressable
                      key={tpl.name}
                      onPress={() => handleSelectTemplate(tpl)}
                      style={[
                        styles.suggestRow,
                        { borderBottomColor: theme.colors.borderSubtle }
                      ]}
                    >
                      <AppText variant="body" weight="600" style={styles.flexOne}>
                        {tpl.name}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {tpl.recommendedMinutes}m
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* 2. Service Category Dropdown */}
        <View>
          <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
            Service Category
          </AppText>
          <Pressable
            onPress={() => {
              setShowSuggestions(false);
              setAudienceOpen(false);
              setBookingOpen(false);
              setCategoryOpen(prev => !prev);
            }}
            style={[
              styles.dropdownTrigger,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <AppText variant="body" weight="600" style={styles.flexOne}>
              {category}
            </AppText>
            <Ionicons
              name={categoryOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>
          {categoryOpen ? (
            <View
              style={[
                styles.dropdownMenu,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              {SERVICE_CATEGORIES.map(cat => (
                <Pressable
                  key={cat}
                  onPress={() => {
                    setCategory(cat);
                    setCategoryOpen(false);
                  }}
                  style={[styles.dropdownOption, { borderBottomColor: theme.colors.borderSubtle }]}
                >
                  <AppText variant="body" weight={category === cat ? '700' : '500'}>
                    {cat}
                  </AppText>
                  {category === cat ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* 3. Service Audience Dropdown */}
        <View>
          <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
            Service Audience
          </AppText>
          <Pressable
            onPress={() => {
              setShowSuggestions(false);
              setCategoryOpen(false);
              setBookingOpen(false);
              setAudienceOpen(prev => !prev);
            }}
            style={[
              styles.dropdownTrigger,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <AppText variant="body" weight="600" style={styles.flexOne}>
              {audienceLabel}
            </AppText>
            <Ionicons
              name={audienceOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>
          {audienceOpen ? (
            <View
              style={[
                styles.dropdownMenu,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              {AUDIENCE_OPTIONS.map(opt => (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    setAudience(opt.key);
                    setAudienceOpen(false);
                  }}
                  style={[styles.dropdownOption, { borderBottomColor: theme.colors.borderSubtle }]}
                >
                  <AppText variant="body" weight={audience === opt.key ? '700' : '500'}>
                    {opt.label}
                  </AppText>
                  {audience === opt.key ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* 4. Price & Duration Side-by-Side */}
        <View style={styles.sideBySideRow}>
          <View style={styles.halfCol}>
            <Input
              label="Price (₹)"
              placeholder="150"
              value={priceStr}
              onChangeText={setPriceStr}
              keyboardType="decimal-pad"
              editable={!saving}
            />
            {fieldErrors.price ? (
              <AppText variant="micro" color="danger" style={styles.fieldErrText}>
                {fieldErrors.price}
              </AppText>
            ) : null}
          </View>
          <View style={styles.halfCol}>
            <Input
              label="Duration (min)"
              placeholder="25"
              value={durationStr}
              onChangeText={setDurationStr}
              keyboardType="number-pad"
              editable={!saving}
            />
            {fieldErrors.duration ? (
              <AppText variant="micro" color="danger" style={styles.fieldErrText}>
                {fieldErrors.duration}
              </AppText>
            ) : null}
          </View>
        </View>

        {/* 5. Booking Type Dropdown */}
        <View>
          <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
            Booking Type
          </AppText>
          <Pressable
            onPress={() => {
              setShowSuggestions(false);
              setCategoryOpen(false);
              setAudienceOpen(false);
              setBookingOpen(prev => !prev);
            }}
            style={[
              styles.dropdownTrigger,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <AppText variant="body" weight="600" style={styles.flexOne}>
              {bookingLabel}
            </AppText>
            <Ionicons
              name={bookingOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>
          {bookingOpen ? (
            <View
              style={[
                styles.dropdownMenu,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              {BOOKING_OPTIONS.map(opt => (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    setBookingMode(opt.key);
                    setBookingOpen(false);
                  }}
                  style={[styles.dropdownOption, { borderBottomColor: theme.colors.borderSubtle }]}
                >
                  <AppText variant="body" weight={bookingMode === opt.key ? '700' : '500'}>
                    {opt.label}
                  </AppText>
                  {bookingMode === opt.key ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* 6. Advanced Settings (Collapsed by Default) */}
        <View style={[styles.advancedWrap, { borderColor: theme.colors.border }]}>
          <Pressable
            onPress={() => setAdvancedOpen(prev => !prev)}
            style={styles.advancedHeader}
          >
            <AppText variant="body" weight="700" style={styles.flexOne}>
              Advanced Settings
            </AppText>
            <Ionicons
              name={advancedOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>

          {advancedOpen ? (
            <View style={[styles.advancedBody, { borderTopColor: theme.colors.borderSubtle }]}>
              <View style={styles.switchRow}>
                <AppText variant="caption" weight="600" style={styles.flexOne}>
                  Requires private / bridal room
                </AppText>
                <Switch
                  value={requiresPrivateRoom}
                  onValueChange={setRequiresPrivateRoom}
                  disabled={saving}
                  trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
                  thumbColor={requiresPrivateRoom ? theme.colors.accent : theme.colors.surface}
                />
              </View>

              {editingService ? (
                <View style={styles.switchRow}>
                  <AppText variant="caption" weight="600" style={styles.flexOne}>
                    Service active on menu
                  </AppText>
                  <Switch
                    value={isActive}
                    onValueChange={setIsActive}
                    disabled={saving}
                    trackColor={{ false: theme.colors.borderStrong, true: theme.colors.ink }}
                    thumbColor={isActive ? theme.colors.accent : theme.colors.surface}
                  />
                </View>
              ) : null}

              {editingService && onManageStylists ? (
                <Button
                  label="Manage eligible stylists"
                  variant="outline"
                  size="sm"
                  icon="people-outline"
                  onPress={() => {
                    onClose();
                    onManageStylists();
                  }}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  formGap: {
    gap: 12
  },
  fieldLabel: {
    marginBottom: 6
  },
  fieldErrText: {
    marginTop: 4
  },
  suggestCard: {
    borderWidth: 1,
    padding: 10,
    marginTop: 6,
    gap: 6
  },
  suggestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  suggestGroup: {
    gap: 2
  },
  catGroupTitle: {
    marginTop: 4
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  dropdownMenu: {
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden'
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  sideBySideRow: {
    flexDirection: 'row',
    gap: 10
  },
  halfCol: {
    flex: 1
  },
  advancedWrap: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden'
  },
  advancedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  advancedBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  flexOne: {
    flex: 1
  }
});
