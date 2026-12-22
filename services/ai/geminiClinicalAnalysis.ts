import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  ClinicalIntakeRecord,
  VertigoClassificationResult,
  VertigoSubtype,
  WarningPriority,
} from '../../types/clinicalIntake';
import { extractTiTrATEVariables } from '../../utils/intakeAdapter';
import { VertigoClassifier } from '../classifier/vertigoClassifier';

const getApiKey = (): string => {
  return process.env.EXPO_PUBLIC_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
};

const VALID_SUBTYPES: VertigoSubtype[] = [
  'URGENT_CENTRAL_STROKE',
  'ACUTE_PERIPHERAL_NEURITIS',
  'ACUTE_PERIPHERAL_LABYRINTHITIS',
  'BPPV_CANALITHIASIS',
  'MENIERES_DISEASE',
  'VESTIBULAR_MIGRAINE',
  'NON_VESTIBULAR_PRESYNCOPE',
  'INCONCLUSIVE_FURTHER_WORKUP',
];

const VALID_PRIORITIES: WarningPriority[] = ['EMERGENCY', 'URGENT', 'ROUTINE', 'ADVISORY'];

const DECISION_SUPPORT_DISCLAIMER =
  'Decision Support Only — This tool is intended for clinician assistance and does not replace comprehensive medical judgment or neuro-otologic consultation.';

function formatDurationObject(obj: Record<string, string | undefined>): string {
  const parts: string[] = [];
  for (const [unit, val] of Object.entries(obj || {})) {
    const num = parseFloat(val || '0');
    if (Number.isFinite(num) && num > 0) {
      parts.push(`${val} ${unit}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'Not specified / 0';
}

function formatList(items: string[] | undefined): string {
  return items && items.length > 0 ? items.join(', ') : 'None';
}

function buildClinicalPrompt(
  intake: ClinicalIntakeRecord,
  baseline: VertigoClassificationResult
): string {
  const summaryLines = [
    `Patient ID: ${intake.id || 'N/A'}`,
    `Name: ${intake.name || 'Not provided'}`,
    `Age: ${intake.age || 'Not specified'}`,
    `Sex: ${intake.sex || 'Not specified'}`,
    `Comorbidities: ${formatList(intake.comorbidities)}${intake.otherComorbidity ? ` (Other: ${intake.otherComorbidity})` : ''}`,
    `True Vertigo Sensation (Step 3): ${intake.isTrueVertigo || 'Not specified'}${intake.nonVertigoSymptom ? ` (${intake.nonVertigoSymptom})` : ''}`,
    `Onset (Step 4): ${intake.onset || 'Not specified'}`,
    `Total Duration of Vertigo (Step 5): ${formatDurationObject(intake.duration as Record<string, string | undefined>)}`,
    `Sensation Type (Step 6): ${intake.vertigoSensation || 'Not specified'}`,
    `Pattern (Step 7): ${intake.episodicOrPersistent || 'Not specified'}`,
    intake.episodicOrPersistent === 'Episodic'
      ? `Episode Duration: ${formatDurationObject(intake.episodeDuration as Record<string, string | undefined>)} | Remission Between Episodes: ${intake.remission || 'Not specified'}`
      : `Episode Duration: N/A (Persistent)`,
    `Progression (Step 8): ${intake.vertigoProgression || 'Not specified'}`,
    `Triggers (Step 9): ${formatList(intake.triggers)}`,
    `Head Movement Effect: ${intake.headMovementEffect || 'Not specified'}`,
    `Recent Head Injury: ${intake.headInjury || 'Not specified'}`,
    `Recent Air Travel or Diving (Step 10): ${intake.recentAirTravelOrDiving || 'Not specified'}`,
    `Prior Ear/Mastoid Surgery (Step 11): ${intake.earMastoidSurgery || 'Not specified'}`,
    `Previous Vertigo Diagnosis (Step 12): ${intake.previousVertigoDiagnosis || 'Not specified'}${intake.previousVertigoDiagnosis === 'Yes' && intake.previousVertigoDiagnosisDetails ? ` — Details: ${intake.previousVertigoDiagnosisDetails}` : ''}`,
    `Associated Symptoms (Step 13): ${formatList(intake.symptoms)}`,
    `Ear Symptoms: ${formatList(intake.earSymptoms)}`,
    intake.earSymptoms?.includes('Hearing loss')
      ? `Hearing Loss Details: Side=${intake.hearingLossSide || 'N/A'}, Onset=${intake.hearingLossOnset || 'N/A'}, Duration/Timing=${intake.hearingLossDuration || 'N/A'}, Progression=${intake.hearingLossProgression || 'N/A'}`
      : `Hearing Loss Details: N/A`,
    `Cerebellar Symptoms: ${formatList(intake.cerebellumSymptoms)}`,
    `Cranial Nerve Symptoms: ${formatList(intake.cranialNerveSymptoms)}`,
    `Antiepileptic Drugs (Step 14): ${formatList(intake.antiepileptics)}`,
    `Antipsychotic Drugs: ${formatList(intake.antipsychotics)}`,
    `Ototoxic Drugs: ${formatList(intake.ototoxicDrugs)}`,
    `Vertigo Medications Taken: ${formatList(intake.medicationsTaken)}`,
    `Current Episode Medications / Other: ${intake.otherMedications || 'None'}`,
    `Treatment History (Step 15): ${intake.hasTreatmentHistory === 'Yes' && intake.treatmentHistory ? intake.treatmentHistory : intake.treatmentHistory || 'No / None'}`,
    `Additional Clinical Notes (Step 16): ${intake.hasAdditionalInfo === 'Yes' && intake.additionalInfo ? intake.additionalInfo : intake.additionalInfo || 'No / None'}`,
  ];

  return `You are an expert neuro-otologist and vestibular clinical decision-support engine.
Analyze the following 16-step patient intake data (TEXT INPUT ONLY — no camera or vHIT exam data is included in this prototype).

Use evidence-based TiTrATE (Timing, Triggers, Targeted Exam), Bárány Society diagnostic criteria, and stroke red-flag ("Dangerous Ds": diplopia, dysarthria, dysphagia, dysphonia, dysmetria, limb weakness, severe gait ataxia, sudden neck/occipital pain) screening to produce the most accurate clinical impression possible.recommendation should be in detail.

PATIENT INTAKE DATA:
${summaryLines.join('\n')}

DETERMINISTIC SAFETY BASELINE:
- Red Flag Triggered: ${baseline.isCentralRedFlagTriggered ? 'YES (EMERGENCY)' : 'NO'}
- Baseline Screening Label: ${baseline.summaryTitle}
- Baseline Reasoning: ${baseline.clinicalReasoning.join(' | ')}

Return ONLY a valid JSON object (no markdown fences, no extra prose) matching this exact schema:
{
  "summaryTitle": "Exact most likely vestibular condition name (e.g., Benign Paroxysmal Positional Vertigo (BPPV), Acute Vestibular Neuritis, Acute Labyrinthitis, Ménière's Disease, Vestibular Migraine, Persistent Postural-Perceptual Dizziness (PPPD), Central / Posterior Circulation Stroke Warning, etc.)",
  "primarySubtype": "One of: URGENT_CENTRAL_STROKE | ACUTE_PERIPHERAL_NEURITIS | ACUTE_PERIPHERAL_LABYRINTHITIS | BPPV_CANALITHIASIS | MENIERES_DISEASE | VESTIBULAR_MIGRAINE | NON_VESTIBULAR_PRESYNCOPE | INCONCLUSIVE_FURTHER_WORKUP",
  "confidenceScore": 0.85,
  "warningPriority": "One of: EMERGENCY | URGENT | ROUTINE | ADVISORY",
  // "titrateSummary": {
  //   "timing": "Concise TiTrATE timing classification",
  //   "triggers": "Concise triggers classification",
  //   "targetedExam": "Recommended bedside exam to confirm (e.g., Dix-Hallpike, Supine Roll, HINTS, Audiogram)"
  // },
  "clinicalReasoning": [
    "Specific evidence point referencing the patient's entered history",
    "Second specific evidence point"
  ],
  "differentialDiagnoses": [
    { "name": "Primary condition name", "probability": 80, "reason": "Brief justification" },
    { "name": "Second differential", "probability": 15, "reason": "Brief justification" },
    { "name": "Third differential", "probability": 5, "reason": "Brief justification" }
  ],
  "recommendedActions": [
    "Ordered next diagnostic or management step",
    "Second recommended step"
  ]
}

CRITICAL SAFETY RULES:
1. If any Dangerous D or central neurological symptom is present, primarySubtype MUST be "URGENT_CENTRAL_STROKE" and warningPriority MUST be "EMERGENCY".
2. Ensure differential probabilities are realistic integers summing to roughly 100.
3. Base every reasoning bullet directly on the patient's provided text inputs without inventing exam findings.
4. Keep summaryTitle concise and clinically accurate.`;

}

function parseJsonResponse(rawText: string): any | null {
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return JSON.parse(cleaned);
  } catch {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(rawText.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Runs text-only clinical analysis using Gemini AI, grounded with the deterministic
 * TiTrATE & Dangerous-D safety engine. Completely independent of camera/vHIT capture.
 */
export async function analyzePatientWithGemini(
  intake: ClinicalIntakeRecord
): Promise<VertigoClassificationResult> {
  const titrate = extractTiTrATEVariables(intake);
  const baseline = VertigoClassifier.classify(intake, titrate);

  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      ...baseline,
      analysisSource: 'rule_engine',
      clinicalReasoning: [
        ...baseline.clinicalReasoning,
        'Gemini API key not configured — showing deterministic TiTrATE rule-based clinical decision support.',
      ],
      disclaimer: DECISION_SUPPORT_DISCLAIMER,
    };
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const prompt = buildClinicalPrompt(intake, baseline);
  const modelNames = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash-latest',
    'gemini-1.5-pro-latest',
  ];

  for (const modelName of modelNames) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      });

      const response = await model.generateContent(prompt);
      const text = response.response?.text?.() || '';
      if (!text) continue;

      const parsed = parseJsonResponse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.summaryTitle) continue;

      const parsedSubtype: VertigoSubtype = VALID_SUBTYPES.includes(parsed.primarySubtype)
        ? parsed.primarySubtype
        : baseline.primarySubtype;

      const parsedPriority: WarningPriority = VALID_PRIORITIES.includes(parsed.warningPriority)
        ? parsed.warningPriority
        : baseline.warningPriority;

      const isEmergency =
        baseline.isCentralRedFlagTriggered ||
        parsedSubtype === 'URGENT_CENTRAL_STROKE' ||
        parsedPriority === 'EMERGENCY';

      const rawConfidence = Number(parsed.confidenceScore);
      const confidenceScore =
        Number.isFinite(rawConfidence) && rawConfidence >= 0 && rawConfidence <= 1
          ? rawConfidence
          : baseline.confidenceScore;

      const differentialDiagnoses = Array.isArray(parsed.differentialDiagnoses)
        ? parsed.differentialDiagnoses
          .filter((d: any) => d && typeof d.name === 'string')
          .map((d: any) => ({
            name: d.name,
            probability: Math.max(0, Math.min(100, Math.round(Number(d.probability) || 0))),
            reason: typeof d.reason === 'string' ? d.reason : undefined,
          }))
        : undefined;

      const reasoningList: string[] = Array.isArray(parsed.clinicalReasoning)
        ? parsed.clinicalReasoning.map(String).filter(Boolean)
        : baseline.clinicalReasoning;

      const finalReasoning =
        baseline.isCentralRedFlagTriggered &&
          !reasoningList.some((r: string) => r.toLowerCase().includes('red flag'))
          ? [...baseline.clinicalReasoning, ...reasoningList]
          : reasoningList;

      return {
        primarySubtype: baseline.isCentralRedFlagTriggered
          ? 'URGENT_CENTRAL_STROKE'
          : parsedSubtype,
        confidenceScore: baseline.isCentralRedFlagTriggered
          ? Math.max(confidenceScore, 0.92)
          : confidenceScore,
        warningPriority: isEmergency ? 'EMERGENCY' : parsedPriority,
        isCentralRedFlagTriggered: isEmergency,
        summaryTitle:
          baseline.isCentralRedFlagTriggered &&
            !String(parsed.summaryTitle).toUpperCase().includes('URGENT')
            ? `🚨 URGENT CENTRAL / STROKE WARNING (${parsed.summaryTitle})`
            : String(parsed.summaryTitle),
        clinicalReasoning: finalReasoning.length > 0 ? finalReasoning : baseline.clinicalReasoning,
        titrateSummary: {
          timing: parsed.titrateSummary?.timing || baseline.titrateSummary.timing,
          triggers: parsed.titrateSummary?.triggers || baseline.titrateSummary.triggers,
          targetedExam:
            parsed.titrateSummary?.targetedExam || baseline.titrateSummary.targetedExam,
        },
        recommendedActions:
          Array.isArray(parsed.recommendedActions) && parsed.recommendedActions.length > 0
            ? parsed.recommendedActions.map(String)
            : baseline.recommendedActions,
        differentialDiagnoses,
        analysisSource: 'gemini',
        disclaimer: DECISION_SUPPORT_DISCLAIMER,
        generatedAt: new Date().toISOString(),
      };
    } catch (error: any) {
      console.warn(`Gemini clinical analysis (${modelName}) attempt:`, error?.message || String(error));
    }
  }

  // Safe fallback if all Gemini model attempts fail
  return {
    ...baseline,
    analysisSource: 'rule_engine',
    clinicalReasoning: [
      ...baseline.clinicalReasoning,
      'Gemini AI service was temporarily unreachable — showing deterministic TiTrATE rule-based clinical decision support.',
    ],
    disclaimer: DECISION_SUPPORT_DISCLAIMER,
  };
}
