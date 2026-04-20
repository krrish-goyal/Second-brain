import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useAudioRecorder,
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorderState,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { Square, X, ArrowLeft } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS } from '../src/constants/theme';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type ProcessingState = 'idle' | 'recording' | 'uploading' | 'transcribing' | 'categorizing' | 'done' | 'error';

export default function RecordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<ProcessingState>('idle');
  const [timer, setTimer] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [hasPermission, setHasPermission] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  // Pulse animation
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.6);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const startPulse = () => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.3, { duration: 800, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
    pulseOpacity.value = withRepeat(
      withSequence(
        withTiming(0.2, { duration: 800 }),
        withTiming(0.6, { duration: 800 })
      ),
      -1,
      false
    );
  };

  const stopPulse = () => {
    cancelAnimation(pulseScale);
    cancelAnimation(pulseOpacity);
    pulseScale.value = withTiming(1, { duration: 200 });
    pulseOpacity.value = withTiming(0, { duration: 200 });
  };

  // Request permissions and auto-start recording
  useEffect(() => {
    (async () => {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      setHasPermission(status.granted);
      if (status.granted) {
        await setAudioModeAsync({
          playsInSilentMode: true,
          allowsRecording: true,
        });
        startRecording();
      }
    })();

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startRecording = async () => {
    try {
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      startTimeRef.current = Date.now();
      setState('recording');

      // Haptic feedback
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      // Start timer
      timerRef.current = setInterval(() => {
        setTimer(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 100);

      // Start pulse animation
      startPulse();
    } catch (err) {
      console.error('Failed to start recording:', err);
      setErrorMsg('Failed to start recording');
      setState('error');
    }
  };

  const stopRecording = async () => {
    stopPulse();
    if (timerRef.current) clearInterval(timerRef.current);

    const durationSecs = (Date.now() - startTimeRef.current) / 1000;

    try {
      await audioRecorder.stop();
      const uri = audioRecorder.uri;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (uri) {
        await uploadAudio(uri, durationSecs);
      } else {
        setErrorMsg('No audio file found');
        setState('error');
      }
    } catch (err) {
      console.error('Failed to stop recording:', err);
      setErrorMsg('Failed to stop recording');
      setState('error');
    }
  };

  const uploadAudio = async (uri: string, durationSecs: number) => {
    setState('uploading');

    try {
      const formData = new FormData();
      formData.append('audio', {
        uri,
        name: 'recording.m4a',
        type: 'audio/m4a',
      } as any);

      setState('transcribing');

      const res = await fetch(`${BACKEND_URL}/api/recordings/upload?duration_seconds=${durationSecs.toFixed(1)}`, {
        method: 'POST',
        body: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText);
      }

      setState('done');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Go back to dashboard after brief delay
      setTimeout(() => {
        router.back();
      }, 800);
    } catch (err: any) {
      console.error('Upload failed:', err);
      setErrorMsg(err.message || 'Upload failed');
      setState('error');
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  if (!hasPermission) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.centered}>
          <Text style={styles.errorText}>Microphone permission required</Text>
          <TouchableOpacity
            testID="go-back-btn"
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isProcessing = ['uploading', 'transcribing', 'categorizing'].includes(state);

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          testID="close-record-btn"
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          disabled={isProcessing}
        >
          <ArrowLeft size={24} color={isProcessing ? COLORS.text.tertiary : COLORS.text.primary} />
        </TouchableOpacity>
        {state === 'recording' && (
          <View style={styles.recordingIndicator}>
            <View style={styles.redDot} />
            <Text style={styles.recordingLabel}>RECORDING</Text>
          </View>
        )}
        {isProcessing && (
          <View style={styles.recordingIndicator}>
            <ActivityIndicator size="small" color={COLORS.brand.processing} />
            <Text style={[styles.recordingLabel, { color: COLORS.brand.processing }]}>
              {state === 'uploading' ? 'UPLOADING' : state === 'transcribing' ? 'TRANSCRIBING' : 'CATEGORIZING'}
            </Text>
          </View>
        )}
      </View>

      {/* Center content */}
      <View style={styles.centerArea}>
        {state === 'recording' && (
          <>
            {/* Pulse rings */}
            <Animated.View style={[styles.pulseRing, styles.pulseRingOuter, pulseStyle]} />
            <Animated.View style={[styles.pulseRing, styles.pulseRingMiddle, pulseStyle]} />

            {/* Main record button */}
            <TouchableOpacity
              testID="stop-recording-btn"
              style={styles.recordButton}
              activeOpacity={0.8}
              onPress={stopRecording}
            >
              <Square size={32} color="#FFF" fill="#FFF" />
            </TouchableOpacity>

            {/* Timer */}
            <Text style={styles.timerText}>{formatTimer(timer)}</Text>
            <Text style={styles.hintText}>Tap to stop recording</Text>
          </>
        )}

        {isProcessing && (
          <View style={styles.processingContainer}>
            <ActivityIndicator size="large" color={COLORS.brand.processing} />
            <Text style={styles.processingTitle}>Processing your thought...</Text>
            <View style={styles.stepsContainer}>
              <StepIndicator label="Transcribing audio" active={state === 'transcribing' || state === 'uploading'} done={state === 'categorizing'} />
              <StepIndicator label="Categorizing with AI" active={state === 'categorizing'} done={false} />
            </View>
          </View>
        )}

        {state === 'done' && (
          <View style={styles.doneContainer}>
            <View style={styles.checkCircle}>
              <Text style={styles.checkMark}>✓</Text>
            </View>
            <Text style={styles.doneText}>Thought captured</Text>
          </View>
        )}

        {state === 'error' && (
          <View style={styles.errorContainer}>
            <X size={48} color={COLORS.brand.recording} />
            <Text style={styles.errorTitle}>Something went wrong</Text>
            <Text style={styles.errorDetail}>{errorMsg}</Text>
            <TouchableOpacity
              testID="retry-btn"
              style={styles.retryButton}
              onPress={() => {
                setErrorMsg('');
                setState('idle');
                startRecording();
              }}
            >
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="error-go-back-btn"
              style={styles.backButton}
              onPress={() => router.back()}
            >
              <Text style={styles.backButtonText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        )}

        {state === 'idle' && (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={COLORS.brand.recording} />
            <Text style={styles.hintText}>Starting recording...</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function StepIndicator({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <View style={stepStyles.row}>
      <View style={[stepStyles.dot, active && stepStyles.dotActive, done && stepStyles.dotDone]} />
      <Text style={[stepStyles.label, active && stepStyles.labelActive, done && stepStyles.labelDone]}>
        {label}
      </Text>
      {active && <ActivityIndicator size="small" color={COLORS.brand.processing} style={{ marginLeft: 8 }} />}
      {done && <Text style={stepStyles.checkText}>✓</Text>}
    </View>
  );
}

const stepStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.text.tertiary,
    marginRight: SPACING.md,
  },
  dotActive: {
    backgroundColor: COLORS.brand.processing,
  },
  dotDone: {
    backgroundColor: '#30D158',
  },
  label: {
    fontSize: 15,
    color: COLORS.text.tertiary,
  },
  labelActive: {
    color: COLORS.text.primary,
  },
  labelDone: {
    color: '#30D158',
  },
  checkText: {
    color: '#30D158',
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 8,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg.primary,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  recordingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.brand.recording,
  },
  recordingLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.brand.recording,
    letterSpacing: 1,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  pulseRing: {
    position: 'absolute',
    borderRadius: 9999,
    borderWidth: 1,
  },
  pulseRingOuter: {
    width: 200,
    height: 200,
    borderColor: COLORS.brand.recording,
  },
  pulseRingMiddle: {
    width: 160,
    height: 160,
    borderColor: COLORS.brand.recording,
  },
  recordButton: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.brand.recording,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
  },
  timerText: {
    fontSize: 48,
    fontWeight: '300',
    color: COLORS.text.accent,
    marginTop: SPACING.xl,
    fontVariant: ['tabular-nums'],
    letterSpacing: 2,
  },
  hintText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginTop: SPACING.md,
  },
  processingContainer: {
    alignItems: 'center',
    gap: SPACING.lg,
    paddingHorizontal: SPACING.xl,
  },
  processingTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  stepsContainer: {
    marginTop: SPACING.md,
    width: '100%',
    paddingHorizontal: SPACING.xl,
  },
  doneContainer: {
    alignItems: 'center',
    gap: SPACING.lg,
  },
  checkCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1A2E1A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkMark: {
    fontSize: 36,
    color: '#30D158',
    fontWeight: '700',
  },
  doneText: {
    fontSize: 22,
    fontWeight: '600',
    color: '#30D158',
  },
  errorContainer: {
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  errorDetail: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: COLORS.brand.recording,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
    marginTop: SPACING.md,
  },
  retryText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFF',
  },
  backButton: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border.active,
    marginTop: SPACING.sm,
  },
  backButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.text.secondary,
  },
});
