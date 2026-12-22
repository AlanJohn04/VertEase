import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoStreamController } from '../../services/camera/VideoStreamController';
import { FaceLandmarkerService } from '../../services/vision/FaceLandmarkerService';
import { ImpulseQualityGate } from '../../services/hit/ImpulseQualityGate';
import { SaccadeDetector } from '../../services/hit/SaccadeDetector';
import { VoiceCoach } from '../../services/audio/VoiceCoach';
import { KinematicFrame, HitImpulseData, HitExamResult } from '../../types/clinicalIntake';
import { ClinicianHitReview } from './ClinicianHitReview';

interface HitCameraCaptureModalProps {
  visible: boolean;
  onClose: () => void;
  onExamComplete: (result: HitExamResult) => void;
}

export type GuidedExamPhase =
  | 'idle'
  | 'center_countdown'
  | 'turn_left'
  | 'return_center'
  | 'turn_right'
  | 'analyzing'
  | 'completed';

export const HitCameraCaptureModal: React.FC<HitCameraCaptureModalProps> = ({
  visible,
  onClose,
  onExamComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamControllerRef = useRef<VideoStreamController>(new VideoStreamController());
  const visionServiceRef = useRef<FaceLandmarkerService>(new FaceLandmarkerService());
  const qualityGateRef = useRef<ImpulseQualityGate>(new ImpulseQualityGate());

  const [isLoading, setIsLoading] = useState(true);
  const [isVisionReady, setIsVisionReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [achievedFps, setAchievedFps] = useState(0);
  const [currentYawVel, setCurrentYawVel] = useState(0);
  const [currentDistanceCm, setCurrentDistanceCm] = useState(38);
  const [isBlinking, setIsBlinking] = useState(false);

  // Guided Exam State Machine
  const [phase, setPhase] = useState<GuidedExamPhase>('idle');
  const phaseRef = useRef<GuidedExamPhase>('idle');
  const [phaseCountdown, setPhaseCountdown] = useState<number>(3);
  const activeFrameBuffer = useRef<KinematicFrame[]>([]);

  // Collected Impulses & Review (with refs to prevent stale React state closures)
  const [leftImpulses, setLeftImpulses] = useState<HitImpulseData[]>([]);
  const [rightImpulses, setRightImpulses] = useState<HitImpulseData[]>([]);
  const leftImpulsesRef = useRef<HitImpulseData[]>([]);
  const rightImpulsesRef = useRef<HitImpulseData[]>([]);
  const [reviewExam, setReviewExam] = useState<HitExamResult | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{ text: string; isValid: boolean } | null>(null);

  const updateLeftImpulses = (updater: (prev: HitImpulseData[]) => HitImpulseData[]) => {
    setLeftImpulses((prev) => {
      const next = updater(prev);
      leftImpulsesRef.current = next;
      return next;
    });
  };

  const updateRightImpulses = (updater: (prev: HitImpulseData[]) => HitImpulseData[]) => {
    setRightImpulses((prev) => {
      const next = updater(prev);
      rightImpulsesRef.current = next;
      return next;
    });
  };

  // Synchronize phase in ref to avoid stale closures in frame listener
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // E2E test hook to inject test impulse fixtures without physical head movement
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).__recordHitImpulse = (impulse: HitImpulseData) => {
        if (impulse.direction === 'left') {
          updateLeftImpulses((prev) => [...prev, impulse]);
        } else {
          updateRightImpulses((prev) => [...prev, impulse]);
        }
        setLastFeedback({
          text: `${impulse.direction.toUpperCase()} Impulse: ${impulse.peakVelocityDegPerSec}°/s | Amp: ${impulse.totalExcursionDeg}° | Gain: ${impulse.vorGain} ${impulse.isValid ? '✓ Valid' : '⚠️ Recorded'}`,
          isValid: impulse.isValid,
        });
      };
    }
    return () => {
      if (typeof window !== 'undefined') {
        delete (window as any).__recordHitImpulse;
      }
    };
  }, []);

  // Main lifecycle: camera stream & vision initialization
  useEffect(() => {
    if (!visible) return;

    let mounted = true;
    let unsubscribeFrames: (() => void) | null = null;
    setIsLoading(true);
    setIsVisionReady(visionServiceRef.current.isInitialized());
    setInitError(null);
    setPhase('idle');
    phaseRef.current = 'idle';
    leftImpulsesRef.current = [];
    rightImpulsesRef.current = [];
    setLeftImpulses([]);
    setRightImpulses([]);
    setReviewExam(null);
    setLastFeedback(null);
    activeFrameBuffer.current = [];

    const setupEngine = async () => {
      if (Platform.OS === 'web') {
        if (videoRef.current) {
          streamControllerRef.current.setVideoElement(videoRef.current);
        }

        streamControllerRef.current
          .startStream('user')
          .then(() => {
            if (mounted) setIsLoading(false);
          })
          .catch((err) => {
            console.warn('Initial camera stream failed:', err);
            if (mounted) {
              setInitError('Camera access required. Please check browser permissions.');
              setIsLoading(false);
            }
          });

        // Listen for frames and process
        unsubscribeFrames = streamControllerRef.current.addFrameListener((video, meta) => {
          if (!mounted) return;
          setAchievedFps(meta.achievedFps);

          if (!visionServiceRef.current.isInitialized()) return;

          const frame = visionServiceRef.current.processVideoFrame(video, meta.now);
          if (!frame) return;

          setCurrentYawVel(Math.round(frame.headYawVelocityDegPerSec));
          setCurrentDistanceCm(Math.round(frame.estimatedDistanceCm));
          setIsBlinking(frame.blinkScore > 0.5);

          // Always buffer frames during active guided movement phases
          const curPhase = phaseRef.current;
          if (curPhase === 'turn_left' || curPhase === 'turn_right') {
            activeFrameBuffer.current.push(frame);
            if (activeFrameBuffer.current.length > 180) {
              activeFrameBuffer.current.shift();
            }

            // Real-time impulse quality gate evaluation
            const segmented = qualityGateRef.current.processFrame(frame);
            if (segmented && segmented.isValid) {
              if (segmented.direction === 'left' && curPhase === 'turn_left') {
                updateLeftImpulses((prev) => [...prev, segmented]);
                setLastFeedback({
                  text: `✓ Left Turn Recorded: ${segmented.peakVelocityDegPerSec}°/s (Gain ${segmented.vorGain})`,
                  isValid: true,
                });
              } else if (segmented.direction === 'right' && curPhase === 'turn_right') {
                updateRightImpulses((prev) => [...prev, segmented]);
                setLastFeedback({
                  text: `✓ Right Turn Recorded: ${segmented.peakVelocityDegPerSec}°/s (Gain ${segmented.vorGain})`,
                  isValid: true,
                });
              }
            }
          }
        });
      }

      // Initialize vision landmarker in parallel
      try {
        await visionServiceRef.current.initialize();
        if (mounted) setIsVisionReady(true);
      } catch (err: any) {
        console.warn('Vision engine background load notice:', err);
      }
    };

    setupEngine();

    return () => {
      mounted = false;
      if (unsubscribeFrames) unsubscribeFrames();
      VoiceCoach.stop();
      streamControllerRef.current.stopStream();
      visionServiceRef.current.reset();
    };
  }, [visible]);

  // GUIDED EXAM STATE MACHINE TIMER
  useEffect(() => {
    if (!visible || phase === 'idle' || phase === 'completed') return;

    let timer: any;

    if (phase === 'center_countdown') {
      if (phaseCountdown > 0) {
        VoiceCoach.playCountdownTone();
        timer = setTimeout(() => {
          setPhaseCountdown((prev) => prev - 1);
        }, 1000);
      } else {
        // Calibration finished -> Calibrate baseline and trigger Left Turn
        visionServiceRef.current.calibrate();
        VoiceCoach.playCompletionChime();
        activeFrameBuffer.current = [];
        setPhase('turn_left');
        setPhaseCountdown(3);
        VoiceCoach.speak('Turn head quickly to the left!');
      }
    } else if (phase === 'turn_left') {
      if (phaseCountdown > 0) {
        timer = setTimeout(() => {
          setPhaseCountdown((prev) => prev - 1);
        }, 1000);
      } else {
        // Left turn window ended -> finalize left impulse if not already caught
        finalizePhaseImpulse('left');
        setPhase('return_center');
        setPhaseCountdown(2);
        VoiceCoach.speak('Good. Return head to the center.');
      }
    } else if (phase === 'return_center') {
      if (phaseCountdown > 0) {
        timer = setTimeout(() => {
          setPhaseCountdown((prev) => prev - 1);
        }, 1000);
      } else {
        // Center pause finished -> trigger Right Turn
        activeFrameBuffer.current = [];
        setPhase('turn_right');
        setPhaseCountdown(3);
        VoiceCoach.speak('Now turn head quickly to the right!');
      }
    } else if (phase === 'turn_right') {
      if (phaseCountdown > 0) {
        timer = setTimeout(() => {
          setPhaseCountdown((prev) => prev - 1);
        }, 1000);
      } else {
        // Right turn window ended -> finalize right impulse
        finalizePhaseImpulse('right');
        setPhase('analyzing');
        setPhaseCountdown(2);
        VoiceCoach.speak('Exam complete. Analyzing your vestibulo-ocular reflex.');
        VoiceCoach.playCompletionChime();
      }
    } else if (phase === 'analyzing') {
      if (phaseCountdown > 0) {
        timer = setTimeout(() => {
          setPhaseCountdown((prev) => prev - 1);
        }, 1000);
      } else {
        // Complete analysis -> transition to Clinician Review Screen and speak response
        completeExamAndReview();
      }
    }

    return () => clearTimeout(timer);
  }, [visible, phase, phaseCountdown]);

  /**
   * Finalizes the impulse recorded during a 3-second active turn window.
   */
  const finalizePhaseImpulse = (direction: 'left' | 'right') => {
    const existing = direction === 'left' ? leftImpulsesRef.current : rightImpulsesRef.current;
    if (existing.some((imp) => imp.isValid)) return; // Already captured valid impulse(s)

    const frames = [...activeFrameBuffer.current];
    if (frames.length >= 3) {
      const velocities = frames.map((f) => Math.abs(f.headYawVelocityDegPerSec));
      const peakVel = velocities.length > 0 ? Math.max(...velocities) : 0;

      const impulse = qualityGateRef.current.evaluateImpulse(
        frames,
        direction,
        'horizontal',
        peakVel
      );

      if (direction === 'left') {
        leftImpulsesRef.current = [impulse];
        setLeftImpulses([impulse]);
      } else {
        rightImpulsesRef.current = [impulse];
        setRightImpulses([impulse]);
      }

      setLastFeedback({
        text: `${impulse.isValid ? '✓' : '⚠️'} ${direction.toUpperCase()} Turn Captured: ${impulse.peakVelocityDegPerSec}°/s (Gain ${impulse.vorGain})`,
        isValid: impulse.isValid,
      });
    }
  };

  /**
   * Completes exam, speaks clinical response, and presents slow-motion review screen.
   */
  const completeExamAndReview = () => {
    setPhase('completed');
    const all = [...leftImpulsesRef.current, ...rightImpulsesRef.current];
    const summary = SaccadeDetector.summarizeExam(all, achievedFps || 30);

    // Provide spoken clinical response
    if (summary.leftCanalStatus === 'normal' && summary.rightCanalStatus === 'normal') {
      VoiceCoach.speak('Analysis complete: Normal bilateral vestibulo-ocular reflex with preserved target fixation.');
    } else if (summary.leftCanalStatus === 'impaired' || summary.rightCanalStatus === 'impaired') {
      VoiceCoach.speak('Analysis complete: Saccadic refixation detected, indicating vestibular deficit.');
    } else {
      VoiceCoach.speak('Analysis complete: Traces recorded, but head turn velocity or amplitude did not meet quality criteria. Please review on screen.');
    }

    setReviewExam(summary);
  };

  /**
   * Starts the step-by-step AI-guided exam.
   */
  const handleStartGuidedExam = () => {
    VoiceCoach.stop();
    leftImpulsesRef.current = [];
    rightImpulsesRef.current = [];
    setLeftImpulses([]);
    setRightImpulses([]);
    setReviewExam(null);
    setLastFeedback(null);
    activeFrameBuffer.current = [];
    setPhase('center_countdown');
    setPhaseCountdown(3);
    VoiceCoach.speak('Look directly at the red dot and hold your head still.');
  };

  const handleFinalConfirm = (finalExam: HitExamResult) => {
    VoiceCoach.stop();
    onExamComplete(finalExam);
    onClose();
  };

  const handleManualReviewNow = () => {
    const all = [...leftImpulsesRef.current, ...rightImpulsesRef.current];
    if (all.length === 0) {
      setLastFeedback({
        text: 'Please tap "Start Guided Exam" or perform a head turn to capture traces first.',
        isValid: false,
      });
      return;
    }
    const summary = SaccadeDetector.summarizeExam(all, achievedFps || 30);
    setReviewExam(summary);
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      {reviewExam ? (
        <ClinicianHitReview
          examResult={reviewExam}
          onConfirmReview={handleFinalConfirm}
          onBackToExam={() => {
            setReviewExam(null);
            setPhase('idle');
          }}
        />
      ) : (
        <View style={styles.container}>
          {/* Header Bar */}
          <View style={styles.topBar}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="videocam" size={20} color="#00796B" style={{ marginRight: 8 }} />
              <Text style={styles.topTitle}>Head Impulse Test (Horizontal vHIT)</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                VoiceCoach.stop();
                onClose();
              }}
              style={styles.closeBtn}
              activeOpacity={0.7}
            >
              <Ionicons name="close-circle" size={26} color="#6B7280" />
            </TouchableOpacity>
          </View>

          {/* Camera Viewport with Reticle & Dynamic Directional Guides */}
          <View style={styles.viewportArea}>
            {Platform.OS === 'web' && (
              <video
                ref={(node) => {
                  videoRef.current = node;
                  if (node) {
                    streamControllerRef.current.setVideoElement(node);
                  }
                }}
                autoPlay
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: 'scaleX(-1)', // Mirror view
                }}
              />
            )}

            {/* Target Fixation Reticle */}
            <View style={styles.reticleOverlay} pointerEvents="none">
              <View
                style={[
                  styles.faceTargetOval,
                  phase === 'turn_left' && styles.faceTargetOvalLeft,
                  phase === 'turn_right' && styles.faceTargetOvalRight,
                ]}
              />
              <View style={styles.centralRedDot} />
              <Text style={styles.reticlePrompt}>LOCK EYES ON RED DOT</Text>
            </View>

            {/* Live Kinematic HUD */}
            <View style={styles.hudOverlay} pointerEvents="none">
              <View style={styles.hudBadge}>
                <Text style={styles.hudText}>{achievedFps > 0 ? `${achievedFps.toFixed(0)} FPS` : '30 FPS'}</Text>
              </View>

              <View style={[styles.hudBadge, isVisionReady ? styles.hudBadgeActive : styles.hudBadgeWarm]}>
                <Text style={styles.hudText}>{isVisionReady ? 'Vision Active' : 'Connecting Vision...'}</Text>
              </View>

              <View
                style={[
                  styles.hudBadge,
                  Math.abs(currentYawVel) >= 120 ? styles.hudBadgeActive : styles.hudBadgeNeutral,
                ]}
              >
                <Text style={styles.hudText}>{currentYawVel}°/s</Text>
              </View>

              <View
                style={[
                  styles.hudBadge,
                  currentDistanceCm >= 25 && currentDistanceCm <= 50
                    ? styles.hudBadgeActive
                    : styles.hudBadgeWarn,
                ]}
              >
                <Text style={styles.hudText}>{currentDistanceCm} cm</Text>
              </View>

              {isBlinking && (
                <View style={[styles.hudBadge, styles.hudBadgeWarn]}>
                  <Text style={styles.hudText}>Blink</Text>
                </View>
              )}
            </View>

            {/* 1. IDLE OVERLAY: Call-to-action to Start Guided Exam */}
            {phase === 'idle' && !isLoading && (
              <View style={styles.instructionCardOverlay}>
                <View style={styles.instructionCard}>
                  <Ionicons name="sparkles" size={28} color="#00796B" style={{ marginBottom: 6 }} />
                  <Text style={styles.instructionTitle}>Ready for Head Impulse Test</Text>
                  <Text style={styles.instructionDesc}>
                    Keep your eyes locked on the central red dot. VertEase will guide you through 1 left turn and 1 right turn, measure your reflex, speak the response, and show your clinical results.
                  </Text>
                  <TouchableOpacity
                    style={styles.startGuidedBtn}
                    onPress={handleStartGuidedExam}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="play" size={18} color="#fff" style={{ marginRight: 6 }} />
                    <Text style={styles.startGuidedBtnText}>Start Guided Exam Now 🚀</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* 2. PHASE 1: Center Calibration Countdown */}
            {phase === 'center_countdown' && (
              <View style={styles.guidedActionBanner}>
                <Text style={styles.countdownNumber}>{phaseCountdown}</Text>
                <Text style={styles.guidedActionTitle}>LOCK EYES ON RED DOT</Text>
                <Text style={styles.guidedActionSub}>Sit upright and keep your head steady</Text>
              </View>
            )}

            {/* 3. PHASE 2: Left Turn Guided Instruction */}
            {phase === 'turn_left' && (
              <View style={[styles.guidedActionBanner, styles.guidedActionBannerLeft]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="arrow-back-circle" size={32} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.guidedActionTitleLarge}>TURN HEAD LEFT NOW!</Text>
                </View>
                <Text style={styles.guidedActionSub}>Brisk 5–15° turn while looking at red dot ({phaseCountdown}s)</Text>
              </View>
            )}

            {/* 4. PHASE 3: Return to Center */}
            {phase === 'return_center' && (
              <View style={styles.guidedActionBanner}>
                <Ionicons name="radio-button-on" size={28} color="#34D399" style={{ marginBottom: 4 }} />
                <Text style={styles.guidedActionTitle}>RETURN HEAD TO CENTER</Text>
                <Text style={styles.guidedActionSub}>Focus on the red dot ({phaseCountdown}s)</Text>
              </View>
            )}

            {/* 5. PHASE 4: Right Turn Guided Instruction */}
            {phase === 'turn_right' && (
              <View style={[styles.guidedActionBanner, styles.guidedActionBannerRight]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={styles.guidedActionTitleLarge}>TURN HEAD RIGHT NOW!</Text>
                  <Ionicons name="arrow-forward-circle" size={32} color="#fff" style={{ marginLeft: 8 }} />
                </View>
                <Text style={styles.guidedActionSub}>Brisk 5–15° turn while looking at red dot ({phaseCountdown}s)</Text>
              </View>
            )}

            {/* 6. PHASE 5: Analyzing State */}
            {phase === 'analyzing' && (
              <View style={styles.analyzingOverlay}>
                <ActivityIndicator size="large" color="#2DD4BF" style={{ marginBottom: 12 }} />
                <Text style={styles.analyzingTitle}>Analyzing Vestibulo-Ocular Reflex...</Text>
                <Text style={styles.analyzingSub}>Calculating VOR gain, latency, and refixation saccades...</Text>
              </View>
            )}

            {/* Live Impulse Feedback Banner */}
            {lastFeedback && phase !== 'analyzing' && (
              <View
                style={[
                  styles.feedbackBanner,
                  lastFeedback.isValid ? styles.feedbackBannerValid : styles.feedbackBannerReject,
                ]}
              >
                <Ionicons
                  name={lastFeedback.isValid ? 'checkmark-circle' : 'alert-circle'}
                  size={16}
                  color="#fff"
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.feedbackBannerText}>{lastFeedback.text}</Text>
              </View>
            )}

            {isLoading && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color="#00796B" />
                <Text style={styles.loadingText}>Connecting Camera...</Text>
              </View>
            )}

            {initError && (
              <View style={styles.errorOverlay}>
                <Ionicons name="alert-circle" size={32} color="#DC2626" />
                <Text style={styles.errorTitle}>Camera Connection Error</Text>
                <Text style={styles.errorText}>{initError}</Text>
              </View>
            )}
          </View>

          {/* Bottom Impulse Gating & Counters */}
          <View style={styles.bottomDashboard}>
            <View style={styles.countersRow}>
              {/* Left Canals */}
              <View style={styles.counterBox}>
                <Text style={styles.counterTitle}>Left Horizontal</Text>
                <Text style={styles.counterNumber}>
                  {leftImpulses.length} / 1
                </Text>
                <Text style={styles.counterSub}>Recorded</Text>
              </View>

              {/* Status & Instructions */}
              <View style={styles.guideBox}>
                <Text style={styles.guideStepTitle}>
                  {phase === 'idle'
                    ? '1. Tap "Start Guided Exam"'
                    : phase === 'center_countdown'
                    ? 'Lock eyes on central red dot'
                    : phase === 'turn_left'
                    ? 'Turn head briskly LEFT'
                    : phase === 'return_center'
                    ? 'Return to center'
                    : phase === 'turn_right'
                    ? 'Turn head briskly RIGHT'
                    : 'Analyzing results...'}
                </Text>
                <Text style={styles.guideStepSub}>
                  {phase === 'idle'
                    ? 'VertEase will voice-coach each head turn and generate truthful clinical results.'
                    : 'Keep eyes fixated on the red dot while rotating your head.'}
                </Text>
              </View>

              {/* Right Canals */}
              <View style={styles.counterBox}>
                <Text style={styles.counterTitle}>Right Horizontal</Text>
                <Text style={styles.counterNumber}>
                  {rightImpulses.length} / 1
                </Text>
                <Text style={styles.counterSub}>Recorded</Text>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={styles.actionRow}>
              {phase === 'idle' ? (
                <TouchableOpacity
                  style={styles.finishButton}
                  onPress={handleStartGuidedExam}
                  activeOpacity={0.8}
                >
                  <Ionicons name="play-circle" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.finishButtonText}>
                    {leftImpulses.length + rightImpulses.length > 0
                      ? 'Re-Run Guided Exam 🚀'
                      : 'Start AI-Guided Exam 🚀'}
                  </Text>
                </TouchableOpacity>
              ) : phase === 'analyzing' ? (
                <View style={[styles.finishButton, styles.finishButtonIdle]}>
                  <ActivityIndicator size="small" color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.finishButtonText}>Analyzing Traces...</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.finishButton, styles.finishButtonIdle]}
                  onPress={completeExamAndReview}
                  activeOpacity={0.8}
                >
                  <Ionicons name="checkmark-circle" size={18} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.finishButtonText}>Complete &amp; View Results Now</Text>
                </TouchableOpacity>
              )}

              {leftImpulses.length + rightImpulses.length > 0 && phase === 'idle' && (
                <TouchableOpacity
                  style={[styles.finishButton, { marginTop: 8, backgroundColor: '#059669' }]}
                  onPress={handleManualReviewNow}
                  activeOpacity={0.8}
                >
                  <Ionicons name="analytics" size={18} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={styles.finishButtonText}>View Captured Results ({leftImpulses.length + rightImpulses.length})</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111827',
  },
  topBar: {
    height: 50,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  closeBtn: {
    padding: 4,
  },
  viewportArea: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceTargetOval: {
    width: 220,
    height: 290,
    borderRadius: 145,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    borderStyle: 'dashed',
  },
  faceTargetOvalLeft: {
    borderColor: '#3B82F6',
    borderWidth: 3,
  },
  faceTargetOvalRight: {
    borderColor: '#F59E0B',
    borderWidth: 3,
  },
  centralRedDot: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  reticlePrompt: {
    position: 'absolute',
    bottom: 50,
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  hudOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    zIndex: 10,
  },
  hudBadge: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  hudBadgeActive: {
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
  },
  hudBadgeWarm: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
  },
  hudBadgeNeutral: {
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  hudBadgeWarn: {
    borderColor: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.25)',
  },
  hudText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  instructionCardOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 15,
  },
  instructionCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    maxWidth: 420,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  instructionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 6,
    textAlign: 'center',
  },
  instructionDesc: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 16,
  },
  startGuidedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00796B',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    width: '100%',
    justifyContent: 'center',
  },
  startGuidedBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  guidedActionBanner: {
    position: 'absolute',
    top: 55,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 121, 107, 0.95)',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    zIndex: 25,
    maxWidth: '92%',
  },
  guidedActionBannerLeft: {
    backgroundColor: 'rgba(29, 78, 216, 0.95)', // Blue for left
  },
  guidedActionBannerRight: {
    backgroundColor: 'rgba(180, 83, 9, 0.95)', // Amber for right
  },
  countdownNumber: {
    fontSize: 32,
    fontWeight: '900',
    color: '#fff',
    marginBottom: 2,
  },
  guidedActionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  guidedActionTitleLarge: {
    fontSize: 17,
    fontWeight: '900',
    color: '#fff',
    textAlign: 'center',
    letterSpacing: 0.8,
  },
  guidedActionSub: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
    textAlign: 'center',
  },
  analyzingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(17, 24, 39, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 30,
  },
  analyzingTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  analyzingSub: {
    color: '#9CA3AF',
    fontSize: 13,
    textAlign: 'center',
  },
  feedbackBanner: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    zIndex: 20,
    maxWidth: '90%',
  },
  feedbackBannerValid: {
    backgroundColor: 'rgba(5, 150, 105, 0.95)',
  },
  feedbackBannerReject: {
    backgroundColor: 'rgba(220, 38, 38, 0.95)',
  },
  feedbackBannerText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 14,
    marginTop: 12,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  errorText: {
    color: '#F87171',
    fontSize: 13,
    textAlign: 'center',
  },
  bottomDashboard: {
    backgroundColor: '#1F2937',
    padding: 16,
  },
  countersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  counterBox: {
    width: 100,
    backgroundColor: '#374151',
    padding: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  counterTitle: {
    color: '#9CA3AF',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 2,
  },
  counterNumber: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
  },
  counterSub: {
    color: '#9CA3AF',
    fontSize: 10,
  },
  guideBox: {
    flex: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  guideStepTitle: {
    color: '#F3F4F6',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 2,
  },
  guideStepSub: {
    color: '#9CA3AF',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 14,
  },
  actionRow: {
    alignItems: 'center',
  },
  finishButton: {
    backgroundColor: '#00796B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    width: '100%',
  },
  finishButtonIdle: {
    backgroundColor: '#374151',
    borderWidth: 1,
    borderColor: '#4B5563',
  },
  finishButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
});
