import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  TextInput,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft, Trash2, Clock, Tag, Calendar, CalendarCheck,
  Pencil, Check, X, Plus, ExternalLink, Link2, Minus,
} from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '../../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type LinkItem = { label: string; url: string };
type CategoryDef = { name: string; color: string; triggers: string[]; order: number };

type Recording = {
  id: string;
  category: string;
  title: string;
  transcript: string;
  extracted_action: string | null;
  reminder_datetime: string | null;
  calendar_event_id: string | null;
  links: LinkItem[];
  duration_seconds: number;
  created_at: string;
};

export default function RecordingDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<CategoryDef[]>([]);

  // Edit state
  const [editTitle, setEditTitle] = useState('');
  const [editTranscript, setEditTranscript] = useState('');
  const [editAction, setEditAction] = useState('');
  const [editLinks, setEditLinks] = useState<LinkItem[]>([]);
  const [editCategory, setEditCategory] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [showAddLink, setShowAddLink] = useState(false);

  useEffect(() => {
    fetchRecording();
    fetchCategories();
  }, [id]);

  const fetchRecording = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/recordings/${id}`);
      if (res.ok) setRecording(await res.json());
    } catch {} finally { setLoading(false); }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories/triggers`);
      if (res.ok) setCategories(await res.json());
    } catch {}
  };

  const catColorMap: Record<string, string> = {};
  categories.forEach(c => { catColorMap[c.name] = c.color; });

  const startEditing = () => {
    if (!recording) return;
    setEditTitle(recording.title);
    setEditTranscript(recording.transcript);
    setEditAction(recording.extracted_action || '');
    setEditLinks(recording.links || []);
    setEditCategory(recording.category);
    setShowAddLink(false);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setShowAddLink(false);
  };

  const saveEdits = async () => {
    if (!recording) return;
    setSaving(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/recordings/${recording.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          transcript: editTranscript.trim(),
          extracted_action: editAction.trim() || null,
          links: editLinks,
          category: editCategory,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRecording(data);
        setEditing(false);
      }
    } catch (err) {
      console.error('Save failed:', err);
      Alert.alert('Error', 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const addLink = () => {
    const url = newLinkUrl.trim();
    const label = newLinkLabel.trim() || url;
    if (!url) return;
    // Auto-prepend https if missing
    const finalUrl = url.startsWith('http') ? url : `https://${url}`;
    setEditLinks([...editLinks, { label, url: finalUrl }]);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setShowAddLink(false);
  };

  const removeLink = (index: number) => {
    setEditLinks(editLinks.filter((_, i) => i !== index));
  };

  const openLink = (url: string) => {
    Linking.openURL(url).catch(() => Alert.alert('Error', 'Could not open link'));
  };

  const handleDelete = () => {
    Alert.alert('Delete Recording', 'Are you sure you want to delete this thought?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await fetch(`${BACKEND_URL}/api/recordings/${id}`, { method: 'DELETE' });
            router.back();
          } catch {}
        },
      },
    ]);
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.brand.processing} />
        </View>
      </View>
    );
  }

  if (!recording) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>Recording not found</Text>
          <TouchableOpacity testID="not-found-back-btn" onPress={() => router.back()}>
            <Text style={styles.navLinkText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const catColor = catColorMap[recording.category] || COLORS.text.secondary;
  const links = editing ? editLinks : (recording.links || []);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: COLORS.bg.primary }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            testID="detail-back-btn"
            onPress={editing ? cancelEditing : () => router.back()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            {editing ? (
              <X size={24} color={COLORS.text.primary} />
            ) : (
              <ArrowLeft size={24} color={COLORS.text.primary} />
            )}
          </TouchableOpacity>
          <View style={styles.headerRight}>
            {editing ? (
              <TouchableOpacity
                testID="save-edit-btn"
                onPress={saveEdits}
                disabled={saving}
                style={styles.saveBtn}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <>
                    <Check size={18} color="#FFF" />
                    <Text style={styles.saveBtnText}>Save</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  testID="edit-btn"
                  onPress={startEditing}
                  style={styles.editBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Pencil size={18} color={COLORS.brand.processing} />
                  <Text style={styles.editBtnText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="detail-delete-btn"
                  onPress={handleDelete}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Trash2 size={22} color={COLORS.brand.recording} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Category badge / picker */}
          {editing ? (
            <View style={styles.catPickerSection}>
              <Text style={styles.catPickerLabel}>CATEGORY</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catPickerRow}>
                {categories.map(cat => {
                  const isSelected = editCategory === cat.name;
                  return (
                    <TouchableOpacity
                      key={cat.name}
                      testID={`pick-cat-${cat.name.toLowerCase().replace(/\s|\//g, '-')}`}
                      onPress={() => setEditCategory(cat.name)}
                      style={[styles.catPickerPill, isSelected && { backgroundColor: cat.color, borderColor: cat.color }]}
                    >
                      <View style={[styles.catPickerDot, { backgroundColor: cat.color }]} />
                      <Text style={[styles.catPickerText, isSelected && { color: '#FFF' }]}>{cat.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : (
            <View style={[styles.categoryBadge, { backgroundColor: catColor + '20', borderColor: catColor + '40' }]}>
              <Tag size={14} color={catColor} />
              <Text style={[styles.categoryText, { color: catColor }]}>{recording.category}</Text>
            </View>
          )}

          {/* Title */}
          {editing ? (
            <TextInput
              testID="edit-title-input"
              style={styles.titleInput}
              value={editTitle}
              onChangeText={setEditTitle}
              placeholder="Title"
              placeholderTextColor={COLORS.text.tertiary}
              autoFocus
            />
          ) : (
            <Text style={styles.title}>{recording.title}</Text>
          )}

          {/* Metadata */}
          <View style={styles.metaRow}>
            <Clock size={14} color={COLORS.text.tertiary} />
            <Text style={styles.metaText}>{formatDate(recording.created_at)}</Text>
            <Text style={styles.metaDivider}>·</Text>
            <Text style={styles.metaText}>{formatDuration(recording.duration_seconds)}</Text>
          </View>

          {/* Reminder info */}
          {recording.category === 'Reminders' && recording.reminder_datetime && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>REMINDER</Text>
              <View style={styles.reminderBox}>
                <Calendar size={18} color="#FF9F0A" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.reminderDateText}>
                    {new Date(recording.reminder_datetime).toLocaleDateString('en-US', {
                      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </Text>
                  {recording.calendar_event_id ? (
                    <View style={styles.calendarLinked}>
                      <CalendarCheck size={13} color="#30D158" />
                      <Text style={styles.calendarLinkedText}>Added to Google Calendar</Text>
                    </View>
                  ) : (
                    <Text style={styles.calendarNotLinked}>Calendar not connected</Text>
                  )}
                </View>
              </View>
            </View>
          )}

          {/* Transcript */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>TRANSCRIPT</Text>
            {editing ? (
              <TextInput
                testID="edit-transcript-input"
                style={styles.transcriptInput}
                value={editTranscript}
                onChangeText={setEditTranscript}
                placeholder="Transcript"
                placeholderTextColor={COLORS.text.tertiary}
                multiline
                textAlignVertical="top"
              />
            ) : (
              <View style={styles.transcriptBox}>
                <Text style={styles.transcriptText}>{recording.transcript}</Text>
              </View>
            )}
          </View>

          {/* Action Item */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ACTION ITEM</Text>
            {editing ? (
              <TextInput
                testID="edit-action-input"
                style={styles.actionInput}
                value={editAction}
                onChangeText={setEditAction}
                placeholder="Add an action item (optional)"
                placeholderTextColor={COLORS.text.tertiary}
              />
            ) : recording.extracted_action ? (
              <View style={styles.actionBox}>
                <View style={styles.actionDot} />
                <Text style={styles.actionItemText}>{recording.extracted_action}</Text>
              </View>
            ) : (
              <Text style={styles.emptyField}>No action item</Text>
            )}
          </View>

          {/* Links */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>LINKS</Text>
              {editing && (
                <TouchableOpacity
                  testID="add-link-toggle-btn"
                  onPress={() => setShowAddLink(!showAddLink)}
                  style={styles.addLinkToggle}
                >
                  <Plus size={14} color={COLORS.brand.processing} />
                  <Text style={styles.addLinkToggleText}>Add Link</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Add link form */}
            {editing && showAddLink && (
              <View style={styles.addLinkForm}>
                <TextInput
                  testID="link-label-input"
                  style={styles.linkInput}
                  value={newLinkLabel}
                  onChangeText={setNewLinkLabel}
                  placeholder="Label (optional)"
                  placeholderTextColor={COLORS.text.tertiary}
                />
                <TextInput
                  testID="link-url-input"
                  style={styles.linkInput}
                  value={newLinkUrl}
                  onChangeText={setNewLinkUrl}
                  placeholder="https://..."
                  placeholderTextColor={COLORS.text.tertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                />
                <TouchableOpacity
                  testID="confirm-add-link-btn"
                  style={[styles.addLinkBtn, !newLinkUrl.trim() && styles.addLinkBtnDisabled]}
                  onPress={addLink}
                  disabled={!newLinkUrl.trim()}
                >
                  <Text style={styles.addLinkBtnText}>Add</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Links list */}
            {links.length > 0 ? (
              <View style={styles.linksContainer}>
                {links.map((link, idx) => (
                  <View key={idx} style={styles.linkRow}>
                    <TouchableOpacity
                      testID={`link-item-${idx}`}
                      style={styles.linkContent}
                      onPress={() => !editing && openLink(link.url)}
                      disabled={editing}
                    >
                      <Link2 size={15} color={COLORS.brand.processing} />
                      <View style={styles.linkTextWrap}>
                        <Text style={styles.linkLabel} numberOfLines={1}>{link.label}</Text>
                        <Text style={styles.linkUrl} numberOfLines={1}>{link.url}</Text>
                      </View>
                      {!editing && <ExternalLink size={14} color={COLORS.text.tertiary} />}
                    </TouchableOpacity>
                    {editing && (
                      <TouchableOpacity
                        testID={`remove-link-${idx}`}
                        onPress={() => removeLink(idx)}
                        style={styles.removeLinkBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Minus size={16} color={COLORS.brand.recording} />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>
            ) : !editing ? (
              <Text style={styles.emptyField}>No links added</Text>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg.primary },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: SPACING.md },
  errorText: { fontSize: 16, color: COLORS.text.secondary },
  navLinkText: { fontSize: 16, color: COLORS.brand.processing, fontWeight: '600' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  editBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: COLORS.bg.floating, paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm, borderRadius: RADIUS.full,
    borderWidth: 1, borderColor: COLORS.brand.processing + '40',
  },
  editBtnText: { fontSize: 13, fontWeight: '600', color: COLORS.brand.processing },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#30D158', paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2, borderRadius: RADIUS.full,
  },
  saveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFF' },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl },
  categoryBadge: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full, borderWidth: 1, alignSelf: 'flex-start', marginBottom: SPACING.md,
  },
  categoryText: { fontSize: 13, fontWeight: '600', letterSpacing: 0.5 },
  catPickerSection: { marginBottom: SPACING.md },
  catPickerLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text.tertiary, letterSpacing: 1.5, marginBottom: SPACING.sm },
  catPickerRow: { gap: SPACING.sm },
  catPickerPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border.subtle,
  },
  catPickerDot: { width: 8, height: 8, borderRadius: 4 },
  catPickerText: { fontSize: 13, fontWeight: '600', color: COLORS.text.secondary },
  title: {
    fontSize: 28, fontWeight: '700', color: COLORS.text.accent,
    letterSpacing: -0.5, marginBottom: SPACING.md,
  },
  titleInput: {
    fontSize: 26, fontWeight: '700', color: COLORS.text.accent,
    borderBottomWidth: 1, borderBottomColor: COLORS.brand.processing,
    paddingVertical: SPACING.sm, marginBottom: SPACING.md,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.xl },
  metaText: { fontSize: 13, color: COLORS.text.tertiary },
  metaDivider: { fontSize: 13, color: COLORS.text.tertiary },
  section: { marginBottom: SPACING.xl },
  sectionHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionLabel: {
    fontSize: 12, fontWeight: '700', color: COLORS.text.tertiary,
    letterSpacing: 1.5, marginBottom: 0,
  },
  transcriptBox: {
    backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.lg,
    borderWidth: 1, borderColor: COLORS.border.subtle,
  },
  transcriptText: { fontSize: 16, color: COLORS.text.primary, lineHeight: 26 },
  transcriptInput: {
    backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.lg,
    borderWidth: 1, borderColor: COLORS.brand.processing, color: COLORS.text.primary,
    fontSize: 16, lineHeight: 26, minHeight: 120,
  },
  actionInput: {
    backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.lg,
    borderWidth: 1, borderColor: COLORS.brand.processing + '60', color: '#30D158',
    fontSize: 15,
  },
  actionBox: {
    flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#1A2E1A',
    borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.md,
  },
  actionDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#30D158', marginTop: 6 },
  actionItemText: { fontSize: 15, color: '#30D158', lineHeight: 22, flex: 1 },
  emptyField: { fontSize: 14, color: COLORS.text.tertiary, fontStyle: 'italic' },
  // Links
  addLinkToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: SPACING.md - 2, paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full, backgroundColor: COLORS.brand.processing + '15',
  },
  addLinkToggleText: { fontSize: 12, fontWeight: '600', color: COLORS.brand.processing },
  addLinkForm: {
    backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.md,
    borderWidth: 1, borderColor: COLORS.brand.processing + '40', gap: SPACING.sm, marginBottom: SPACING.md,
  },
  linkInput: {
    backgroundColor: COLORS.bg.secondary, borderRadius: RADIUS.sm, padding: SPACING.md,
    color: COLORS.text.primary, fontSize: 14, borderWidth: 1, borderColor: COLORS.border.subtle,
  },
  addLinkBtn: {
    backgroundColor: COLORS.brand.processing, alignItems: 'center', paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.sm,
  },
  addLinkBtnDisabled: { opacity: 0.4 },
  addLinkBtnText: { fontSize: 14, fontWeight: '700', color: '#FFF' },
  linksContainer: { gap: SPACING.sm },
  linkRow: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
  },
  linkContent: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md,
    backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.md,
    borderWidth: 1, borderColor: COLORS.border.subtle,
  },
  linkTextWrap: { flex: 1 },
  linkLabel: { fontSize: 14, fontWeight: '600', color: COLORS.brand.processing },
  linkUrl: { fontSize: 12, color: COLORS.text.tertiary, marginTop: 2 },
  removeLinkBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.brand.recording + '20',
    justifyContent: 'center', alignItems: 'center',
  },
  // Reminder
  reminderBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md,
    backgroundColor: '#FF9F0A10', borderRadius: RADIUS.lg, padding: SPACING.lg,
    borderWidth: 1, borderColor: '#FF9F0A20',
  },
  reminderDateText: { fontSize: 16, color: '#FF9F0A', fontWeight: '600', lineHeight: 22 },
  calendarLinked: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  calendarLinkedText: { fontSize: 13, color: '#30D158', fontWeight: '500' },
  calendarNotLinked: { fontSize: 13, color: COLORS.text.tertiary, marginTop: 6 },
});
