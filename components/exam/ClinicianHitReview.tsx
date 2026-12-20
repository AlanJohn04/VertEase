import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HitExamResult, HitImpulseData } from '../../types/clinicalIntake';
import { SaccadeDetector } from '../../services/hit/SaccadeDetector';

interface ClinicianHitReviewProps {
  examResult: HitExamResult;
  onConfirmReview: (updatedExam: HitExamResult) => void;
  onBackToExam: () => void;
}

export const ClinicianHitReview: React.FC<ClinicianHitReviewProps> = ({
  examResult,
  onConfirmReview,
  onBackToExam,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const isDesktop = screenWidth >= 768;

  const [exam, setExam] = useState<HitExamResult>({ ...examResult });
  const [selectedImpulseId, setSelectedImpulseId] = useState<string>(
    examResult.impulses.length > 0 ? examResult.impulses[0].id : ''
  );
  const [selectedFrameIndex, setSelectedFrameIndex] = useState<number>(0);
  const [notes, setNotes] = useState<string>('');

  const currentImpulse =
    exam.impulses.find((i) => i.id === selectedImpulseId) || exam.impulses[0];

  const handleOverride = (
    override: 'Preserved Fixation' | 'No Preserved Fixation / Saccade' | 'Discard Artifact'
  ) => {
    if (!currentImpulse) return;

    const updatedImpulses = exam.impulses.map((imp) => {
      if (imp.id === currentImpulse.id) {
        return {
          ...imp,
          clinicianOverride: override,
          clinicianNotes: notes,
          overrideTimestamp: new Date().toISOString(),
          isValid: override !== 'Discard Artifact',
          hasRefixationSaccade: override === 'No Preserved Fixation / Saccade',
        };
      }
      return imp;
    });

    const recomputedSummary = SaccadeDetector.summarizeExam(
      updatedImpulses,
      exam.achievedFps,
      exam.calibrationBaselineZeroDeg,
      exam.calibratedDistanceCm,
      exam.nystagmusPresent,
      exam.nystagmusDirection,
      exam.skewDeviationPresent
    );

    setExam({
      ...recomputedSummary,
      examId: exam.examId,
      timestamp: exam.timestamp,
    });
  };

  const frames = currentImpulse?.samples || [];
  const activeFrame = frames[selectedFrameIndex] || frames[0];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.containerContent}>
      {/* Low-FPS Safety Guard Banner */}
      {exam.isLowFpsWarning && (
        <View style={styles.lowFpsWarningBox}>
          <Ionicons name="warning" size={22} color="#B45309" style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.lowFpsTitle}>
              Low-FPS Hardware Warning ({exam.achievedFps} Hz)
            </Text>
            <Text style={styles.lowFpsText}>
              Covert saccades (&lt;100 ms) and fine slow-phase nystagmus velocity cannot be reliably
              excluded at &lt; 120–240 fps. Normal test results at low frame rates CANNOT rule out
              peripheral vestibulopathy.
            </Text>
          </View>
        </View>
      )}

      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 240 }}>
          <Text style={styles.title}>Clinician Slow-Motion Review Screen</Text>
          <Text style={styles.subtitle}>
            Review automated refixation saccade detections, frame scrubber traces, and log overrides.
          </Text>
        </View>
        <TouchableOpacity style={styles.backButton} onPress={onBackToExam} activeOpacity={0.8}>
          <Ionicons name="arrow-back" size={18} color="#374151" />
          <Text style={styles.backButtonText}>Re-test</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.mainGrid, !isDesktop && styles.mainGridMobile]}>
        {/* Impulse List Column (Vertical on Desktop, Horizontal Strip on Mobile) */}
        <View style={[styles.impulseListCol, !isDesktop && styles.impulseListColMobile]}>
          <Text style={styles.columnHeader}>
            Segmented Impulses ({exam.impulses.length})
          </Text>
          <ScrollView
            horizontal={!isDesktop}
            showsHorizontalScrollIndicator={false}
            style={!isDesktop ? styles.impulseScrollHorizontal : styles.impulseScroll}
            contentContainerStyle={!isDesktop ? styles.impulseScrollHorizontalContent : undefined}
          >
            {exam.impulses.map((imp, idx) => {
              const isSelected = imp.id === currentImpulse?.id;
              const isLeft = imp.direction === 'left';
              return (
                <TouchableOpacity
                  key={imp.id}
                  style={[
                    styles.impulseCard,
                    !isDesktop && styles.impulseCardMobile,
                    isSelected && styles.impulseCardActive,
                    !imp.isValid && styles.impulseCardInvalid,
                  ]}
                  onPress={() => {
                    setSelectedImpulseId(imp.id);
                    setSelectedFrameIndex(0);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={styles.impulseCardHeader}>
                    <Text style={styles.impulseNumber}>#{idx + 1}</Text>
                    <View
                      style={[
                        styles.directionBadge,
                        { backgroundColor: isLeft ? '#DBEAFE' : '#FEF3C7' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.directionBadgeText,
                          { color: isLeft ? '#1D4ED8' : '#B45309' },
                        ]}
                      >
                        {imp.direction.toUpperCase()} ({imp.plane})
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.impulseStats}>
                    Peak: {imp.peakVelocityDegPerSec}°/s | Amp: {imp.totalExcursionDeg}° | Gain: {imp.vorGain}
                  </Text>

                  {imp.clinicianOverride ? (
                    <Text style={styles.overrideLabel}>
                      Override: {imp.clinicianOverride}
                    </Text>
                  ) : (
                    <Text
                      style={[
                        styles.statusLabel,
                        { color: imp.hasRefixationSaccade ? '#DC2626' : '#059669' },
                      ]}
                    >
                      {imp.hasRefixationSaccade
                        ? 'Saccade Detected (Impaired)'
                        : 'Preserved Fixation (Normal)'}
                    </Text>
                  )}

                  {!imp.isValid && imp.rejectionReason && (
                    <Text style={styles.rejectionText}>✕ {imp.rejectionReason}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Detail Column: Scrubber & Kinematics */}
        {currentImpulse ? (
          <View style={[styles.detailCol, !isDesktop && styles.detailColMobile]}>
            <View style={styles.detailCard}>
              <Text style={styles.detailHeader}>
                Impulse #{exam.impulses.findIndex((i) => i.id === currentImpulse.id) + 1} Kinematics Trace
              </Text>

              {/* Synchronized Trace Metrics Grid (Guaranteed minimum width prevents letter wrapping) */}
              <View style={styles.traceMetricsGrid}>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Peak Velocity</Text>
                  <Text style={styles.metricVal}>{currentImpulse.peakVelocityDegPerSec}°/s</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Total Amplitude</Text>
                  <Text style={styles.metricVal}>{currentImpulse.totalExcursionDeg}°</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>VOR Gain</Text>
                  <Text
                    style={[
                      styles.metricVal,
                      { color: currentImpulse.vorGain < 0.72 ? '#DC2626' : '#059669' },
                    ]}
                  >
                    {currentImpulse.vorGain}
                  </Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Current Frame Time</Text>
                  <Text style={styles.metricVal}>
                    {activeFrame ? `${Math.round(activeFrame.timestampMs - frames[0].timestampMs)} ms` : '0 ms'}
                  </Text>
                </View>
              </View>

              {/* Slow-Motion Scrubber Slider */}
              <View style={styles.scrubberContainer}>
                <Text style={styles.scrubberTitle}>
                  Slow-Motion Scrubber (Frame {selectedFrameIndex + 1} of {Math.max(1, frames.length)})
                </Text>

                <View style={styles.scrubberBar}>
                  {frames.map((f, i) => (
                    <TouchableOpacity
                      key={i}
                      style={[
                        styles.scrubberPip,
                        i === selectedFrameIndex && styles.scrubberPipActive,
                      ]}
                      onPress={() => setSelectedFrameIndex(i)}
                      activeOpacity={0.7}
                    />
                  ))}
                </View>

                {activeFrame && (
                  <View style={styles.frameInstantStats}>
                    <Text style={styles.frameStatText}>
                      Head Yaw: <Text style={{ fontWeight: '700' }}>{activeFrame.headYawDeg.toFixed(1)}°</Text>
                    </Text>
                    <Text style={styles.frameStatText}>
                      Head Vel: <Text style={{ fontWeight: '700' }}>{Math.round(activeFrame.headYawVelocityDegPerSec)}°/s</Text>
                    </Text>
                    <Text style={styles.frameStatText}>
                      Eye Gaze: <Text style={{ fontWeight: '700' }}>{activeFrame.gazeOffsetDeg.toFixed(1)}°</Text>
                    </Text>
                  </View>
                )}
              </View>

              {/* Clinician Override Controls */}
              <View style={styles.overrideSection}>
                <Text style={styles.overrideSectionTitle}>Clinician Override & Audit Log</Text>
                <TextInput
                  style={styles.notesInput}
                  placeholder="Optional clinical notes or rationale for override..."
                  placeholderTextColor="#9CA3AF"
                  value={notes}
                  onChangeText={setNotes}
                />

                <View style={styles.overrideBtnRow}>
                  <TouchableOpacity
                    style={[styles.overrideBtn, { borderColor: '#059669', backgroundColor: '#ECFDF5' }]}
                    onPress={() => handleOverride('Preserved Fixation')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="checkmark-circle" size={16} color="#059669" style={{ marginRight: 4 }} />
                    <Text style={[styles.overrideBtnText, { color: '#059669' }]}>
                      Confirm Preserved Fixation
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.overrideBtn, { borderColor: '#DC2626', backgroundColor: '#FEF2F2' }]}
                    onPress={() => handleOverride('No Preserved Fixation / Saccade')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="alert-circle" size={16} color="#DC2626" style={{ marginRight: 4 }} />
                    <Text style={[styles.overrideBtnText, { color: '#DC2626' }]}>
                      Mark Refixation Saccade
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.overrideBtn, { borderColor: '#6B7280', backgroundColor: '#F3F4F6' }]}
                    onPress={() => handleOverride('Discard Artifact')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="trash" size={16} color="#6B7280" style={{ marginRight: 4 }} />
                    <Text style={[styles.overrideBtnText, { color: '#6B7280' }]}>
                      Discard Artifact
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.noImpulseContainer}>
            <Ionicons name="information-circle-outline" size={32} color="#6B7280" />
            <Text style={styles.noImpulseText}>No impulses selected</Text>
          </View>
        )}
      </View>

      {/* Confirmation Footer */}
      <View style={styles.confirmFooter}>
        <TouchableOpacity style={styles.confirmBtn} onPress={() => onConfirmReview(exam)} activeOpacity={0.8}>
          <Ionicons name="checkmark-done" size={20} color="#fff" style={{ marginRight: 8 }} />
          <Text style={styles.confirmBtnText}>Finalize Review & Generate Classification</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  containerContent: {
    padding: 16,
    paddingBottom: 32,
  },
  lowFpsWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  lowFpsTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 2,
  },
  lowFpsText: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
    gap: 12,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  subtitle: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginLeft: 4,
  },
  mainGrid: {
    flexDirection: 'row',
    gap: 16,
  },
  mainGridMobile: {
    flexDirection: 'column',
    gap: 16,
  },
  impulseListCol: {
    width: 280,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  impulseListColMobile: {
    width: '100%',
  },
  columnHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 8,
  },
  impulseScroll: {
    maxHeight: 480,
  },
  impulseScrollHorizontal: {
    flexGrow: 0,
  },
  impulseScrollHorizontalContent: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 4,
  },
  impulseCard: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    marginBottom: 8,
  },
  impulseCardMobile: {
    width: 220,
    marginBottom: 0,
  },
  impulseCardActive: {
    borderColor: '#00796B',
    backgroundColor: '#F0FDFA',
  },
  impulseCardInvalid: {
    opacity: 0.65,
    borderColor: '#FCA5A5',
  },
  impulseCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  impulseNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2937',
  },
  directionBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  directionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  impulseStats: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 4,
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  overrideLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7C3AED',
  },
  rejectionText: {
    fontSize: 11,
    color: '#DC2626',
    marginTop: 2,
  },
  detailCol: {
    flex: 1,
  },
  detailColMobile: {
    width: '100%',
  },
  detailCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  detailHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  traceMetricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  metricItem: {
    flex: 1,
    minWidth: 130, // Guaranteed minimum width prevents squished single-character wrapping
    backgroundColor: '#F9FAFB',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  metricLabel: {
    fontSize: 11,
    color: '#6B7280',
    marginBottom: 2,
    fontWeight: '600',
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
  },
  scrubberContainer: {
    backgroundColor: '#F9FAFB',
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  scrubberTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  scrubberBar: {
    flexDirection: 'row',
    height: 24,
    alignItems: 'center',
    gap: 2,
  },
  scrubberPip: {
    flex: 1,
    height: 12,
    backgroundColor: '#CBD5E1',
    borderRadius: 2,
  },
  scrubberPipActive: {
    backgroundColor: '#00796B',
    height: 20,
  },
  frameInstantStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexWrap: 'wrap',
    gap: 8,
  },
  frameStatText: {
    fontSize: 12,
    color: '#475569',
  },
  overrideSection: {
    marginTop: 8,
  },
  overrideSectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  notesInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    marginBottom: 10,
    backgroundColor: '#fff',
  },
  overrideBtnRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  overrideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    marginBottom: 4,
  },
  overrideBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noImpulseContainer: {
    flex: 1,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  noImpulseText: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 8,
  },
  confirmFooter: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00796B',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    width: '100%',
  },
  confirmBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
});
