import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import {
  callSupabaseRpc,
  getSupabaseClient,
  ServiceAudience,
  ServiceCategory
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Input,
  ModalSheet,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';

export interface ServiceCategoriesScreenProps {
  bottomInset: number;
  onBack: () => void;
}

export function ServiceCategoriesScreen({ bottomInset, onBack }: ServiceCategoriesScreenProps) {
  const theme = useTheme();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [audienceFilter, setAudienceFilter] = useState<'all' | ServiceAudience>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [nameTamil, setNameTamil] = useState('');
  const [audience, setAudience] = useState<ServiceAudience>('all');
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await getSupabaseClient()
        .from('service_categories')
        .select('*')
        .order('display_order', { ascending: true });
      if (!error && data) {
        setCategories(data as ServiceCategory[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = categories.filter(c =>
    audienceFilter === 'all' ? true : c.audience === audienceFilter || c.audience === 'all'
  );

  const handleSaveCategory = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Validation', 'Please enter a category name.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await callSupabaseRpc('admin_manage_service_category', {
        p_action: 'upsert',
        p_payload: {
          name: trimmed,
          name_tamil: nameTamil.trim() || null,
          audience,
          display_order: categories.length + 1,
          is_active: true
        }
      });
      if (error) {
        const msg =
          error && typeof error === 'object' && 'message' in error
            ? String((error as { message?: unknown }).message ?? 'Could not save category.')
            : 'Could not save category.';
        Alert.alert('Error', msg);
      } else {
        setName('');
        setNameTamil('');
        setModalOpen(false);
        await loadCategories();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (category: ServiceCategory) => {
    const { error } = await callSupabaseRpc('admin_manage_service_category', {
      p_action: 'toggle',
      p_payload: {
        id: category.id,
        is_active: !category.is_active
      }
    });
    if (error) {
      const msg =
        error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? 'Could not update category.')
          : 'Could not update category.';
      Alert.alert('Error', msg);
    } else {
      await loadCategories();
    }
  };

  return (
    <Screen
      scroll
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
      edges={['left', 'right']}
    >
      <Button
        label="Back to More"
        icon="arrow-back"
        variant="ghost"
        size="sm"
        onPress={onBack}
        style={styles.backBtn}
      />

      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <AppText variant="title" weight="800" color="primary">
            Service Categories
          </AppText>
          <AppText variant="caption" color="secondary">
            Manage Men&apos;s, Women&apos;s &amp; Unisex catalog categories
          </AppText>
        </View>
        <Button
          label="Add"
          icon="add"
          variant="accent"
          size="sm"
          onPress={() => setModalOpen(true)}
        />
      </View>

      <FilterChips
        value={audienceFilter}
        onChange={v => setAudienceFilter(v as 'all' | ServiceAudience)}
        options={[
          { key: 'all', label: `All (${categories.length})` },
          {
            key: 'men',
            label: `Men (${categories.filter(c => c.audience === 'men').length})`
          },
          {
            key: 'women',
            label: `Women (${categories.filter(c => c.audience === 'women').length})`
          }
        ]}
        style={styles.chips}
      />

      {loading ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="grid-outline"
          title="No categories found"
          subtitle="Add service categories for Men's, Women's, and Unisex salons."
        />
      ) : (
        filtered.map(category => (
          <Card key={category.id} padding={14} style={styles.card}>
            <View style={styles.cardRow}>
              <View style={styles.cardInfo}>
                <AppText variant="body" weight="700" color="primary">
                  {category.name}
                </AppText>
                {category.name_tamil ? (
                  <AppText variant="caption" color="secondary">
                    {category.name_tamil}
                  </AppText>
                ) : null}
                <View style={styles.badges}>
                  <StatusPill
                    label={category.audience.toUpperCase()}
                    tone={
                      category.audience === 'women'
                        ? 'warning'
                        : category.audience === 'men'
                          ? 'accent'
                          : 'neutral'
                    }
                  />
                  <StatusPill
                    label={category.is_active ? 'ACTIVE' : 'DISABLED'}
                    tone={category.is_active ? 'success' : 'neutral'}
                  />
                </View>
              </View>
              <Button
                label={category.is_active ? 'Disable' : 'Enable'}
                variant="outline"
                size="sm"
                onPress={() => void handleToggleActive(category)}
              />
            </View>
          </Card>
        ))
      )}

      <ModalSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Service Category"
        subtitle="Create a global salon category (without setting shop prices)"
      >
        <Input
          label="Category Name (English)"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Bridal & Makeup"
        />
        <Input
          label="Tamil Name (Optional)"
          value={nameTamil}
          onChangeText={setNameTamil}
          placeholder="e.g. மணப்பெண் அலங்காரம்"
        />
        <AppText variant="caption" weight="700" color="secondary" style={styles.audienceLabel}>
          Audience
        </AppText>
        <FilterChips
          value={audience}
          onChange={v => setAudience(v as ServiceAudience)}
          options={[
            { key: 'all', label: 'Common (All)' },
            { key: 'men', label: "Men's" },
            { key: 'women', label: "Women's" }
          ]}
          style={styles.chips}
        />
        <Button
          label={saving ? 'Saving...' : 'Save Category'}
          variant="accent"
          fullWidth
          loading={saving}
          onPress={() => void handleSaveCategory()}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12
  },
  headerText: {
    flex: 1,
    minWidth: 0
  },
  chips: {
    marginBottom: 12
  },
  loader: {
    marginVertical: 20
  },
  card: {
    marginBottom: 10
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  cardInfo: {
    flex: 1,
    minWidth: 0
  },
  badges: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6
  },
  audienceLabel: {
    marginBottom: 6
  }
});
