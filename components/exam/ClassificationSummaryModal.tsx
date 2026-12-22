import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VertigoClassificationResult } from '../../types/clinicalIntake';

interface ClassificationSummaryModalProps {
  visible: boolean;
  result: VertigoClassificationResult | null;
  onClose: () => void;
  onPrintOrExport?: () => void;
  onVerifyWithCamera?: () => void;
}

export const ClassificationSummaryModal: React.FC<ClassificationSummaryModalProps> = ({
  visible,
  result,
  onClose,
  onPrintOrExport,
  onVerifyWithCamera,
}) => {
  if (!result) return null;

  const isEmergency = result.warningPriority === 'EMERGENCY';
  const isUrgent = result.warningPriority === 'URGENT';

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="analytics" size={22} color="#00796B" style={{ marginRight: 8 }} />
              <Text style={styles.title}>VertEase Decision Support & Classification</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Verification Status Banner (after Stage 2 Otoneurological Exam) */}
            {result.verificationStatus && (
              <View
                style={[
                  styles.verifyBanner,
                  result.verificationStatus === 'OVERRIDDEN_CENTRAL_RED_FLAG'
                    ? styles.verifyBannerOverride
                    : result.verificationStatus === 'CONFIRMED'
                      ? styles.verifyBannerConfirmed
                      : styles.verifyBannerRefined,
                ]}
              >
                <Ionicons
                  name={
                    result.verificationStatus === 'OVERRIDDEN_CENTRAL_RED_FLAG'
                      ? 'alert-circle'
                      : result.verificationStatus === 'CONFIRMED'
                        ? 'shield-checkmark'
                        : 'git-compare'
                  }
                  size={18}
                  color={
                    result.verificationStatus === 'OVERRIDDEN_CENTRAL_RED_FLAG'
                      ? '#991B1B'
                      : result.verificationStatus === 'CONFIRMED'
                        ? '#065F46'
                        : '#1E40AF'
                  }
                  style={{ marginRight: 8 }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.verifyBannerTitle}>
                    {result.verificationStatus === 'OVERRIDDEN_CENTRAL_RED_FLAG'
                      ? 'EXAM OVERRIDE — Central Red Flag Detected'
                      : result.verificationStatus === 'CONFIRMED'
                        ? 'Stage 2 Exam Verified — Result Confirmed'
                        : 'Stage 2 Exam Verified — Diagnosis Refined'}
                  </Text>
                  {result.initialProvisionalTitle && (
                    <Text style={styles.verifyBannerSub}>
                      Stage 1 (Text-Only): {result.initialProvisionalTitle}
                    </Text>
                  )}
                </View>
              </View>
            )}

            {/* Urgent Warning Banner if triggered */}
            {result.isCentralRedFlagTriggered && (
              <View style={styles.emergencyBanner}>
                <Ionicons name="alert-circle" size={28} color="#DC2626" style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.emergencyTitle}>CENTRAL STROKE / EMERGENCY WARNING</Text>
                  <Text style={styles.emergencyText}>
                    Emergency red flags or central HINTS pattern identified (Normal HIT in acute continuous vertigo or central ocular motor signs). Immediate emergency department stroke evaluation recommended.
                  </Text>
                </View>
              </View>
            )}

            {/* Primary Classification Card */}
            <View
              style={[
                styles.classificationCard,
                isEmergency ? styles.cardEmergency : isUrgent ? styles.cardUrgent : styles.cardRoutine,
              ]}
            >
              <Text style={styles.categorySubtype}>{result.summaryTitle}</Text>
              <View style={styles.badgeRow}>
                <View style={[styles.priorityBadge, isEmergency ? styles.bgEmergency : isUrgent ? styles.bgUrgent : styles.bgRoutine]}>
                  <Text style={styles.priorityBadgeText}>{result.warningPriority} PRIORITY</Text>
                </View>
                {result.analysisSource && (
                  <View style={styles.sourceBadge}>
                    <Text style={styles.sourceBadgeText}>
                      {result.analysisSource === 'gemini' ? 'AI (Text Inputs)' : 'TiTrATE Rules'}
                    </Text>
                  </View>
                )}
                <Text style={styles.confidenceText}>
                  Confidence: {Math.round(result.confidenceScore * 100)}%
                </Text>
              </View>
            </View>

            {/* Differential Diagnoses (from Gemini text analysis) */}
            {result.differentialDiagnoses && result.differentialDiagnoses.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Differential Diagnoses</Text>
                {result.differentialDiagnoses.map((diff, idx) => (
                  <View key={idx} style={styles.diffRow}>
                    <View style={styles.diffHeader}>
                      <Text style={styles.diffName}>{idx + 1}. {diff.name}</Text>
                      <Text style={styles.diffProb}>{diff.probability}%</Text>
                    </View>
                    {diff.reason ? (
                      <Text style={styles.diffReason}>{diff.reason}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            {/* TiTrATE Diagnostic Framework Breakdown */}
            {/* <View style={styles.section}>
              <Text style={styles.sectionTitle}>TiTrATE Diagnostic Profile</Text>
              <View style={styles.titrateRow}>
                <Text style={styles.titrateLabel}>Timing:</Text>
                <Text style={styles.titrateVal}>{result.titrateSummary.timing}</Text>
              </View>
              <View style={styles.titrateRow}>
                <Text style={styles.titrateLabel}>Triggers:</Text>
                <Text style={styles.titrateVal}>{result.titrateSummary.triggers}</Text>
              </View>
              <View style={styles.titrateRow}>
                <Text style={styles.titrateLabel}>Targeted Exam:</Text>
                <Text style={styles.titrateVal}>{result.titrateSummary.targetedExam}</Text>
              </View>
            </View> */}

            {/* HINTS Exam Table if available */}
            {result.hintsResultsSummary && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>HINTS to INFARCT Summary</Text>
                <View style={styles.hintsGrid}>
                  <View style={styles.hintCol}>
                    <Text style={styles.hintHeader}>Head Impulse (HI)</Text>
                    <Text style={styles.hintValue}>{result.hintsResultsSummary.headImpulse}</Text>
                  </View>
                  <View style={styles.hintCol}>
                    <Text style={styles.hintHeader}>Nystagmus (N)</Text>
                    <Text style={styles.hintValue}>{result.hintsResultsSummary.nystagmus}</Text>
                  </View>
                  <View style={styles.hintCol}>
                    <Text style={styles.hintHeader}>Test of Skew (TS)</Text>
                    <Text style={styles.hintValue}>{result.hintsResultsSummary.testOfSkew}</Text>
                  </View>
                </View>
                <View style={styles.hintInterpretationBox}>
                  <Text style={styles.hintInterpretationText}>
                    Overall Interpretation: <Text style={{ fontWeight: '700' }}>{result.hintsResultsSummary.interpretation}</Text>
                  </Text>
                </View>
              </View>
            )}

            {/* Clinical Reasoning */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Clinical Evidence & Reasoning</Text>
              {result.clinicalReasoning.map((reason, idx) => (
                <View key={idx} style={styles.reasoningBullet}>
                  <Ionicons name="checkmark-circle-outline" size={16} color="#00796B" style={{ marginRight: 6, marginTop: 2 }} />
                  <Text style={styles.reasoningText}>{reason}</Text>
                </View>
              ))}
            </View>

            {/* Recommended Next Actions */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recommended Next Clinical Actions</Text>
              {result.recommendedActions.map((action, idx) => (
                <View key={idx} style={styles.actionBullet}>
                  <Text style={styles.actionNumber}>{idx + 1}.</Text>
                  <Text style={styles.actionText}>{action}</Text>
                </View>
              ))}
            </View>

            {/* Otoneurological Exam Summary (if Stage 2 completed) */}
            {result.otoneuroSummary && result.otoneuroSummary.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Otoneurological Exam Summary (Sections 1–11)</Text>
                {result.otoneuroSummary.map((line, idx) => (
                  <View key={idx} style={styles.reasoningBullet}>
                    <Ionicons name="medkit-outline" size={14} color="#00796B" style={{ marginRight: 6, marginTop: 2 }} />
                    <Text style={styles.reasoningText}>{line}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Disclaimer */}
            <View style={styles.disclaimerBox}>
              <Ionicons name="information-circle-outline" size={16} color="#6B7280" style={{ marginRight: 6 }} />
              <Text style={styles.disclaimerText}>{result.disclaimer}</Text>
            </View>
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            {/* {onVerifyWithCamera && !result.verificationStatus && (
              <TouchableOpacity
                style={styles.verifyBtn}
                onPress={onVerifyWithCamera}
                activeOpacity={0.85}
              >
                <Ionicons name="videocam" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.verifyBtnText}>Verify with Camera &amp; Exam</Text>
              </TouchableOpacity>
            )} */}
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>Done / Return</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 680,
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#00796B',
  },
  body: {
    marginBottom: 12,
  },
  emergencyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 2,
    borderColor: '#DC2626',
    borderRadius: 10,
    padding: 14,
    marginBottom: 14,
  },
  emergencyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#991B1B',
    marginBottom: 2,
  },
  emergencyText: {
    fontSize: 12,
    color: '#7F1D1D',
    lineHeight: 17,
  },
  classificationCard: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  cardEmergency: {
    backgroundColor: '#FFF1F2',
    borderColor: '#F43F5E',
  },
  cardUrgent: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
  },
  cardRoutine: {
    backgroundColor: '#F0FDF4',
    borderColor: '#10B981',
  },
  categorySubtype: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  sourceBadge: {
    backgroundColor: '#E0F2F1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#00796B',
  },
  diffRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  diffHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  diffName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    marginRight: 8,
  },
  diffProb: {
    fontSize: 13,
    fontWeight: '700',
    color: '#00796B',
  },
  diffReason: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
    lineHeight: 16,
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  bgEmergency: { backgroundColor: '#DC2626' },
  bgUrgent: { backgroundColor: '#D97706' },
  bgRoutine: { backgroundColor: '#059669' },
  priorityBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 0.5,
  },
  confidenceText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  section: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 8,
  },
  titrateRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  titrateLabel: {
    width: 110,
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
  },
  titrateVal: {
    flex: 1,
    fontSize: 13,
    color: '#111827',
  },
  hintsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  hintCol: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  hintHeader: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6B7280',
    marginBottom: 2,
  },
  hintValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1F2937',
  },
  hintInterpretationBox: {
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  hintInterpretationText: {
    fontSize: 13,
    color: '#374151',
  },
  reasoningBullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  reasoningText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: '#374151',
  },
  actionBullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  actionNumber: {
    width: 20,
    fontSize: 13,
    fontWeight: '700',
    color: '#00796B',
  },
  actionText: {
    flex: 1,
    fontSize: 13,
    color: '#1F2937',
  },
  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 11,
    color: '#6B7280',
    lineHeight: 15,
    fontStyle: 'italic',
  },
  verifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1.25,
  },
  verifyBannerConfirmed: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  verifyBannerRefined: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  verifyBannerOverride: {
    backgroundColor: '#FEF2F2',
    borderColor: '#DC2626',
  },
  verifyBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#111827',
  },
  verifyBannerSub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F766E',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  verifyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  closeBtn: {
    backgroundColor: '#00796B',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
});

