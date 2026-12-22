import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  SafeAreaView,
  Platform,
  TouchableOpacity,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Colors, Shadows, BorderRadius, Typography, Spacing } from "../../constants/theme";
import { HitCameraCaptureModal } from "../../components/exam/HitCameraCaptureModal";
import { ClassificationSummaryModal } from "../../components/exam/ClassificationSummaryModal";
import { HitExamResult, VertigoClassificationResult, ClinicalIntakeRecord, TiTrATEVariables } from "../../types/clinicalIntake";
import { VertigoClassifier } from "../../services/classifier/vertigoClassifier";
import { extractTiTrATEVariables } from "../../utils/intakeAdapter";

export default function Toolkit() {
  const router = useRouter();

  // Standalone vHIT Camera Exam State
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [classificationResult, setClassificationResult] = useState<VertigoClassificationResult | null>(null);

  // Informational Dix-Hallpike Modal State
  const [showDixHallpikeGuide, setShowDixHallpikeGuide] = useState(false);

  const handleStartVHitExam = () => {
    setShowCameraModal(true);
  };

  const handleExamComplete = (result: HitExamResult) => {
    setShowCameraModal(false);

    // Create normalized intake context for standalone decision support
    const intake: ClinicalIntakeRecord = {
      id: "TOOLKIT-STANDALONE-" + Date.now(),
      name: "Toolkit Standalone Patient",
      age: "55",
      sex: "Other",
      comorbidities: [],
      otherComorbidity: "",
      isTrueVertigo: "Yes",
      nonVertigoSymptom: "",
      onset: "Sudden",
      duration: { months: "1" },
      vertigoSensation: "Spinning",
      episodicOrPersistent: "Persistent",
      episodeDuration: {},
      remission: "Partial",
      vertigoProgression: "Static",
      triggers: [],
      headMovementEffect: "Aggravated",
      headInjury: "No",
      recentAirTravelOrDiving: "No",
      earMastoidSurgery: "No",
      previousVertigoDiagnosis: "",
      symptoms: [],
      earSymptoms: [],
      hearingLossSide: "",
      hearingLossOnset: "",
      hearingLossDuration: "",
      hearingLossProgression: "",
      cerebellumSymptoms: [],
      cranialNerveSymptoms: [],
      antiepileptics: [],
      antipsychotics: [],
      ototoxicDrugs: [],
      medicationsTaken: [],
      otherMedications: "",
      treatmentHistory: "",
      additionalInfo: "Evaluated directly via VertEase Toolkit Standalone vHIT Camera Module.",
      cause: "",
      vertigo: "",
    };

    const titrate = extractTiTrATEVariables(intake);
    titrate.timingCategory = "AVS"; // Continuous Acute Vestibular presentation default for standalone vHIT

    const classification = VertigoClassifier.classify(intake, titrate, result);
    setClassificationResult(classification);
    setShowSummaryModal(true);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Clinical Toolkit</Text>
          <Text style={styles.headerSubtitle}>Diagnostic test protocols &amp; vestibular therapies</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Clinical Tests Section */}
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="medkit-outline" size={20} color="#00796B" style={{ marginRight: 6 }} />
          <Text style={styles.sectionTitle}>Clinical Diagnostic Tests</Text>
        </View>

        {/* 1. Dix-Hallpike Card */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.7}
          onPress={() => setShowDixHallpikeGuide(true)}
        >
          <View style={styles.cardIcon}>
            <Ionicons name="body-outline" size={30} color={Colors.primary} />
          </View>
          <View style={styles.cardContent}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>Dix-Hallpike Maneuver</Text>
              <View style={styles.protocolBadge}>
                <Text style={styles.protocolBadgeText}>BPPV Guide</Text>
              </View>
            </View>
            <Text style={styles.cardSubtitle}>
              Gold-standard diagnostic test for posterior semicircular canal canalithiasis
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </TouchableOpacity>

        {/* 2. Head Impulse Test (vHIT) Card - INTERACTIVE CAMERA */}
        <TouchableOpacity
          style={[styles.card, styles.highlightCard]}
          activeOpacity={0.8}
          onPress={handleStartVHitExam}
        >
          <View style={[styles.cardIcon, styles.highlightIcon]}>
            <Ionicons name="videocam" size={30} color="#00796B" />
          </View>
          <View style={styles.cardContent}>
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.cardTitle, { color: "#00796B" }]}>Head Impulse Test (vHIT)</Text>
              <View style={styles.liveTestBadge}>
                <Ionicons name="camera" size={12} color="#fff" style={{ marginRight: 4 }} />
                <Text style={styles.liveTestBadgeText}>Live AI Camera</Text>
              </View>
            </View>
            <Text style={styles.cardSubtitle}>
              Test VOR reflex arch across horizontal canals. Tracks real-time velocity, gaze drift, &amp; overt refixation saccades.
            </Text>
            <View style={styles.cardFooterPill}>
              <Ionicons name="play-circle" size={14} color="#00796B" style={{ marginRight: 4 }} />
              <Text style={styles.cardFooterPillText}>Tap to Launch Camera Exam</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#00796B" />
        </TouchableOpacity>

        {/* Rehabilitation Exercises Section */}
        <View style={[styles.sectionHeaderRow, { marginTop: Spacing.xl }]}>
          <Ionicons name="fitness-outline" size={20} color="#00796B" style={{ marginRight: 6 }} />
          <Text style={styles.sectionTitle}>Vestibular Rehabilitation Therapies</Text>
        </View>

        {/* 3. Epley Maneuver Card */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.7}
          onPress={() => router.push("/(tabs)/Exercises")}
        >
          <View style={styles.cardIcon}>
            <Ionicons name="fitness-outline" size={30} color={Colors.primary} />
          </View>
          <View style={styles.cardContent}>
            <Text style={styles.cardTitle}>Epley Maneuver (Canalith Repositioning)</Text>
            <Text style={styles.cardSubtitle}>Particle repositioning therapy for posterior canal BPPV</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </TouchableOpacity>

        {/* 4. Brandt-Daroff Card */}
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.7}
          onPress={() => router.push("/(tabs)/Exercises")}
        >
          <View style={styles.cardIcon}>
            <Ionicons name="walk-outline" size={30} color={Colors.primary} />
          </View>
          <View style={styles.cardContent}>
            <Text style={styles.cardTitle}>Brandt-Daroff Exercises</Text>
            <Text style={styles.cardSubtitle}>Habituation and adaptation exercises for persistent vertigo</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </ScrollView>

      {/* Standalone Camera Capture Modal */}
      <HitCameraCaptureModal
        visible={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onExamComplete={handleExamComplete}
      />

      {/* Decision Support Summary Modal */}
      {classificationResult && (
        <ClassificationSummaryModal
          visible={showSummaryModal}
          result={classificationResult}
          onClose={() => setShowSummaryModal(false)}
        />
      )}

      {/* Dix-Hallpike Guide Modal */}
      <Modal
        visible={showDixHallpikeGuide}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowDixHallpikeGuide(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons name="body" size={22} color="#00796B" style={{ marginRight: 8 }} />
                <Text style={styles.modalTitle}>Dix-Hallpike Protocol</Text>
              </View>
              <TouchableOpacity onPress={() => setShowDixHallpikeGuide(false)}>
                <Ionicons name="close-circle" size={24} color="#9CA3AF" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 400 }}>
              <Text style={styles.guideStepHeader}>1. Pre-Test Patient Preparation</Text>
              <Text style={styles.guideStepBody}>
                Seat the patient upright on the exam table such that when reclined, their shoulders align with the table edge and their head extends 20° below horizontal.
              </Text>

              <Text style={styles.guideStepHeader}>2. Head Rotation (45°)</Text>
              <Text style={styles.guideStepBody}>
                Rotate the patient's head 45° toward the side being tested (e.g., right side first). Instruct the patient to keep their eyes wide open and focused.
              </Text>

              <Text style={styles.guideStepHeader}>3. Rapid Recline</Text>
              <Text style={styles.guideStepBody}>
                Briskly guide the patient backward into the supine position with head extended 20° hanging off table edge, maintaining the 45° head turn.
              </Text>

              <Text style={styles.guideStepHeader}>4. Observe Ocular Signs (30–60s)</Text>
              <Text style={styles.guideStepBody}>
                • Positive BPPV: Latency (2–5s), followed by burst of torsional upbeating geotropic nystagmus with vertigo lasting &lt; 60 seconds (fatiguing).{"\n"}
                • Central Sign (Caution): Immediate non-fatiguing downbeating nystagmus indicates central cerebellar/brainstem involvement.
              </Text>
            </ScrollView>

            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowDixHallpikeGuide(false)}
            >
              <Text style={styles.modalCloseButtonText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingTop: Platform.OS === "android" ? 40 : 0,
  },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerTitle: {
    ...Typography.title2,
    color: "#00796B",
    fontWeight: "700",
  },
  headerSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  container: {
    padding: Spacing.xl,
    paddingBottom: Spacing.xxxl,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  card: {
    flexDirection: "row",
    backgroundColor: Colors.white,
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.md,
    ...Shadows.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  highlightCard: {
    borderColor: "#00796B",
    backgroundColor: "#F0FDF4",
    borderWidth: 1.5,
  },
  cardIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  highlightIcon: {
    backgroundColor: "#E0F2F1",
  },
  cardContent: {
    flex: 1,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  cardSubtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 16,
  },
  protocolBadge: {
    backgroundColor: "#F3F4F6",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  protocolBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#4B5563",
  },
  liveTestBadge: {
    backgroundColor: "#00796B",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  liveTestBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#fff",
  },
  cardFooterPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 121, 107, 0.12)",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 8,
  },
  cardFooterPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#00796B",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    width: "100%",
    maxWidth: 520,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    paddingBottom: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#00796B",
  },
  guideStepHeader: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1F2937",
    marginTop: 10,
    marginBottom: 2,
  },
  guideStepBody: {
    fontSize: 12,
    color: "#4B5563",
    lineHeight: 18,
  },
  modalCloseButton: {
    backgroundColor: "#00796B",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 16,
  },
  modalCloseButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
});
