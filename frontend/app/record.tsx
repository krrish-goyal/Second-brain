import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  Platform, TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming,
  withSequence, Easing, cancelAnimation,
} from 'react-native-reanimated';
import { Square, X, ArrowLeft, Keyboard } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '../src/constants/theme';
import { categorizeTranscript } from '../src/services/categorizer';
import { insertRecording } from '../src/services/database';

// Safely import expo-speech-recognition. The native module may be unavailable in
// Expo Go / web preview — in that case we fall back to a manual text input.
let SpeechModule: any = null;
let useSpeechEventHook: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-speech-recognition');
  SpeechModule = mod.ExpoSpeechRecognitionModule ?? null;
  useSpeechEventHook = mod.useSpeechRecognitionEvent ?? null;
} catch {
  SpeechModule = null;
  useSpeechEventHook = null;
}

type ProcessingState = 'idle' | 'recording' | 'processing' | 'done' | 'error' | 'manual';

export default function RecordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<ProcessingState>('idle');
  const [timer, setTimer] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [manualText, setManualText] = useState('');
  const [hasSpeechSupport, setHasSpeechSupport] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);
  const transcriptRef = useRef('');
  const interimRef = useRef('');
  const didProcessRef = useRef(false);

  // Register hook-based listeners only if module is present.
  // The hook is safe to call unconditionally at the top level so long as it exists.
  const hookResult = useSpeechEventHook ?? (() => {});
  const hookError = useSpeechEventHook ?? (() => {});
  const hookEnd = useSpeechEventHook ?? (() => {});
  hookResult('result', (event: any) => {
    const text: string = event?.results?.[0]?.transcript ?? '';
    if (!text) return;
    if (event.isFinal) {
      const next = (transcriptRef.current ? transcriptRef.current + ' ' : '') + text;
      transcriptRef.current = next;
      interimRef.current = '';
      setTranscript(next);
      setInterimText('');
    } else {
      interimRef.current = text;
      setInterimText(text);
    }
  });
  hookError('error', (event: any) => {
    console.warn('Speech error:', event?.error, event?.message);
  });
  hookEnd('end', () => {
    // Optional: auto-finalize happens inside stopRecording()
  });

  // Pulse animation
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.6);
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const startPulse = () => {
    pulseScale.value = withRepeat(withSequence(
      withTiming(1.3, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) })
    ), -1, false);
    pulseOpacity.value = withRepeat(withSequence(
      withTiming(0.2, { duration: 800 }), withTiming(0.6, { duration: 800 })
    ), -1, false);
  };

  const stopPulse = () => {
    cancelAnimation(pulseScale); cancelAnimation(pulseOpacity);
    pulseScale.value = withTiming(1, { duration: 200 });
    pulseOpacity.value = withTiming(0, { duration: 200 });
  };

  useEffect(() => {
    bootstrap();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      try { SpeechModule?.stop?.(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bootstrap = async () => {
    // No native speech module => manual text mode
    if (!SpeechModule) {
      setHasSpeechSupport(false);
      startManualMode();
      return;
    }
    try {
      const available = typeof SpeechModule.isRecognitionAvailable === 'function'
        ? SpeechModule.isRecognitionAvailable()
        : true;
      if (!available) {
        setHasSpeechSupport(false);
        startManualMode();
        return;
      }
      const perm = await SpeechModule.requestPermissionsAsync();
      if (!perm?.granted) {
        setHasSpeechSupport(false);
        startManualMode();
        return;
      }
      setHasSpeechSupport(true);
      startRecording();
    } catch (e) {
      console.warn('Speech bootstrap failed:', e);
      setHasSpeechSupport(false);
      startManualMode();
    }
  };

  const startManualMode = () => { setState('manual'); };

  const startRecording = async () => {
    if (!SpeechModule) { startManualMode(); return; }
    try {
      transcriptRef.current = '';
      interimRef.current = '';
      setTranscript('');
      setInterimText('');
      didProcessRef.current = false;

      SpeechModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: true,
        requiresOnDeviceRecognition: false, // allow offline fallback to cloud if device model unavailable
        addsPunctuation: true,
      });

      startTimeRef.current = Date.now();
      setState('recording');
      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
      timerRef.current = setInterval(() => {
        setTimer(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 250);
      startPulse();
    } catch (err: any) {
      console.error('Speech start failed:', err);
      setHasSpeechSupport(false);
      startManualMode();
    }
  };

  const stopRecording = async () => {
    if (didProcessRef.current) return;
    didProcessRef.current = true;
    stopPulse();
    if (timerRef.current) clearInterval(timerRef.current);
    const durationSecs = (Date.now() - startTimeRef.current) / 1000;
    try { SpeechModule?.stop?.(); } catch {}

    // Give the native side a moment to fire the final `result` event
    await new Promise(res => setTimeout(res, 400));

    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}

    const fullText = (transcriptRef.current + ' ' + interimRef.current).trim();
    if (fullText) { await processTranscript(fullText, durationSecs); }
    else { setErrorMsg('No speech detected. Try again or use text mode.'); setState('error'); }
  };

  const submitManual = async () => {
    if (!manualText.trim()) return;
    await processTranscript(manualText.trim(), 0);
  };

  const processTranscript = async (text: string, durationSecs: number) => {
    setState('processing');
    try {
      const result = await categorizeTranscript(text);
      const id = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await insertRecording({
        id,
        category: result.category,
        title: result.title,
        transcript: text,
        extracted_action: result.extracted_action,
        reminder_datetime: result.reminder_datetime,
        calendar_event_id: null,
        links: '[]',
        duration_seconds: durationSecs,
        created_at: new Date().toISOString(),
      });

      setState('done');
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      setTimeout(() => router.back(), 600);
    } catch (err: any) {
      console.error('Process failed:', err);
      setErrorMsg(err?.message || 'Processing failed');
      setState('error');
    }
  };

  const formatTimer = (s: number) => `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.topBar}>
        <TouchableOpacity testID="close-record-btn" onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          disabled={state === 'processing'}>
          <ArrowLeft size={24} color={state === 'processing' ? COLORS.text.tertiary : COLORS.text.primary} />
        </TouchableOpacity>
        {state === 'recording' && (
          <View style={styles.recordingIndicator}><View style={styles.redDot} /><Text style={styles.recordingLabel}>LISTENING</Text></View>
        )}
        {state === 'processing' && (
          <View style={styles.recordingIndicator}><ActivityIndicator size="small" color={COLORS.brand.processing} /><Text style={[styles.recordingLabel, { color: COLORS.brand.processing }]}>CATEGORIZING</Text></View>
        )}
        {state === 'manual' && (
          <View style={styles.recordingIndicator}><Keyboard size={16} color={COLORS.text.secondary} /><Text style={[styles.recordingLabel, { color: COLORS.text.secondary }]}>TEXT MODE</Text></View>
        )}
      </View>

      <View style={styles.centerArea}>
        {state === 'recording' && (
          <>
            <Animated.View style={[styles.pulseRing, styles.pulseRingOuter, pulseStyle]} />
            <Animated.View style={[styles.pulseRing, styles.pulseRingMiddle, pulseStyle]} />
            <TouchableOpacity testID="stop-recording-btn" style={styles.recordButton} activeOpacity={0.8} onPress={stopRecording}>
              <Square size={32} color="#FFF" fill="#FFF" />
            </TouchableOpacity>
            <Text style={styles.timerText}>{formatTimer(timer)}</Text>
            {(transcript || interimText) ? (
              <View style={styles.liveTranscript}>
                <Text style={styles.liveText}>{transcript}<Text style={styles.interimText}> {interimText}</Text></Text>
              </View>
            ) : null}
            <Text style={styles.hintText}>Tap to stop</Text>
          </>
        )}

        {state === 'manual' && (
          <View style={styles.manualContainer}>
            <Text style={styles.manualTitle}>Type your thought</Text>
            <Text style={styles.manualHint}>
              {Platform.OS === 'web'
                ? 'Speech recognition is limited on web.'
                : 'On-device speech recognition needs a development build (APK).'}{'\n'}Use text input for now.
            </Text>
            <TextInput testID="manual-text-input" style={styles.manualInput} value={manualText} onChangeText={setManualText}
              placeholder="What's on your mind?" placeholderTextColor={COLORS.text.tertiary}
              multiline textAlignVertical="top" autoFocus />
            <TouchableOpacity testID="submit-manual-btn" style={[styles.submitBtn, !manualText.trim() && { opacity: 0.3 }]}
              onPress={submitManual} disabled={!manualText.trim()}>
              <Text style={styles.submitText}>Save Thought</Text>
            </TouchableOpacity>
          </View>
        )}

        {state === 'processing' && (
          <View style={styles.processingContainer}>
            <ActivityIndicator size="large" color={COLORS.brand.processing} />
            <Text style={styles.processingTitle}>Categorizing...</Text>
          </View>
        )}

        {state === 'done' && (
          <View style={styles.doneContainer}>
            <View style={styles.checkCircle}><Text style={styles.checkMark}>✓</Text></View>
            <Text style={styles.doneText}>Thought captured</Text>
          </View>
        )}

        {state === 'error' && (
          <View style={styles.errorContainer}>
            <X size={48} color={COLORS.brand.recording} />
            <Text style={styles.errorTitle}>Something went wrong</Text>
            <Text style={styles.errorDetail}>{errorMsg}</Text>
            <View style={{ flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.md }}>
              <TouchableOpacity testID="retry-btn" style={styles.retryButton} onPress={() => {
                setErrorMsg(''); setState('idle');
                if (hasSpeechSupport) startRecording(); else startManualMode();
              }}>
                <Text style={styles.retryText}>Try Again</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="switch-to-text-btn" style={[styles.retryButton, { backgroundColor: COLORS.bg.floating }]} onPress={() => { setErrorMsg(''); setManualText(''); startManualMode(); }}>
                <Text style={[styles.retryText, { color: COLORS.text.primary }]}>Type Instead</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {state === 'idle' && (
          <View style={styles.centered}><ActivityIndicator size="large" color={COLORS.brand.recording} /><Text style={styles.hintText}>Starting...</Text></View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg.primary },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  recordingIndicator: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  redDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.brand.recording },
  recordingLabel: { fontSize: 13, fontWeight: '700', color: COLORS.brand.recording, letterSpacing: 1 },
  centerArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  centered: { justifyContent: 'center', alignItems: 'center', gap: SPACING.lg },
  pulseRing: { position: 'absolute', borderRadius: 9999, borderWidth: 1 },
  pulseRingOuter: { width: 200, height: 200, borderColor: COLORS.brand.recording },
  pulseRingMiddle: { width: 160, height: 160, borderColor: COLORS.brand.recording },
  recordButton: { width: 88, height: 88, borderRadius: 44, backgroundColor: COLORS.brand.recording, justifyContent: 'center', alignItems: 'center', elevation: 10 },
  timerText: { fontSize: 48, fontWeight: '300', color: COLORS.text.accent, marginTop: SPACING.xl, fontVariant: ['tabular-nums'], letterSpacing: 2 },
  liveTranscript: { marginTop: SPACING.lg, paddingHorizontal: SPACING.xl, maxHeight: 100 },
  liveText: { fontSize: 15, color: COLORS.text.primary, textAlign: 'center', lineHeight: 22 },
  interimText: { color: COLORS.text.tertiary },
  hintText: { fontSize: 14, color: COLORS.text.secondary, marginTop: SPACING.md },
  // Manual mode
  manualContainer: { width: '100%', paddingHorizontal: SPACING.xl, gap: SPACING.lg },
  manualTitle: { fontSize: 24, fontWeight: '700', color: COLORS.text.accent, textAlign: 'center' },
  manualHint: { fontSize: 13, color: COLORS.text.tertiary, textAlign: 'center', lineHeight: 20 },
  manualInput: { backgroundColor: COLORS.bg.card, borderRadius: RADIUS.lg, padding: SPACING.lg, color: COLORS.text.primary, fontSize: 16, lineHeight: 26, minHeight: 150, borderWidth: 1, borderColor: COLORS.border.subtle },
  submitBtn: { backgroundColor: COLORS.brand.processing, paddingVertical: SPACING.md, borderRadius: RADIUS.full, alignItems: 'center' },
  submitText: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  // Processing/Done/Error
  processingContainer: { alignItems: 'center', gap: SPACING.lg },
  processingTitle: { fontSize: 22, fontWeight: '600', color: COLORS.text.primary },
  doneContainer: { alignItems: 'center', gap: SPACING.lg },
  checkCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#1A2E1A', justifyContent: 'center', alignItems: 'center' },
  checkMark: { fontSize: 36, color: '#30D158', fontWeight: '700' },
  doneText: { fontSize: 22, fontWeight: '600', color: '#30D158' },
  errorContainer: { alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.xl },
  errorTitle: { fontSize: 22, fontWeight: '600', color: COLORS.text.primary },
  errorDetail: { fontSize: 14, color: COLORS.text.secondary, textAlign: 'center', lineHeight: 20 },
  retryButton: { backgroundColor: COLORS.brand.recording, paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md, borderRadius: RADIUS.full, marginTop: SPACING.md },
  retryText: { fontSize: 16, fontWeight: '600', color: '#FFF' },
});
