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
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic, Brain, Trash2, ChevronRight, Zap } from 'lucide-react-native';
import { COLORS, CATEGORY_COLORS, CATEGORIES, SPACING, RADIUS } from '../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Recording = {
  id: string;
  category: string;
  title: string;
  transcript: string;
  extracted_action: string | null;
  duration_seconds: number;
  created_at: string;
};

export default function Dashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchRecordings = useCallback(async () => {
    try {
      const query = selectedCategory !== 'All' ? `?category=${encodeURIComponent(selectedCategory)}` : '';
      const res = await fetch(`${BACKEND_URL}/api/recordings${query}`);
      if (res.ok) {
        const data = await res.json();
        setRecordings(data);
      }
    } catch (err) {
      console.error('Failed to fetch recordings:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedCategory]);

  useEffect(() => {
    setLoading(true);
    fetchRecordings();
  }, [fetchRecordings]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchRecordings();
  };

  const deleteRecording = async (id: string) => {
    try {
      await fetch(`${BACKEND_URL}/api/recordings/${id}`, { method: 'DELETE' });
      setRecordings(prev => prev.filter(r => r.id !== id));
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const renderRecordingCard = ({ item }: { item: Recording }) => {
    const catColor = CATEGORY_COLORS[item.category] || COLORS.text.secondary;
    return (
      <TouchableOpacity
        testID={`recording-card-${item.id}`}
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => router.push(`/recording/${item.id}`)}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.categoryDot, { backgroundColor: catColor }]} />
          <Text style={[styles.categoryLabel, { color: catColor }]}>{item.category}</Text>
          <View style={styles.cardHeaderRight}>
            <Text style={styles.timeLabel}>{formatTime(item.created_at)}</Text>
          </View>
        </View>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.cardTranscript} numberOfLines={2}>{item.transcript}</Text>
        {item.extracted_action && (
          <View style={styles.actionBadge}>
            <Text style={styles.actionText}>{item.extracted_action}</Text>
          </View>
        )}
        <View style={styles.cardFooter}>
          <Text style={styles.durationText}>{formatDuration(item.duration_seconds)}</Text>
          <View style={styles.cardActions}>
            <TouchableOpacity
              testID={`delete-recording-${item.id}`}
              onPress={() => deleteRecording(item.id)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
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
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Second Brain</Text>
          <Text style={styles.subtitle}>
            {recordings.length} thought{recordings.length !== 1 ? 's' : ''} captured
          </Text>
        </View>
        <TouchableOpacity
          testID="triggers-btn"
          onPress={() => router.push('/triggers')}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={styles.triggersBtn}
        >
          <Zap size={18} color={COLORS.brand.highlight} />
          <Text style={styles.triggersBtnText}>Triggers</Text>
        </TouchableOpacity>
      </View>

      {/* Category Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillsContainer}
        style={styles.pillsScroll}
      >
        {CATEGORIES.map(cat => {
          const isSelected = cat === selectedCategory;
          const catColor = cat === 'All' ? COLORS.brand.primary : CATEGORY_COLORS[cat];
          return (
            <TouchableOpacity
              key={cat}
              testID={`category-pill-${cat.toLowerCase().replace(/\s|\//g, '-')}`}
              style={[
                styles.pill,
                isSelected && { backgroundColor: catColor, borderColor: catColor },
              ]}
              activeOpacity={0.7}
              onPress={() => setSelectedCategory(cat)}
            >
              <Text
                style={[
                  styles.pillText,
                  isSelected && { color: cat === 'All' ? '#000' : '#FFF' },
                ]}
              >
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Recordings List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.brand.processing} />
        </View>
      ) : recordings.length === 0 ? (
        <View style={styles.centered}>
          <Mic size={48} color={COLORS.text.tertiary} />
          <Text style={styles.emptyTitle}>No thoughts yet</Text>
          <Text style={styles.emptySubtitle}>Tap the mic to capture your first thought</Text>
        </View>
      ) : (
        <FlatList
          data={recordings}
          keyExtractor={item => item.id}
          renderItem={renderRecordingCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.brand.processing} />
          }
        />
      )}

      {/* Record FAB */}
      <TouchableOpacity
        testID="record-fab"
        style={[styles.fab, { bottom: insets.bottom + 24 }]}
        activeOpacity={0.8}
        onPress={() => router.push('/record')}
      >
        <Mic size={32} color="#FFF" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg.primary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  greeting: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.text.accent,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginTop: 2,
  },
  triggersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.bg.floating,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border.subtle,
  },
  triggersBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.brand.highlight,
  },
  pillsScroll: {
    maxHeight: 52,
    marginTop: SPACING.sm,
  },
  pillsContainer: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
    alignItems: 'center',
  },
  pill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border.subtle,
    backgroundColor: 'transparent',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text.secondary,
    letterSpacing: 0.3,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: 120,
    gap: SPACING.md,
  },
  card: {
    backgroundColor: COLORS.bg.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border.subtle,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  categoryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: SPACING.sm,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  cardHeaderRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  timeLabel: {
    fontSize: 12,
    color: COLORS.text.tertiary,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: SPACING.xs,
  },
  cardTranscript: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 20,
    marginBottom: SPACING.sm,
  },
  actionBadge: {
    backgroundColor: '#1A2E1A',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
    marginBottom: SPACING.sm,
  },
  actionText: {
    fontSize: 12,
    color: '#30D158',
    fontWeight: '500',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  durationText: {
    fontSize: 12,
    color: COLORS.text.tertiary,
    fontVariant: ['tabular-nums'],
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fab: {
    position: 'absolute',
    right: SPACING.lg,
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.brand.recording,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
  },
});
