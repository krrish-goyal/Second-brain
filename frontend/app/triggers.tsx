import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Zap } from 'lucide-react-native';
import { COLORS, CATEGORY_COLORS, SPACING, RADIUS } from '../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type TriggersMap = Record<string, string[]>;

// Category order for display
const CATEGORY_ORDER = ['Hopper', 'Ideas / Brainstorm', 'Vinayak Screens', 'Reminders', 'To-Dos'];

export default function TriggersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [triggers, setTriggers] = useState<TriggersMap>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTriggers();
  }, []);

  const fetchTriggers = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/categories/triggers`);
      if (res.ok) {
        const data = await res.json();
        setTriggers(data);
      }
    } catch (err) {
      console.error('Failed to fetch triggers:', err);
    } finally {
      setLoading(false);
    }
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

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          testID="triggers-back-btn"
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={24} color={COLORS.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Trigger Words</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={styles.subtitle}>
        These keywords tell the AI how to categorize your thoughts
      </Text>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {CATEGORY_ORDER.map(category => {
          const catTriggers = triggers[category] || [];
          const catColor = CATEGORY_COLORS[category] || COLORS.text.secondary;

          return (
            <View key={category} testID={`trigger-section-${category.toLowerCase().replace(/\s|\//g, '-')}`} style={styles.section}>
              {/* Category header */}
              <View style={styles.sectionHeader}>
                <View style={[styles.colorBar, { backgroundColor: catColor }]} />
                <Text style={[styles.sectionTitle, { color: catColor }]}>{category}</Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countText}>{catTriggers.length}</Text>
                </View>
              </View>

              {/* Trigger pills */}
              <View style={styles.pillsWrap}>
                {catTriggers.map((trigger, idx) => (
                  <View
                    key={idx}
                    style={[styles.triggerPill, { borderColor: catColor + '40', backgroundColor: catColor + '10' }]}
                  >
                    <Zap size={11} color={catColor} />
                    <Text style={[styles.triggerText, { color: catColor }]}>{trigger}</Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}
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
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text.accent,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    lineHeight: 20,
  },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg,
  },
  section: {
    backgroundColor: COLORS.bg.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border.subtle,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  colorBar: {
    width: 4,
    height: 20,
    borderRadius: 2,
    marginRight: SPACING.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
    letterSpacing: 0.3,
  },
  countBadge: {
    backgroundColor: COLORS.bg.floating,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  countText: {
    fontSize: 12,
    color: COLORS.text.tertiary,
    fontWeight: '600',
  },
  pillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  triggerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.md - 2,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  triggerText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
