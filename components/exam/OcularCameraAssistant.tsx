import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoStreamController } from '../../services/camera/VideoStreamController';
import { FaceLandmarkerService } from '../../services/vision/FaceLandmarkerService';
import { OcularCameraObservation } from '../../types/clinicalIntake';

interface OcularCameraAssistantProps {
  visible: boolean;
  section: 'spontaneous_nystagmus' | 'gaze_evoked_nystagmus' | 'test_of_skew';
  onClose: () => void;
  onCaptureComplete: (observation: OcularCameraObservation) => void;
}

const SECTION_META: Record<
  OcularCameraAssistantProps['section'],
  { title: string; instruction: string }
> = {
  spontaneous_nystagmus: {
    title: 'Camera AI — Spontaneous Nystagmus',
    instruction:
      'Have the patient look straight ahead at the camera in primary gaze for 5–10 seconds. Observe for rhythmic fast/slow phase eye drifts.',
  },
  gaze_evoked_nystagmus: {
    title: 'Camera AI — Gaze-Evoked Nystagmus (GEN)',
    instruction:
      'Ask the patient to hold gaze ~30° Right, Left, Up, Down, then return to center (check for rebound nystagmus or dissociated eye movement).',
  },
  test_of_skew: {
    title: 'Camera AI — Alternate-Cover Test of Skew',
    instruction:
      'Alternately cover and uncover each eye every 1–2 seconds while the patient fixates straight ahead. Watch for vertical corrective refixation.',
  },
};

export const OcularCameraAssistant: React.FC<OcularCameraAssistantProps> = ({
  visible,
  section,
  onClose,
  onCaptureComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<VideoStreamController>(new VideoStreamController());
  const visionRef = useRef<FaceLandmarkerService>(new FaceLandmarkerService());

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [achievedFps, setAchievedFps] = useState(0);
  const [liveGazeX, setLiveGazeX] = useState(0);
  const [livePitch, setLivePitch] = useState(0);
  const [coverCount, setCoverCount] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const recordingRef = useRef(false);
  const startMsRef = useRef(0);
  const samplesRef = useRef<
    Array<{ t: number; gazeX: number; pitch: number; covered: boolean }>
  >([]);
  const prevCoveredRef = useRef(false);

  useEffect(() => {
    recordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    let unsubscribe: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    setIsLoading(true);
    setError(null);
    setIsRecording(false);
    setCoverCount(0);
    setElapsedSec(0);
    samplesRef.current = [];
    prevCoveredRef.current = false;

    const init = async () => {
      if (Platform.OS !== 'web') {
        setError('Live camera AI observation is currently enabled on web browsers.');
        setIsLoading(false);
        return;
      }

      if (videoRef.current) {
        streamRef.current.setVideoElement(videoRef.current);
      }

      try {
        await streamRef.current.startStream('user');
        if (mounted) setIsLoading(false);
      } catch {
        if (mounted) {
          setError('Camera permission denied or camera unavailable.');
          setIsLoading(false);
        }
        return;
      }

      unsubscribe = streamRef.current.addFrameListener((video, meta) => {
        if (!mounted) return;
        setAchievedFps(meta.achievedFps);
        if (!visionRef.current.isInitialized()) return;

        const frame = visionRef.current.processVideoFrame(video, meta.now);
        if (!frame) return;

        setLiveGazeX(parseFloat(frame.gazeOffsetDeg.toFixed(1)));
        setLivePitch(parseFloat(frame.headPitchDeg.toFixed(1)));

        if (recordingRef.current) {
          const isCov = Boolean(frame.isCovered || frame.blinkScore > 0.78);
          if (isCov && !prevCoveredRef.current) {
            setCoverCount((c) => c + 1);
          }
          prevCoveredRef.current = isCov;

          samplesRef.current.push({
            t: meta.now,
            gazeX: frame.gazeOffsetDeg,
            pitch: frame.headPitchDeg,
            covered: isCov,
          });
        }
      });

      timer = setInterval(() => {
        if (recordingRef.current && startMsRef.current > 0) {
          setElapsedSec(Math.round((Date.now() - startMsRef.current) / 1000));
        }
      }, 500);

      try {
        await visionRef.current.initialize();
      } catch {
        // Canvas fallback remains active inside FaceLandmarkerService
      }
    };

    init();

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
      if (timer) clearInterval(timer);
      streamRef.current.stopStream();
      visionRef.current.reset();
    };
  }, [visible, section]);

  const handleToggleRecord = () => {
    if (!isRecording) {
      visionRef.current.calibrate();
      samplesRef.current = [];
      prevCoveredRef.current = false;
      setCoverCount(0);
      setElapsedSec(0);
      startMsRef.current = Date.now();
      setIsRecording(true);
      return;
    }

    // Stop and summarize real measured kinematics truthfully
    setIsRecording(false);
    const samples = samplesRef.current;
    const durationSec = Math.max(
      1,
      Math.round((Date.now() - startMsRef.current) / 1000)
    );

    if (samples.length < 2) {
      onCaptureComplete({
        section,
        capturedAt: new Date().toISOString(),
        durationSec,
        achievedFps,
        isLowFpsWarning: achievedFps < 120,
        sampleCount: samples.length,
        horizontalGazeRangeDeg: 0,
        verticalGazeRangeDeg: 0,
        rapidGazeTransitions: 0,
        coverEventsDetected: coverCount,
        meanHorizontalDriftDegPerSec: 0,
        meanVerticalDriftDegPerSec: 0,
        note: 'Insufficient frames captured — record manually based on visual exam.',
      });
      onClose();
      return;
    }

    const xs = samples.map((s) => s.gazeX);
    const ys = samples.map((s) => s.pitch);
    const hRange = Math.max(...xs) - Math.min(...xs);
    const vRange = Math.max(...ys) - Math.min(...ys);

    let rapidTransitions = 0;
    let totalHDrift = 0;
    let totalVDrift = 0;
    let totalDt = 0;

    for (let i = 1; i < samples.length; i++) {
      const dt = (samples[i].t - samples[i - 1].t) / 1000;
      if (dt <= 0.002 || dt > 0.5) continue;
      const dx = Math.abs(samples[i].gazeX - samples[i - 1].gazeX);
      const dy = Math.abs(samples[i].pitch - samples[i - 1].pitch);
      totalHDrift += dx;
      totalVDrift += dy;
      totalDt += dt;
      if (dx >= 2.5) rapidTransitions++;
    }

    const meanH = totalDt > 0 ? totalHDrift / totalDt : 0;
    const meanV = totalDt > 0 ? totalVDrift / totalDt : 0;

    const note =
      achievedFps < 120
        ? `Captured ${samples.length} frames at ${achievedFps} Hz (<120 Hz): fine nystagmus velocity cannot be ruled out; confirm visually.`
        : `Captured ${samples.length} frames at ${achievedFps} Hz. Clinician visual confirmation required.`;

    onCaptureComplete({
      section,
      capturedAt: new Date().toISOString(),
      durationSec,
      achievedFps,
      isLowFpsWarning: achievedFps < 120,
      sampleCount: samples.length,
      horizontalGazeRangeDeg: parseFloat(hRange.toFixed(1)),
      verticalGazeRangeDeg: parseFloat(vRange.toFixed(1)),
      rapidGazeTransitions: rapidTransitions,
      coverEventsDetected: coverCount,
      meanHorizontalDriftDegPerSec: parseFloat(meanH.toFixed(1)),
      meanVerticalDriftDegPerSec: parseFloat(meanV.toFixed(1)),
      note,
    });
    onClose();
  };

  if (!visible) return null;
  const meta = SECTION_META[section];

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{meta.title}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close-circle" size={26} color="#64748B" />
          </TouchableOpacity>
        </View>

        {achievedFps > 0 && achievedFps < 120 && (
          <View style={styles.lowFpsBanner}>
            <Ionicons name="warning" size={18} color="#92400E" style={{ marginRight: 6 }} />
            <Text style={styles.lowFpsText}>
              ⚠️ Low-FPS Hardware Warning ({achievedFps} Hz &lt; 120 Hz): Covert saccades (&lt;100 ms) and fine slow-phase nystagmus velocity cannot be reliably excluded.
            </Text>
          </View>
        )}

        <View style={styles.viewport}>
          {Platform.OS === 'web' && (
            <video
              ref={(node) => {
                videoRef.current = node;
                if (node) streamRef.current.setVideoElement(node);
              }}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
              }}
            />
          )}

          {isLoading && (
            <View style={styles.overlayCenter}>
              <ActivityIndicator size="large" color="#00796B" />
              <Text style={styles.overlayText}>Starting camera...</Text>
            </View>
          )}

          {error && (
            <View style={styles.overlayCenter}>
              <Ionicons name="alert-circle" size={32} color="#DC2626" />
              <Text style={[styles.overlayText, { color: '#FEE2E2' }]}>{error}</Text>
            </View>
          )}

          <View style={styles.hudRow} pointerEvents="none">
            <View style={styles.hudChip}>
              <Text style={styles.hudChipText}>{achievedFps > 0 ? `${achievedFps} Hz` : '-- Hz'}</Text>
            </View>
            <View style={styles.hudChip}>
              <Text style={styles.hudChipText}>Gaze X: {liveGazeX}°</Text>
            </View>
            <View style={styles.hudChip}>
              <Text style={styles.hudChipText}>Pitch: {livePitch}°</Text>
            </View>
            {section === 'test_of_skew' && (
              <View style={styles.hudChip}>
                <Text style={styles.hudChipText}>Covers: {coverCount}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.instruction}>{meta.instruction}</Text>
          <Text style={styles.disclaimer}>
            Decision Support Only — Record exact clinician observations in the form after capture.
          </Text>

          <TouchableOpacity
            style={[styles.recordBtn, isRecording && styles.recordBtnStop]}
            onPress={handleToggleRecord}
            disabled={isLoading || Boolean(error)}
          >
            <Ionicons
              name={isRecording ? 'stop-circle' : 'radio-button-on'}
              size={20}
              color="#FFFFFF"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.recordBtnText}>
              {isRecording ? `Stop & Save Observation (${elapsedSec}s)` : 'Start Camera Observation'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#00796B', flex: 1, marginRight: 8 },
  closeBtn: { padding: 4 },
  lowFpsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#F59E0B',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  lowFpsText: { flex: 1, fontSize: 12, color: '#92400E', fontWeight: '600', lineHeight: 16 },
  viewport: { flex: 1, position: 'relative', backgroundColor: '#000' },
  overlayCenter: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
    padding: 20,
  },
  overlayText: { color: '#FFFFFF', marginTop: 10, fontSize: 14, textAlign: 'center' },
  hudRow: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hudChip: {
    backgroundColor: 'rgba(15,23,42,0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  hudChipText: { color: '#F8FAFC', fontSize: 12, fontWeight: '700' },
  footer: {
    backgroundColor: '#1E293B',
    padding: 16,
    gap: 8,
  },
  instruction: { color: '#E2E8F0', fontSize: 13, lineHeight: 19 },
  disclaimer: { color: '#94A3B8', fontSize: 11, fontStyle: 'italic' },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00796B',
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 4,
  },
  recordBtnStop: { backgroundColor: '#DC2626' },
  recordBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});

export default OcularCameraAssistant;
