/**
 * Clinical Intake & Vestibular Screening Types
 * VertEase Platform
 */

export type CanalSide = 'left' | 'right';
export type CanalPlane = 'horizontal' | 'ralp' | 'larp';

export interface DurationRecord {
  minutes?: string;
  hours?: string;
  days?: string;
  months?: string;
  years?: string;
}

export interface EpisodeDurationRecord {
  seconds?: string;
  minutes?: string;
  hours?: string;
  days?: string;
}

/**
 * Normalized 16-Step Clinical Intake Record
 * Mapped directly from app/AddPatient.tsx
 */
export interface ClinicalIntakeRecord {
  id: string;
  name: string;
  email?: string;
  patientId?: string;
  age: string;
  sex: 'Male' | 'Female' | 'Other' | '';
  comorbidities: string[];
  otherComorbidity: string;
  isTrueVertigo: 'Yes' | 'No' | '';
  nonVertigoSymptom: 'Lightheadedness' | 'Imbalance' | '';
  onset: 'Sudden' | 'Gradual' | '';
  duration: DurationRecord;
  vertigoSensation: 'Spinning' | 'BackAndForth' | '';
  episodicOrPersistent: 'Episodic' | 'Persistent' | '';
  episodeDuration: EpisodeDurationRecord;
  remission: 'Partial' | 'Complete' | '';
  vertigoProgression: 'Worsening' | 'Static' | 'Improving' | '';
  triggers: string[];
  headMovementEffect: 'Triggered' | 'Aggravated' | '';
  headInjury: 'Yes' | 'No' | '';
  recentAirTravelOrDiving: 'Yes' | 'No' | '';
  earMastoidSurgery: 'Yes' | 'No' | '';
  previousVertigoDiagnosis: 'Yes' | 'No' | '';
  previousVertigoDiagnosisDetails?: string;
  symptoms: string[];
  earSymptoms: string[];
  hearingLossSide: 'UnilateralRight' | 'UnilateralLeft' | 'Bilateral' | '';
  hearingLossOnset: 'Sudden' | 'Insidious' | '';
  hearingLossDuration: 'Preexisting' | 'WithOrFollowing' | 'Complete' | 'Fluctuating' | '';
  hearingLossProgression: 'NonProgressive' | 'Progressive' | '';
  cerebellumSymptoms: string[];
  cranialNerveSymptoms: string[];
  antiepileptics: string[];
  antipsychotics: string[];
  ototoxicDrugs: string[];
  medicationsTaken: string[];
  otherMedications: string;
  hasTreatmentHistory?: 'Yes' | 'No' | '';
  treatmentHistory: string;
  hasAdditionalInfo?: 'Yes' | 'No' | '';
  additionalInfo: string;
  cause?: string;
  vertigo?: string;
}

/**
 * TiTrATE Triage & Vascular Supplement Variables
 */
export interface TiTrATEVariables {
  // Timing
  timingCategory: 'AVS' | 'EVS_triggered' | 'EVS_spontaneous' | 'CVS' | 'unclear';
  continuousMoreThan24h: boolean;
  briefTransientUnder1Min: boolean;

  // Dangerous Ds & Emergency Red Flags
  diplopia: boolean;
  dysarthria: boolean;
  dysphagia: boolean;
  dysphonia: boolean;
  dysmetria: boolean;
  inabilityToStandWalkUnassisted: boolean; // Grade 3 truncal ataxia
  suddenSeverePosteriorNeckPain: boolean; // Cervical artery dissection
  alteredMentalStatus: boolean;
  syncopeOrNearSyncope: boolean;

  // Cerebrovascular & Migraine Modifiers (ABCD2)
  age60OrOlder: boolean;
  hypertension: boolean;
  diabetes: boolean;
  priorStrokeOrTia: boolean;
  anticoagulantTherapy: boolean;
  personalMigraineHistory: boolean;
  visualAuraPresent: boolean;

  // Triggers
  positionalRollingInBed: boolean;
  positionalLyingDownOrLookingUp: boolean;
  orthostaticTrigger: boolean;
  spontaneousNoTrigger: boolean;
  valsalvaOrSoundTrigger: boolean;

  // Otology
  acuteUnilateralHearingLoss: boolean;
  fluctuatingHearingLoss: boolean;
  tinnitusOrAuralFullness: boolean;
}

/**
 * Kinematic Impulse Sample Frame
 */
export interface KinematicFrame {
  timestampMs: number;
  headYawDeg: number;
  headPitchDeg: number;
  headRollDeg: number;
  headYawVelocityDegPerSec: number;
  gazeOffsetDeg: number;
  gazeVelocityDegPerSec: number;
  irisDiameterPx: number;
  estimatedDistanceCm: number;
  blinkScore: number;
  isCovered: boolean;
  landmarkConfidence: number;
}

/**
 * Single Segmented Head Impulse
 */
export interface HitImpulseData {
  id: string;
  plane: CanalPlane;
  direction: CanalSide; // 'left' | 'right'
  peakVelocityDegPerSec: number;
  totalExcursionDeg: number;
  isValid: boolean;
  rejectionReason?: string;
  vorGain: number; // Eye velocity / Head velocity (ideal ~ 1.0)
  hasRefixationSaccade: boolean;
  saccadeLatencyMs?: number;
  saccadePeakVelocity?: number;
  isCovertSaccade?: boolean;
  clinicianOverride?: 'Preserved Fixation' | 'No Preserved Fixation / Saccade' | 'Discard Artifact';
  clinicianNotes?: string;
  overrideTimestamp?: string;
  samples: KinematicFrame[];
}

/**
 * Complete HIT Exam Summary
 */
export interface HitExamResult {
  examId: string;
  timestamp: string;
  achievedFps: number;
  isLowFpsWarning: boolean; // True if < 120 Hz
  calibrationBaselineZeroDeg: number;
  calibratedDistanceCm: number;
  impulses: HitImpulseData[];
  leftCanalStatus: 'normal' | 'impaired' | 'insufficient_data';
  rightCanalStatus: 'normal' | 'impaired' | 'insufficient_data';
  overallVorGainLeft: number;
  overallVorGainRight: number;
  nystagmusPresent: boolean;
  nystagmusDirection?: 'left_beating' | 'right_beating' | 'vertical' | 'direction_changing';
  skewDeviationPresent?: boolean;
}

/**
 * Vertigo Subtype Classification Output
 */
export type VertigoSubtype =
  | 'URGENT_CENTRAL_STROKE'
  | 'ACUTE_PERIPHERAL_NEURITIS'
  | 'ACUTE_PERIPHERAL_LABYRINTHITIS'
  | 'BPPV_CANALITHIASIS'
  | 'MENIERES_DISEASE'
  | 'VESTIBULAR_MIGRAINE'
  | 'NON_VESTIBULAR_PRESYNCOPE'
  | 'INCONCLUSIVE_FURTHER_WORKUP';

export type WarningPriority = 'EMERGENCY' | 'URGENT' | 'ROUTINE' | 'ADVISORY';

export interface VertigoClassificationResult {
  primarySubtype: VertigoSubtype;
  confidenceScore: number; // 0.0 - 1.0
  warningPriority: WarningPriority;
  isCentralRedFlagTriggered: boolean;
  summaryTitle: string;
  clinicalReasoning: string[];
  titrateSummary: {
    timing: string;
    triggers: string;
    targetedExam: string;
  };
  hintsResultsSummary?: {
    headImpulse: string;
    nystagmus: string;
    testOfSkew: string;
    interpretation: string;
  };
  recommendedActions: string[];
  disclaimer: string;
  generatedAt: string;
  analysisSource?: 'gemini' | 'rule_engine';
  differentialDiagnoses?: { name: string; probability: number; reason?: string }[];
  verificationStatus?: 'CONFIRMED' | 'REFINED' | 'OVERRIDDEN_CENTRAL_RED_FLAG';
  initialProvisionalTitle?: string;
  otoneuroSummary?: string[];
}

/**
 * Otoneurological Examination Record — Sections 1 to 11
 * Mapped verbatim from `Otoneurological examination input.xlsx`
 */
export interface OcularCameraObservation {
  section: 'spontaneous_nystagmus' | 'gaze_evoked_nystagmus' | 'test_of_skew';
  capturedAt: string;
  durationSec: number;
  achievedFps: number;
  isLowFpsWarning: boolean;
  sampleCount: number;
  horizontalGazeRangeDeg: number;
  verticalGazeRangeDeg: number;
  rapidGazeTransitions: number;
  coverEventsDetected: number;
  meanHorizontalDriftDegPerSec: number;
  meanVerticalDriftDegPerSec: number;
  note: string;
}

export interface OtoneurologicalExamRecord {
  examTimestamp: string;

  // Section 1 — Spontaneous Nystagmus
  q1_1_spontaneousPresent: 'Yes' | 'No' | '';
  q1_2_fastPhaseDirection:
    | 'Right'
    | 'Left'
    | 'Bidirectional'
    | 'Direction-changing'
    | 'Upbeat (vertical)'
    | 'Downbeat (vertical)'
    | 'Torsional'
    | '';
  q1_3_fixationSuppressed:
    | 'Yes — suppressed (peripheral sign)'
    | 'No — persists with fixation (central)'
    | 'Partially suppressed'
    | '';

  // Section 2 — Gaze-Evoked Nystagmus (GEN)
  q2_1_genPresent: 'Yes' | 'No' | '';
  q2_2_gazeDirections: string[]; // Right gaze, Left gaze, Upward gaze, Downward gaze, Bilateral (both horizontal)
  q2_3_dissociatedNystagmus: 'Yes' | 'No' | '';
  q2_4_reboundNystagmus: 'Yes' | 'No' | '';

  // Section 3 — Head Impulse Test (HIT)
  q3_1_hitResult: 'Normal' | 'Abnormal' | '';
  q3_2_saccadeSide: 'Right' | 'Left' | 'Both sides' | '';
  q3_cameraHitSource?: 'camera_ai' | 'clinician_manual' | 'camera_plus_override';
  q3_overrideNote?: string;
  q3_overrideTimestamp?: string;

  // Section 4 — Test of Skew
  q4_1_skewPresent: 'Yes' | 'No' | '';
  q4_2_higherEye: 'Right eye higher' | 'Left eye higher' | '';

  // Section 5 — Dix-Hallpike Manoeuvre
  q5_1_dixHallpikePerformed: 'Yes' | 'No' | '';
  q5_2_dixHallpikeResult:
    | 'Negative bilaterally'
    | 'Positive — Right ear down'
    | 'Positive — Left ear down'
    | 'Positive — bilateral'
    | '';
  q5_3_nystagmusCharacter: string[]; // Torsional-vertical..., Purely vertical..., Purely horizontal
  q5_3_latency: 'Present' | 'Absent' | '';
  q5_3_fatigable: 'Present' | 'Absent' | '';

  // Section 6 — Supine Roll Test
  q6_1_supineRollPerformed: 'Yes' | 'Not performed' | '';
  q6_2_supineRollResult:
    | 'Negative bilaterally'
    | 'Positive — Geotropic (nystagmus toward ground)'
    | 'Positive — Ageotropic (nystagmus toward ceiling)'
    | '';
  q6_3_moreIntenseSide: 'Right' | 'Left' | 'Equal both sides' | '';

  // Section 7 — Fistula Test
  q7_1_fistulaPerformed: 'Yes' | 'Not performed' | '';
  q7_2_fistulaResult:
    | 'Negative'
    | 'Positive — vertigo triggered'
    | 'Positive — nystagmus triggered'
    | '';
  q7_3_fistulaNystagmusDirection: 'Vertical-torsional' | 'Horizontal' | 'Mixed' | '';

  // Section 8 — Romberg Test
  q8_1_rombergResult:
    | 'Normal (stable eyes open and closed)'
    | 'Abnormal eyes closed only (worsens with eye closure)'
    | 'Abnormal eyes open and closed'
    | '';
  q8_2_swayDirection:
    | 'Ipsilateral (toward affected side)'
    | 'Contralateral'
    | 'Forward / backward'
    | 'Variable'
    | '';
  q8_3_distractionEffect:
    | 'Improves with distraction'
    | 'No change'
    | 'Worsens with distraction'
    | 'Not tested'
    | '';

  // Section 9 — Unterberger-Fukuda Stepping Test
  q9_1_unterbergerResult:
    | 'Normal (< 30° rotation)'
    | 'Abnormal — rotated > 30°'
    | 'Not performed'
    | '';
  q9_2_rotationDirection: 'Right' | 'Left' | '';

  // Section 10 — Cerebellar Function Tests
  q10_cerebellarResult: 'Normal' | 'Abnormal Left' | 'Abnormal Right' | 'Not tested' | '';

  // Section 11 — Cranial Nerve Examination
  cn2: 'Normal' | 'Abnormal' | '';
  cn3_4_6: 'Normal' | 'Abnormal' | '';
  cn5: 'Normal' | 'Abnormal' | '';
  cn7: 'Normal' | 'Abnormal' | '';
  cn8: 'Normal' | 'Abnormal' | '';
  cn9_10: 'Normal' | 'Abnormal' | '';

  // Optional raw Camera AI prototype observations (Sections 1, 2, 3, 4)
  cameraObservations?: OcularCameraObservation[];
  cameraHitResult?: HitExamResult;
}
