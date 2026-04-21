import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic, Trash2, ChevronRight, Zap, Calendar, CalendarCheck, Link2 } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Recording = {
  id: string;
  category: string;
  title: string;
  transcript: string;
  extracted_action: string | null;
  reminder_datetime: string | null;
  calendar_event_id: string | null;
  links: { label: string; url: string }[];
  duration_seconds: number;
  created_at: string;
};

type CategoryDef = { name: string; color: string; triggers: string[]; order: number };

type CalendarStatus = { connected: boolean; email?: string };

export default function Dashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [categories, setCategories] = useState<CategoryDef[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState<CalendarStatus>({ connected: false });

  const catColorMap: Record<string, string> = {};
  categories.forEach(c => { catColorMap[c.name] = c.color; });

  const fetchCategories = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories/triggers`);
      if (res.ok) setCategories(await res.json());
    } catch {}
  };

  const fetchRecordings = useCallback(async () => {
    try {
      const q = selectedCategory !== 'All' ? `?category=${encodeURIComponent(selectedCategory)}` : '';
      const res = await fetch(`${BACKEND_URL}/api/recordings${q}`);
      if (res.ok) setRecordings(await res.json());
    } catch {} finally { setLoading(false); setRefreshing(false); }
  }, [selectedCategory]);

  const fetchCalendarStatus = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/oauth/calendar/status`);
      if (res.ok) setCalendarStatus(await res.json());
    } catch {}
  };

  useEffect(() => { fetchCategories(); fetchCalendarStatus(); }, []);
  useEffect(() => { setLoading(true); fetchRecordings(); }, [fetchRecordings]);

  const onRefresh = () => { setRefreshing(true); fetchRecordings(); fetchCalendarStatus(); fetchCategories(); };

  const connectCalendar = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/oauth/calendar/login`);
      if (res.ok) { const d = await res.json(); if (d.authorization_url) Linking.openURL(d.authorization_url); }
    } catch {}
  };

  const deleteRecording = async (id: string) => {
    try {
      await fetch(`${BACKEND_URL}/api/recordings/${id}`, { method: 'DELETE' });
      setRecordings(prev => prev.filter(r => r.id !== id));
    } catch {}
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso); const now = new Date();
    const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const formatDuration = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;

  const formatReminderDate = (iso: string) => {
    try { return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    catch { return iso; }
  };

  const pillCategories = ['All', ...categories.map(c => c.name)];

  const renderCard = ({ item }: { item: Recording }) => {
    const catColor = catColorMap[item.category] || COLORS.text.secondary;
    const isReminder = item.category === 'Reminders';
    return (
      <TouchableOpacity testID={`recording-card-${item.id}`} style={styles.card} activeOpacity={0.7} onPress={() => router.push(`/recording/${item.id}`)}>
        <View style={styles.cardHeader}>
          <View style={[styles.categoryDot, { backgroundColor: catColor }]} />
          <Text style={[styles.categoryLabel, { color: catColor }]}>{item.category}</Text>
          <View style={styles.cardHeaderRight}><Text style={styles.timeLabel}>{formatTime(item.created_at)}</Text></View>
        </View>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.cardTranscript} numberOfLines={2}>{item.transcript}</Text>
        {isReminder && item.reminder_datetime && (
          <View style={styles.reminderRow}>
            <Calendar size={13} color="#FF9F0A" />
            <Text style={styles.reminderDateText}>{formatReminderDate(item.reminder_datetime)}</Text>
            {item.calendar_event_id && (
              <View style={styles.calendarBadge}><CalendarCheck size={11} color="#30D158" /><Text style={styles.calendarBadgeText}>In Calendar</Text></View>
            )}
          </View>
        )}
        {item.extracted_action && (<View style={styles.actionBadge}><Text style={styles.actionText}>{item.extracted_action}</Text></View>)}
        <View style={styles.cardFooter}>
          <Text style={styles.durationText}>{formatDuration(item.duration_seconds)}</Text>
          <View style={styles.cardActions}>
            <TouchableOpacity testID={`delete-recording-${item.id}`} onPress={() => deleteRecording(item.id)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Trash2 size={18} color={COLORS.text.tertiary} />
            </TouchableOpacity>
            <ChevronRight size={18} color={COLORS.text.tertiary} style={{ marginLeft: 12 }} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Second Brain</Text>
          <Text style={styles.subtitle}>{recordings.length} thought{recordings.length !== 1 ? 's' : ''} captured</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity testID="triggers-btn" onPress={() => router.push('/triggers')} style={styles.triggersBtn}>
            <Zap size={16} color={COLORS.brand.highlight} />
          </TouchableOpacity>
          <TouchableOpacity testID="calendar-btn" onPress={calendarStatus.connected ? () => {} : connectCalendar}
            style={[styles.calendarBtn, calendarStatus.connected && styles.calendarBtnConnected]}>
            {calendarStatus.connected ? (
              <><CalendarCheck size={16} color="#30D158" /><Text style={styles.calendarBtnTextConnected}>{calendarStatus.email?.split('@')[0] || 'Connected'}</Text></>
            ) : (
              <><Link2 size={16} color={COLORS.text.secondary} /><Text style={styles.calendarBtnText}>Link Calendar</Text></>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsContainer} style={styles.pillsScroll}>
        {pillCategories.map(cat => {
          const isSelected = cat === selectedCategory;
          const catColor = cat === 'All' ? COLORS.brand.primary : (catColorMap[cat] || COLORS.text.secondary);
          return (
            <TouchableOpacity key={cat} testID={`category-pill-${cat.toLowerCase().replace(/\s|\//g, '-')}`}
              style={[styles.pill, isSelected && { backgroundColor: catColor, borderColor: catColor }]}
              activeOpacity={0.7} onPress={() => setSelectedCategory(cat)}>
              <Text style={[styles.pillText, isSelected && { color: cat === 'All' ? '#000' : '#FFF' }]}>{cat}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={COLORS.brand.processing} /></View>
      ) : recordings.length === 0 ? (
        <View style={styles.centered}>
          <Mic size={48} color={COLORS.text.tertiary} />
          <Text style={styles.emptyTitle}>No thoughts yet</Text>
          <Text style={styles.emptySubtitle}>Tap the mic to capture your first thought</Text>
        </View>
      ) : (
        <FlatList data={recordings} keyExtractor={item => item.id} renderItem={renderCard}
          contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.brand.processing} />} />
      )}

      <TouchableOpacity testID="record-fab" style={[styles.fab, { bottom: insets.bottom + 24 }]} activeOpacity={0.8} onPress={() => router.push('/record')}>
        <Mic size={32} color="#FFF" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg.primary },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  greeting: { fontSize: 32, fontWeight: '700', color: COLORS.text.accent, letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: COLORS.text.secondary, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: 6 },
  triggersBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.bg.floating, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border.subtle },
  calendarBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.bg.floating, paddingHorizontal: SPACING.md - 2, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border.subtle },
  calendarBtnConnected: { borderColor: '#30D15830', backgroundColor: '#30D15810' },
  calendarBtnText: { fontSize: 12, fontWeight: '600', color: COLORS.text.secondary },
  calendarBtnTextConnected: { fontSize: 12, fontWeight: '600', color: '#30D158' },
  pillsScroll: { maxHeight: 52, marginTop: SPACING.sm },
  pillsContainer: { paddingHorizontal: SPACING.lg, gap: SPACING.sm, alignItems: 'center' },
  pill: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border.subtle, backgroundColor: 'transparent' },
  pillText: { fontSize: 13, fontWeight: '600', color: COLORS.text.secondary, letterSpacing: 0.3 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: SPACING.md },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: COLORS.text.primary },
  emptySubtitle: { fontSize: 14, color: COLORS.text.secondary },
  listContent: { padding: SPACING.lg, paddingBottom: 120, gap: SPACING.md },
  card: { backgroundColor: COLORS.bg.card, borderRadius: RADIUS.xl, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border.subtle },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.sm },
  categoryDot: { width: 8, height: 8, borderRadius: 4, marginRight: SPACING.sm },
  categoryLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  cardHeaderRight: { flex: 1, alignItems: 'flex-end' },
  timeLabel: { fontSize: 12, color: COLORS.text.tertiary },
  cardTitle: { fontSize: 18, fontWeight: '600', color: COLORS.text.primary, marginBottom: SPACING.xs },
  cardTranscript: { fontSize: 14, color: COLORS.text.secondary, lineHeight: 20, marginBottom: SPACING.sm },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: SPACING.sm, paddingVertical: SPACING.xs },
  reminderDateText: { fontSize: 13, color: '#FF9F0A', fontWeight: '500' },
  calendarBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#30D15815', paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADIUS.full, marginLeft: 6 },
  calendarBadgeText: { fontSize: 11, color: '#30D158', fontWeight: '600' },
  actionBadge: { backgroundColor: '#1A2E1A', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.sm, alignSelf: 'flex-start', marginBottom: SPACING.sm },
  actionText: { fontSize: 12, color: '#30D158', fontWeight: '500' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  durationText: { fontSize: 12, color: COLORS.text.tertiary, fontVariant: ['tabular-nums'] },
  cardActions: { flexDirection: 'row', alignItems: 'center' },
  fab: { position: 'absolute', right: SPACING.lg, width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.brand.recording, justifyContent: 'center', alignItems: 'center', elevation: 8 },
});
