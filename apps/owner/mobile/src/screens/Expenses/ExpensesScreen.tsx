import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopLocalDate, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  ModalSheet,
  Screen,
  SearchBar,
  SectionCard,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { money, useFinance } from '../../../../src/utils/finance';

const OWNER_EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Water',
  'Staff Salaries',
  'Salon products',
  'Equipment',
  'Maintenance',
  'Internet',
  'Other'
] as const;

interface ExpensesScreenProps {
  activeShop: Shop;
  onBack: () => void;
}

export function ExpensesScreen({ activeShop, onBack }: ExpensesScreenProps) {
  const theme = useTheme();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));
  const shopTz = activeShop.timezone || 'Asia/Kolkata';
  const todayStr = formatShopLocalDate(Date.now(), shopTz);
  const currentMonthPrefix = todayStr.slice(0, 7);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [addSheetOpen, setAddSheetOpen] = useState(false);

  // Add Expense Form state
  const [amountInput, setAmountInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Rent');
  const [customCategory, setCustomCategory] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const expensesList = useMemo(() => finance.expenses ?? [], [finance.expenses]);

  const todayTotalPaise = useMemo(
    () =>
      expensesList
        .filter(e => (e.expense_date || formatShopLocalDate(e.created_at, shopTz)) === todayStr)
        .reduce((sum, e) => sum + e.amount_paise, 0),
    [expensesList, shopTz, todayStr]
  );

  const monthTotalPaise = useMemo(
    () =>
      expensesList
        .filter(e =>
          (e.expense_date || formatShopLocalDate(e.created_at, shopTz)).startsWith(
            currentMonthPrefix
          )
        )
        .reduce((sum, e) => sum + e.amount_paise, 0),
    [currentMonthPrefix, expensesList, shopTz]
  );

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expensesList.filter(e => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.category.toLowerCase().includes(q) ||
        (e.description || '').toLowerCase().includes(q) ||
        (e.expense_date || '').includes(q)
      );
    });
  }, [categoryFilter, expensesList, searchQuery]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return OWNER_EXPENSE_CATEGORIES;
    return OWNER_EXPENSE_CATEGORIES.filter(c => c.toLowerCase().includes(q));
  }, [categorySearch]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { year, month, cells };
  }, [calendarMonth]);

  const openAddModal = () => {
    setAmountInput('');
    setSelectedCategory('Rent');
    setCustomCategory('');
    setCategorySearch('');
    setCategoryDropdownOpen(false);
    setSelectedDate(todayStr);
    setCalendarOpen(false);
    setDescription('');
    setFormError(null);
    setAddSheetOpen(true);
  };

  const handleSaveExpense = async () => {
    if (submitting || finance.busy) return;
    const trimmedAmt = amountInput.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(trimmedAmt) || Number(trimmedAmt) <= 0) {
      setFormError('Enter a valid positive amount.');
      return;
    }
    const finalCategory =
      selectedCategory === 'Other' ? customCategory.trim() : selectedCategory;
    if (!finalCategory) {
      setFormError('Please specify an expense category.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      finance.setCategory(finalCategory);
      finance.setAmount(trimmedAmt);
      finance.setExpenseDate(selectedDate);
      finance.setExpenseDesc(description.trim());
      await new Promise(resolve => setTimeout(resolve, 20));
      finance.save();
      setAddSheetOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      scroll
      refreshing={finance.busy}
      onRefresh={finance.refresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
      edges={['left', 'right']}
    >
      {/* Header */}
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Expenses
        </AppText>
        <Button
          label="Add Expense"
          variant="primary"
          size="sm"
          icon="add"
          onPress={openAddModal}
        />
      </View>

      {/* Summary Totals */}
      <View style={[styles.summaryGrid, styles.sectionGap]}>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" color="secondary">
            Today&apos;s expenses
          </AppText>
          <AppText variant="heading" weight="800">
            {money(todayTotalPaise)}
          </AppText>
        </Card>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" color="secondary">
            This month
          </AppText>
          <AppText variant="heading" weight="800">
            {money(monthTotalPaise)}
          </AppText>
        </Card>
      </View>

      {finance.message ? (
        <View style={styles.sectionGap}>
          <AppText variant="caption" color="secondary">
            {finance.message}
          </AppText>
        </View>
      ) : null}

      {/* Search & Filter */}
      <View style={styles.sectionGap}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search expenses by category or note..."
        />
      </View>

      {/* Expense History or Clean Empty State */}
      {expensesList.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="receipt-outline" size={28} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No expenses recorded yet.
          </AppText>
          <Button
            label="Add Expense"
            variant="primary"
            icon="add"
            onPress={openAddModal}
          />
        </Card>
      ) : (
        <SectionCard
          title={`Expense History (${filteredExpenses.length})`}
          rightAction={
            categoryFilter !== 'ALL' ? (
              <Button
                label="Clear filter"
                variant="ghost"
                size="sm"
                onPress={() => setCategoryFilter('ALL')}
              />
            ) : undefined
          }
        >
          {filteredExpenses.length === 0 ? (
            <AppText variant="caption" color="muted">
              No expenses match your filter.
            </AppText>
          ) : (
            filteredExpenses.map((e, idx) => (
              <Pressable
                key={e.id}
                onPress={() =>
                  setCategoryFilter(prev => (prev === e.category ? 'ALL' : e.category))
                }
                style={[
                  styles.expenseRow,
                  idx < filteredExpenses.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.borderSubtle
                  }
                ]}
              >
                <View style={styles.expenseInfo}>
                  <AppText variant="body" weight="700">
                    {e.category}
                  </AppText>
                  <AppText variant="caption" color="secondary" numberOfLines={1}>
                    {e.expense_date || formatShopLocalDate(e.created_at, shopTz)}
                    {e.description ? ` · ${e.description}` : ''}
                  </AppText>
                </View>
                <AppText variant="body" weight="800">
                  {money(e.amount_paise)}
                </AppText>
              </Pressable>
            ))
          )}
        </SectionCard>
      )}

      {/* Add Expense Bottom Sheet */}
      <ModalSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        title="Add Expense"
        subtitle={activeShop.name}
      >
        {formError ? (
          <View style={styles.sectionGap}>
            <ErrorBanner message={formError} />
          </View>
        ) : null}

        <View style={styles.formGap}>
          <Input
            label="Expense amount (₹)"
            value={amountInput}
            onChangeText={setAmountInput}
            placeholder="e.g. 500"
            keyboardType="decimal-pad"
          />

          {/* Searchable Category Dropdown */}
          <View>
            <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
              Category
            </AppText>
            <Pressable
              onPress={() => setCategoryDropdownOpen(prev => !prev)}
              style={[
                styles.dropdownTrigger,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <AppText variant="body" weight="600" style={styles.flexText}>
                {selectedCategory}
              </AppText>
              <Ionicons
                name={categoryDropdownOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textSecondary}
              />
            </Pressable>

            {categoryDropdownOpen ? (
              <View
                style={[
                  styles.dropdownCard,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <Input
                  value={categorySearch}
                  onChangeText={setCategorySearch}
                  placeholder="Search category..."
                />
                {filteredCategories.map(cat => (
                  <Pressable
                    key={cat}
                    onPress={() => {
                      setSelectedCategory(cat);
                      setCategoryDropdownOpen(false);
                    }}
                    style={[styles.dropdownItem, { borderBottomColor: theme.colors.borderSubtle }]}
                  >
                    <AppText
                      variant="body"
                      weight={selectedCategory === cat ? '700' : '500'}
                    >
                      {cat}
                    </AppText>
                    {selectedCategory === cat ? (
                      <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          {selectedCategory === 'Other' ? (
            <Input
              label="Custom category"
              value={customCategory}
              onChangeText={setCustomCategory}
              placeholder="Enter custom category"
            />
          ) : null}

          {/* Calendar Date Picker */}
          <View>
            <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
              Date
            </AppText>
            <Pressable
              onPress={() => setCalendarOpen(prev => !prev)}
              style={[
                styles.dropdownTrigger,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <Ionicons name="calendar-outline" size={18} color={theme.colors.textSecondary} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                {selectedDate}
              </AppText>
              <Ionicons
                name={calendarOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.textSecondary}
              />
            </Pressable>

            {calendarOpen ? (
              <View
                style={[
                  styles.calendarCard,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <View style={styles.calendarHeader}>
                  <Pressable
                    onPress={() =>
                      setCalendarMonth(
                        prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                      )
                    }
                    hitSlop={8}
                  >
                    <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
                  </Pressable>
                  <AppText variant="body" weight="700">
                    {calendarMonth.toLocaleDateString('en-IN', {
                      month: 'long',
                      year: 'numeric'
                    })}
                  </AppText>
                  <Pressable
                    onPress={() =>
                      setCalendarMonth(
                        prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                      )
                    }
                    hitSlop={8}
                  >
                    <Ionicons name="chevron-forward" size={20} color={theme.colors.text} />
                  </Pressable>
                </View>

                <View style={styles.calendarGrid}>
                  {calendarDays.cells.map((day, idx) => {
                    if (!day) {
                      return <View key={`empty-${idx}`} style={styles.calendarCell} />;
                    }
                    const iso = `${calendarDays.year}-${String(calendarDays.month + 1).padStart(
                      2,
                      '0'
                    )}-${String(day).padStart(2, '0')}`;
                    const isSelected = iso === selectedDate;
                    return (
                      <Pressable
                        key={iso}
                        onPress={() => {
                          setSelectedDate(iso);
                          setCalendarOpen(false);
                        }}
                        style={[
                          styles.calendarCell,
                          isSelected && {
                            backgroundColor: theme.colors.ink,
                            borderRadius: theme.radius.sm
                          }
                        ]}
                      >
                        <AppText
                          variant="caption"
                          weight={isSelected ? '800' : '500'}
                          color={isSelected ? 'onInk' : 'primary'}
                        >
                          {day}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>

          <Input
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Receipt note or vendor"
          />

          <Button
            label="Save Expense"
            variant="primary"
            icon="checkmark-circle-outline"
            fullWidth
            loading={submitting || finance.busy}
            disabled={submitting || finance.busy}
            onPress={() => void handleSaveExpense()}
          />
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  sectionGap: {
    marginBottom: 14
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10
  },
  summaryCard: {
    flex: 1,
    gap: 4
  },
  emptyCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24
  },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 8
  },
  expenseInfo: {
    flex: 1,
    gap: 2
  },
  formGap: {
    gap: 12
  },
  fieldLabel: {
    marginBottom: 6
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  flexText: {
    flex: 1
  },
  dropdownCard: {
    borderWidth: 1,
    padding: 8,
    marginTop: 6,
    gap: 4
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  calendarCard: {
    borderWidth: 1,
    padding: 10,
    marginTop: 6,
    gap: 8
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  calendarCell: {
    width: '14.28%',
    height: 36,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
