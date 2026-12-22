import { API_BASE_URL } from '@/api/config';
import { normalizePatientToMLAnswers } from './mlSchemaMapper';
import { adaptFormDataToClinicalIntake, extractTiTrATEVariables } from './intakeAdapter';
import { VertigoClassifier } from '../services/classifier/vertigoClassifier';
import { VertigoClassificationResult } from '../types/clinicalIntake';

export interface DifferentialDiagnosisItem {
  name: string;
  probability: number;
}

export interface MLPredictionResult {
  task1: {
    diagnosis: number; // 1 = Peripheral/Otoneurologic Vertigo, 0 = Non-Peripheral / Central
    confidence: number;
    label: string;
    description: string;
  };
  task2?: {
    diagnosis: number;
    confidence: number;
    label: string;
    description: string;
  };
  finalDiagnosis: string;
  primaryCategory: string;
  confidencePercent: number;
  topDiagnoses?: DifferentialDiagnosisItem[];
  safetyClassification?: VertigoClassificationResult;
  isCentralRedFlagTriggered?: boolean;
  hasInsufficientData?: boolean;
  disclaimer: string;
}

const DECISION_SUPPORT_DISCLAIMER =
  'Decision Support Only — This tool is intended for clinician assistance and does not replace comprehensive medical judgment or neuro-otologic consultation.';

interface DiagnosisMetadata {
  category: string;
  isPeripheral: boolean;
  description: string;
}

const DIAGNOSIS_CATALOG: Record<string, DiagnosisMetadata> = {
  BPPV: {
    category: 'Peripheral Vestibular',
    isPeripheral: true,
    description:
      'Brief, position-triggered spinning vertigo episodes consistent with Benign Paroxysmal Positional Vertigo (canalithiasis). Confirm with Dix-Hallpike / Supine Roll.',
  },
  'Recurrent BPPV': {
    category: 'Peripheral Vestibular',
    isPeripheral: true,
    description:
      'Long-standing recurrent positional spinning episodes triggered by head movement changes with complete interictal remission.',
  },
  'Vestibular Neuritis': {
    category: 'Acute Peripheral Vestibulopathy',
    isPeripheral: true,
    description:
      'Acute continuous spinning vertigo without hearing loss, typically aggravated by head movement. Correlate with HINTS (abnormal unilateral HIT, unidirectional nystagmus).',
  },
  'Pseudo Vestibular Neuritis': {
    category: 'Central / Cerebellar Vascular',
    isPeripheral: false,
    description:
      'Central posterior circulation mimic presenting with acute vertigo plus cerebellar/cranial nerve findings or normal HIT. Urgent MRI/stroke evaluation indicated.',
  },
  'Acute  Labyrinthitis Left': {
    category: 'Acute Peripheral Vestibulopathy',
    isPeripheral: true,
    description:
      'Acute continuous vertigo paired with left-sided sensorineural hearing loss/tinnitus (left labyrinthitis pattern). Rule out central AICA ischemia via HINTS.',
  },
  'Acute  Labyrinthitis Right': {
    category: 'Acute Peripheral Vestibulopathy',
    isPeripheral: true,
    description:
      'Acute continuous vertigo paired with right-sided sensorineural hearing loss/tinnitus (right labyrinthitis pattern). Rule out central AICA ischemia via HINTS.',
  },
  'Menieres disease Left': {
    category: 'Peripheral Cochleovestibular',
    isPeripheral: true,
    description:
      "Recurrent episodic vertigo (minutes to hours) with fluctuating left-sided hearing loss, tinnitus, and aural fullness (Meniere's pattern).",
  },
  'Menieres disease Right': {
    category: 'Peripheral Cochleovestibular',
    isPeripheral: true,
    description:
      "Recurrent episodic vertigo (minutes to hours) with fluctuating right-sided hearing loss, tinnitus, and aural fullness (Meniere's pattern).",
  },
  'Persistent Postural Perceptual Dizziness (PPPD)': {
    category: 'Chronic Functional Vestibular',
    isPeripheral: false,
    description:
      'Chronic persistent unsteadiness or rocking worsened by visual stimuli, upright posture, or motion/anxiety.',
  },
  'Ototoxicity Left': {
    category: 'Pharmacologic / Ototoxic',
    isPeripheral: true,
    description:
      'Vestibular and cochlear dysfunction asymmetrical to the left following exposure to ototoxic agents.',
  },
  'Ototoxicity Right': {
    category: 'Pharmacologic / Ototoxic',
    isPeripheral: true,
    description:
      'Vestibular and cochlear dysfunction asymmetrical to the right following exposure to ototoxic agents.',
  },
  'Bilateral Ototoxicity': {
    category: 'Pharmacologic / Ototoxic',
    isPeripheral: true,
    description:
      'Symmetric bilateral vestibulocochlear impairment and oscillopsia/unsteadiness linked to systemic ototoxic medication exposure.',
  },
  'Vestibular migraine': {
    category: 'Central-Peripheral Episodic (Migraine)',
    isPeripheral: true,
    description:
      'Recurrent episodic vertigo or dizziness accompanied by headache, photophobia/phonophobia, or personal migraine history.',
  },
  'Sup SCC Dehiscence synd (SCDS)': {
    category: 'Third-Window Syndrome',
    isPeripheral: true,
    description:
      'Pressure- or sound-induced vertigo (Tullio phenomenon / Valsalva trigger) with autophony or conductive/mixed ear symptoms.',
  },
  'Alternobaric vertigo': {
    category: 'Barotrauma / Middle-Ear Pressure',
    isPeripheral: true,
    description:
      'Transient vertigo precipitated during ascent or descent in air travel or diving due to asymmetric middle-ear pressure equalization.',
  },
  'Vestibular paroxysmia': {
    category: 'Neurovascular Compression',
    isPeripheral: true,
    description:
      'Brief, frequent spontaneous vertigo attacks typically lasting seconds to < 1 minute.',
  },
  'Central causes': {
    category: 'Central / Neurological',
    isPeripheral: false,
    description:
      'Presentation exhibits central neurological, cerebellar, or brainstem features requiring neuroimaging and specialist neurology workup.',
  },
  'Perilymph Fistula': {
    category: 'Third-Window / Traumatic',
    isPeripheral: true,
    description:
      'Pressure-triggered vertigo or fluctuating hearing symptoms following head trauma, barotrauma, or middle-ear strain.',
  },
  Autoimmune: {
    category: 'Immune-Mediated Inner Ear',
    isPeripheral: true,
    description:
      'Subacute or progressive bilateral/fluctuating inner ear involvement with autoimmune comorbidities.',
  },
  'Orthostatic Hypotension': {
    category: 'Cardiovascular / Hemodynamic',
    isPeripheral: false,
    description:
      'Non-rotary lightheadedness or presyncope associated with postural blood pressure drop.',
  },
  'Panic Disorder': {
    category: 'Autonomic / Psychological',
    isPeripheral: false,
    description:
      'Episodic dizziness accompanied by palpitations, dyspnea, or acute anxiety/panic episodes.',
  },
  'Motion sickness': {
    category: 'Sensory Conflict',
    isPeripheral: true,
    description:
      'Vestibular nausea and malaise triggered by visual motion or passive transport.',
  },
  'Bilateral Vestibulopathy': {
    category: 'Bilateral Peripheral Hypofunction',
    isPeripheral: true,
    description:
      'Chronic unsteadiness and oscillopsia without focal acute lateralizing deficit.',
  },
  'Cervicogenic Vertigo': {
    category: 'Cervical / Musculoskeletal',
    isPeripheral: false,
    description:
      'Dizziness/unsteadiness provoked by neck posture or cervical stiffness.',
  },
  'Vertebrobasilar Insufficiency': {
    category: 'Central Vascular / Posterior Circulation',
    isPeripheral: false,
    description:
      'Episodic vascular vertigo in older/high-risk patients with cerebellar or cranial nerve transient ischemic symptoms. Urgent stroke/MRA evaluation.',
  },
};

export function parseDurationMinutes(patientData: any): number {
  if (!patientData) return 0;
  const d = patientData.duration || {};
  if (typeof d === 'number') return d;
  if (typeof d === 'string') return parseFloat(d) || 0;

  let totalMinutes = 0;
  if (d.minutes) totalMinutes += parseFloat(d.minutes) || 0;
  if (d.hours) totalMinutes += (parseFloat(d.hours) || 0) * 60;
  if (d.days) totalMinutes += (parseFloat(d.days) || 0) * 1440;
  if (d.months) totalMinutes += (parseFloat(d.months) || 0) * 43200;
  if (d.years) totalMinutes += (parseFloat(d.years) || 0) * 525600;

  return totalMinutes;
}

export function hasClinicalIntakeData(patientData: any): boolean {
  if (!patientData || typeof patientData !== 'object') return false;

  const hasNonEmptyString = (val: any) =>
    typeof val === 'string' && val.trim().length > 0 && val.trim().toLowerCase() !== 'not specified';

  const hasNonEmptyArray = (val: any) => Array.isArray(val) && val.length > 0;

  const hasDurationValue = (val: any) => {
    if (!val || typeof val !== 'object') return false;
    return Object.values(val).some((v) => {
      if (v === null || v === undefined || v === '') return false;
      const num = Number(v);
      return Number.isFinite(num) && num > 0;
    });
  };

  if (hasNonEmptyString(patientData.onset)) return true;
  if (hasNonEmptyString(patientData.vertigoSensation)) return true;
  if (hasNonEmptyString(patientData.episodicOrPersistent)) return true;
  if (hasNonEmptyString(patientData.vertigo)) return true;
  if (hasNonEmptyString(patientData.vertigoProgression)) return true;
  if (hasNonEmptyString(patientData.remission)) return true;
  if (hasNonEmptyString(patientData.headMovementEffect)) return true;
  if (hasNonEmptyString(patientData.nonVertigoSymptom)) return true;
  if (hasNonEmptyString(patientData.additionalNotes)) return true;
  if (hasNonEmptyString(patientData.cause)) return true;
  if (patientData.isTrueVertigo === 'Yes' || patientData.isTrueVertigo === 'No') return true;
  if (patientData.headInjury === 'Yes') return true;
  if (patientData.recentAirTravelOrDiving === 'Yes') return true;
  if (patientData.earMastoidSurgery === 'Yes') return true;
  if (patientData.previousVertigoDiagnosis === 'Yes') return true;

  if (hasDurationValue(patientData.duration)) return true;
  if (hasDurationValue(patientData.episodeDuration)) return true;

  if (hasNonEmptyArray(patientData.triggers)) return true;
  if (hasNonEmptyArray(patientData.symptoms)) return true;
  if (hasNonEmptyArray(patientData.earSymptoms)) return true;
  if (hasNonEmptyArray(patientData.cerebellumSymptoms)) return true;
  if (hasNonEmptyArray(patientData.cranialNerveSymptoms)) return true;
  if (hasNonEmptyArray(patientData.comorbidities)) return true;
  if (hasNonEmptyArray(patientData.antiepileptics)) return true;
  if (hasNonEmptyArray(patientData.antipsychotics)) return true;
  if (hasNonEmptyArray(patientData.ototoxicDrugs)) return true;
  if (hasNonEmptyArray(patientData.medicationsTaken)) return true;
  if (hasNonEmptyArray(patientData.episodes)) return true;
  if (patientData.hitExam && typeof patientData.hitExam === 'object') return true;
  if (patientData.classification && patientData.classification.primarySubtype) return true;

  return false;
}

export async function fetchPatientMLPrediction(patientData: any): Promise<MLPredictionResult | null> {
  try {
    if (!patientData) return null;

    // Gate: Do NOT run ONNX prediction on empty/blank patient accounts
    if (!hasClinicalIntakeData(patientData)) {
      return {
        task1: {
          diagnosis: -1,
          confidence: 0,
          label: 'Insufficient Clinical Data',
          description:
            'No vertigo symptoms, onset details, or clinical intake answers have been entered for this patient yet. Complete the patient intake questionnaire before generating a decision-support prediction.',
        },
        finalDiagnosis: 'Awaiting Clinical Intake Data',
        primaryCategory: 'No Data Entered',
        confidencePercent: 0,
        topDiagnoses: [],
        hasInsufficientData: true,
        isCentralRedFlagTriggered: false,
        disclaimer: DECISION_SUPPORT_DISCLAIMER,
      };
    }

    // 1. Normalize patient record to exact 123-feature questionnaire payload
    const normalizedPayload = normalizePatientToMLAnswers(patientData);

    // 2. Also run deterministic TiTrATE + Dangerous-D clinical safety triage
    const intake = adaptFormDataToClinicalIntake(patientData);
    const titrate = extractTiTrATEVariables(intake, patientData.tiTrATE);
    const safetyClassification =
      patientData.classification && patientData.classification.primarySubtype
        ? (patientData.classification as VertigoClassificationResult)
        : VertigoClassifier.classify(intake, titrate, patientData.hitExam);

    // 3. Call v2 ONNX 25-diagnosis /api/predict endpoint
    const response = await fetch(`${API_BASE_URL}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalizedPayload),
    });

    if (!response.ok) {
      throw new Error(`ML prediction HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawDiagnosis: string = data.diagnosisName || 'Unknown';
    const rawConfidence: number =
      typeof data.confidence === 'number' && Number.isFinite(data.confidence)
        ? data.confidence
        : 0;
    const confidencePercent = Math.round(rawConfidence * 100);
    const topDiagnoses: DifferentialDiagnosisItem[] = Array.isArray(data.topDiagnoses)
      ? data.topDiagnoses
      : [];

    const meta: DiagnosisMetadata = DIAGNOSIS_CATALOG[rawDiagnosis] || {
      category: 'Vestibular Disorder',
      isPeripheral: true,
      description: 'Clinical pattern matched against 25-condition vestibular model.',
    };

    const isEmergencyCentral =
      safetyClassification.isCentralRedFlagTriggered ||
      safetyClassification.warningPriority === 'EMERGENCY';

    // Per vertigo-safety rule: central red flags take immediate priority over algorithmic guesses
    const finalDiagnosis = isEmergencyCentral
      ? `URGENT CENTRAL / STROKE WARNING (ML Top: ${rawDiagnosis.trim()})`
      : rawDiagnosis.replace(/\s{2,}/g, ' ').trim();

    return {
      task1: {
        diagnosis: meta.isPeripheral && !isEmergencyCentral ? 1 : 0,
        confidence: rawConfidence,
        label: isEmergencyCentral ? 'Urgent Central / Red Flag Priority' : meta.category,
        description: isEmergencyCentral
          ? safetyClassification.clinicalReasoning.join(' ')
          : meta.description,
      },
      task2: {
        diagnosis: Number(data.diagnosis) || 0,
        confidence: rawConfidence,
        label: rawDiagnosis.replace(/\s{2,}/g, ' ').trim(),
        description: meta.description,
      },
      finalDiagnosis,
      primaryCategory: isEmergencyCentral ? 'EMERGENCY — Central / Vascular Screen' : meta.category,
      confidencePercent,
      topDiagnoses,
      safetyClassification,
      isCentralRedFlagTriggered: isEmergencyCentral,
      disclaimer: DECISION_SUPPORT_DISCLAIMER,
    };
  } catch (error) {
    console.error('Error fetching ML prediction:', error);
    return null;
  }
}
