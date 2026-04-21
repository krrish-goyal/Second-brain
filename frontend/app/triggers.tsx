import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Zap, Plus, Trash2, X, Check, Pencil } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type CategoryDef = { name: string; color: string; triggers: string[]; order: number };

export default function TriggersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [categories, setCategories] = useState<CategoryDef[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit states
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editTriggers, setEditTriggers] = useState<string[]>([]);
  const [newTrigger, setNewTrigger] = useState('');

  // New category
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#888888');

  const PRESET_COLORS = ['#8E8E93', '#5E5CE6', '#30D158', '#FF9F0A', '#BF5AF2', '#64D2FF', '#FF453A', '#FFD60A', '#FF6482'];

  useEffect(() => { fetchCategories(); }, []);

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories/triggers`);
      if (res.ok) setCategories(await res.json());
    } catch {} finally { setLoading(false); }
  };

  const startEdit = (cat: CategoryDef) => {
    setEditingCat(cat.name);
    setEditName(cat.name);
    setEditColor(cat.color);
    setEditTriggers([...cat.triggers]);
    setNewTrigger('');
  };

  const cancelEdit = () => { setEditingCat(null); };

  const saveEdit = async () => {
    if (!editingCat) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories/${encodeURIComponent(editingCat)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName.trim(), color: editColor, triggers: editTriggers }),
      });
      if (res.ok) { await fetchCategories(); setEditingCat(null); }
    } catch { Alert.alert('Error', 'Failed to save'); }
  };

  const addTrigger = () => {
    const t = newTrigger.trim().toLowerCase();
    if (t && !editTriggers.includes(t)) { setEditTriggers([...editTriggers, t]); }
    setNewTrigger('');
  };

  const removeTrigger = (idx: number) => { setEditTriggers(editTriggers.filter((_, i) => i !== idx)); };

  const deleteCategory = (name: string) => {
    Alert.alert('Delete Category', `Delete "${name}"? Existing recordings with this category will keep their label.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          await fetch(`${BACKEND_URL}/api/categories/${encodeURIComponent(name)}`, { method: 'DELETE' });
          await fetchCategories();
        } catch {}
      }},
    ]);
  };

  const createCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, color: newCatColor, triggers: [] }),
      });
      if (res.ok) {
        await fetchCategories();
        setShowNewCat(false);
        setNewCatName('');
        setNewCatColor('#888888');
      } else {
        const err = await res.json();
        Alert.alert('Error', err.detail || 'Failed to create');
      }
    } catch { Alert.alert('Error', 'Failed to create category'); }
  };

  if (loading) {
    return (<View style={[styles.container, { paddingTop: insets.top }]}><View style={styles.centered}><ActivityIndicator size="large" color={COLORS.brand.processing} /></View></View>);
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.header}>
        <TouchableOpacity testID="triggers-back-btn" onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <ArrowLeft size={24} color={COLORS.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Categories & Triggers</Text>
        <TouchableOpacity testID="add-category-btn" onPress={() => setShowNewCat(!showNewCat)} style={styles.addBtn}>
          <Plus size={18} color={COLORS.brand.processing} />
        </TouchableOpacity>
      </View>

      <Text style={styles.subtitle}>Manage categories and their trigger keywords for AI routing</Text>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* New category form */}
        {showNewCat && (
          <View style={styles.newCatForm}>
            <Text style={styles.formLabel}>NEW CATEGORY</Text>
            <TextInput testID="new-cat-name-input" style={styles.formInput} value={newCatName} onChangeText={setNewCatName} placeholder="Category name" placeholderTextColor={COLORS.text.tertiary} />
            <Text style={styles.formSubLabel}>Color</Text>
            <View style={styles.colorRow}>
              {PRESET_COLORS.map(c => (
                <TouchableOpacity key={c} onPress={() => setNewCatColor(c)}
                  style={[styles.colorSwatch, { backgroundColor: c }, newCatColor === c && styles.colorSwatchSelected]} />
              ))}
            </View>
            <View style={styles.formActions}>
              <TouchableOpacity onPress={() => setShowNewCat(false)} style={styles.cancelFormBtn}><Text style={styles.cancelFormText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity testID="confirm-new-cat-btn" onPress={createCategory} style={[styles.saveFormBtn, !newCatName.trim() && { opacity: 0.4 }]} disabled={!newCatName.trim()}>
                <Text style={styles.saveFormText}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Category list */}
        {categories.map(cat => {
          const isEditing = editingCat === cat.name;
          const color = isEditing ? editColor : cat.color;
          const triggers = isEditing ? editTriggers : cat.triggers;

          return (
            <View key={cat.name} testID={`trigger-section-${cat.name.toLowerCase().replace(/\s|\//g, '-')}`} style={styles.section}>
              {/* Header */}
              <View style={styles.sectionHeader}>
                <View style={[styles.colorBar, { backgroundColor: color }]} />
                {isEditing ? (
                  <TextInput testID="edit-cat-name-input" style={[styles.catNameInput, { color }]} value={editName} onChangeText={setEditName} />
                ) : (
                  <Text style={[styles.sectionTitle, { color }]}>{cat.name}</Text>
                )}
                <View style={styles.sectionActions}>
                  {isEditing ? (
                    <>
                      <TouchableOpacity testID="cancel-edit-cat-btn" onPress={cancelEdit} style={styles.iconBtn}><X size={18} color={COLORS.text.tertiary} /></TouchableOpacity>
                      <TouchableOpacity testID="save-edit-cat-btn" onPress={saveEdit} style={styles.saveIconBtn}><Check size={18} color="#FFF" /></TouchableOpacity>
                    </>
                  ) : (
                    <>
                      <TouchableOpacity testID={`edit-cat-${cat.name}`} onPress={() => startEdit(cat)} style={styles.iconBtn}><Pencil size={16} color={COLORS.brand.processing} /></TouchableOpacity>
                      <TouchableOpacity testID={`delete-cat-${cat.name}`} onPress={() => deleteCategory(cat.name)} style={styles.iconBtn}><Trash2 size={16} color={COLORS.brand.recording} /></TouchableOpacity>
                    </>
                  )}
                </View>
              </View>

              {/* Color picker in edit mode */}
              {isEditing && (
                <View style={styles.editColorRow}>
                  {PRESET_COLORS.map(c => (
                    <TouchableOpacity key={c} onPress={() => setEditColor(c)}
                      style={[styles.colorSwatch, { backgroundColor: c }, editColor === c && styles.colorSwatchSelected]} />
                  ))}
                </View>
              )}

              {/* Triggers */}
              <View style={styles.pillsWrap}>
                {triggers.map((trigger, idx) => (
                  <View key={idx} style={[styles.triggerPill, { borderColor: color + '40', backgroundColor: color + '10' }]}>
                    <Zap size={11} color={color} />
                    <Text style={[styles.triggerText, { color }]}>{trigger}</Text>
                    {isEditing && (
                      <TouchableOpacity onPress={() => removeTrigger(idx)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}>
                        <X size={12} color={color} />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>

              {/* Add trigger input in edit mode */}
              {isEditing && (
                <View style={styles.addTriggerRow}>
                  <TextInput testID="add-trigger-input" style={styles.triggerInput} value={newTrigger} onChangeText={setNewTrigger}
                    placeholder="Add trigger..." placeholderTextColor={COLORS.text.tertiary} onSubmitEditing={addTrigger} returnKeyType="done" />
                  <TouchableOpacity testID="confirm-add-trigger-btn" onPress={addTrigger} style={[styles.addTriggerBtn, !newTrigger.trim() && { opacity: 0.3 }]} disabled={!newTrigger.trim()}>
                    <Plus size={16} color="#FFF" />
                  </TouchableOpacity>
                </View>
              )}

              {!isEditing && triggers.length === 0 && <Text style={styles.emptyText}>No triggers — tap edit to add</Text>}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg.primary },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  headerTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text.accent },
  addBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.brand.processing + '20', justifyContent: 'center', alignItems: 'center' },
  subtitle: { fontSize: 14, color: COLORS.text.secondary, paddingHorizontal: SPACING.lg, marginBottom: SPACING.lg, lineHeight: 20 },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.lg },
  // New category form
  newCatForm: { backgroundColor: COLORS.bg.card, borderRadius: RADIUS.xl, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.brand.processing + '40' },
  formLabel: { fontSize: 12, fontWeight: '700', color: COLORS.brand.processing, letterSpacing: 1.5, marginBottom: SPACING.md },
  formSubLabel: { fontSize: 12, fontWeight: '600', color: COLORS.text.secondary, marginTop: SPACING.md, marginBottom: SPACING.sm },
  formInput: { backgroundColor: COLORS.bg.secondary, borderRadius: RADIUS.sm, padding: SPACING.md, color: COLORS.text.primary, fontSize: 15, borderWidth: 1, borderColor: COLORS.border.subtle },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm, marginTop: SPACING.lg },
  cancelFormBtn: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm + 2, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border.active },
  cancelFormText: { fontSize: 14, fontWeight: '500', color: COLORS.text.secondary },
  saveFormBtn: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm + 2, borderRadius: RADIUS.full, backgroundColor: COLORS.brand.processing },
  saveFormText: { fontSize: 14, fontWeight: '700', color: '#FFF' },
  // Color row
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  editColorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.md },
  colorSwatch: { width: 28, height: 28, borderRadius: 14 },
  colorSwatchSelected: { borderWidth: 3, borderColor: '#FFF' },
  // Section
  section: { backgroundColor: COLORS.bg.card, borderRadius: RADIUS.xl, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border.subtle },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.md },
  colorBar: { width: 4, height: 20, borderRadius: 2, marginRight: SPACING.md },
  sectionTitle: { fontSize: 16, fontWeight: '700', flex: 1, letterSpacing: 0.3 },
  catNameInput: { fontSize: 16, fontWeight: '700', flex: 1, borderBottomWidth: 1, borderBottomColor: COLORS.brand.processing, paddingVertical: 2 },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.bg.floating, justifyContent: 'center', alignItems: 'center' },
  saveIconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#30D158', justifyContent: 'center', alignItems: 'center' },
  // Triggers
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  triggerPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.md - 2, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.full, borderWidth: 1 },
  triggerText: { fontSize: 13, fontWeight: '500' },
  addTriggerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.md },
  triggerInput: { flex: 1, backgroundColor: COLORS.bg.secondary, borderRadius: RADIUS.sm, padding: SPACING.md, color: COLORS.text.primary, fontSize: 14, borderWidth: 1, borderColor: COLORS.border.subtle },
  addTriggerBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.brand.processing, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: 13, color: COLORS.text.tertiary, fontStyle: 'italic', marginTop: SPACING.xs },
});
