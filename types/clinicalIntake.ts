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
}
