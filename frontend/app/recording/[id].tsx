import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Trash2, Clock, Tag, Calendar, CalendarCheck } from 'lucide-react-native';
import { COLORS, CATEGORY_COLORS, SPACING, RADIUS } from '../../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Recording = {
  id: string;
  category: string;
  title: string;
  transcript: string;
  extracted_action: string | null;
  reminder_datetime: string | null;
  calendar_event_id: string | null;
  duration_seconds: number;
  created_at: string;
};

export default function RecordingDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRecording();
  }, [id]);

  const fetchRecording = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/recordings/${id}`);
      if (res.ok) {
        const data = await res.json();
        setRecording(data);
      }
    } catch (err) {
      console.error('Failed to fetch recording:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Recording',
      'Are you sure you want to delete this thought?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetch(`${BACKEND_URL}/api/recordings/${id}`, { method: 'DELETE' });
              router.back();
            } catch (err) {
              console.error('Delete failed:', err);
            }
          },
        },
      ]
    );
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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
            <Text style={styles.linkText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const catColor = CATEGORY_COLORS[recording.category] || COLORS.text.secondary;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          testID="detail-back-btn"
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={24} color={COLORS.text.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          testID="detail-delete-btn"
          onPress={handleDelete}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Trash2 size={22} color={COLORS.brand.recording} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Category badge */}
        <View style={[styles.categoryBadge, { backgroundColor: catColor + '20', borderColor: catColor + '40' }]}>
          <Tag size={14} color={catColor} />
          <Text style={[styles.categoryText, { color: catColor }]}>{recording.category}</Text>
        </View>

        {/* Title */}
        <Text style={styles.title}>{recording.title}</Text>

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
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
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
          <View style={styles.transcriptBox}>
            <Text style={styles.transcriptText}>{recording.transcript}</Text>
          </View>
        </View>

        {/* Action Item */}
        {recording.extracted_action && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ACTION ITEM</Text>
            <View style={styles.actionBox}>
              <View style={styles.actionDot} />
              <Text style={styles.actionItemText}>{recording.extracted_action}</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg.primary,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  errorText: {
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  linkText: {
    fontSize: 16,
    color: COLORS.brand.processing,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    alignSelf: 'flex-start',
    marginBottom: SPACING.md,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.text.accent,
    letterSpacing: -0.5,
    marginBottom: SPACING.md,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  metaText: {
    fontSize: 13,
    color: COLORS.text.tertiary,
  },
  metaDivider: {
    fontSize: 13,
    color: COLORS.text.tertiary,
  },
  section: {
    marginBottom: SPACING.xl,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text.tertiary,
    letterSpacing: 1.5,
    marginBottom: SPACING.md,
  },
  transcriptBox: {
    backgroundColor: COLORS.bg.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border.subtle,
  },
  transcriptText: {
    fontSize: 16,
    color: COLORS.text.primary,
    lineHeight: 26,
  },
  actionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#1A2E1A',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  actionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#30D158',
    marginTop: 6,
  },
  actionItemText: {
    fontSize: 15,
    color: '#30D158',
    lineHeight: 22,
    flex: 1,
  },
  reminderBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: '#FF9F0A10',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: '#FF9F0A20',
  },
  reminderDateText: {
    fontSize: 16,
    color: '#FF9F0A',
    fontWeight: '600',
    lineHeight: 22,
  },
  calendarLinked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  calendarLinkedText: {
    fontSize: 13,
    color: '#30D158',
    fontWeight: '500',
  },
  calendarNotLinked: {
    fontSize: 13,
    color: COLORS.text.tertiary,
    marginTop: 6,
  },
});
