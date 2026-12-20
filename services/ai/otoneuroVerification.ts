import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  ClinicalIntakeRecord,
  OtoneurologicalExamRecord,
  VertigoClassificationResult,
  VertigoSubtype,
  WarningPriority,
} from '../../types/clinicalIntake';
import { extractTiTrATEVariables } from '../../utils/intakeAdapter';

const getApiKey = (): string => {
  return process.env.EXPO_PUBLIC_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
};

const DECISION_SUPPORT_DISCLAIMER =
  'Decision Support Only — This tool is intended for clinician assistance and does not replace comprehensive medical judgment or neuro-otologic consultation.';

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

export interface OtoneuroAuditOutput {
  centralFlags: string[];
  peripheralFindings: string[];
  functionalClues: string[];
  lowFpsCaveats: string[];
  recommendedExamSubtype: VertigoSubtype | null;
  examSummaryBullets: string[];
}

/**
 * Returns the Cranial Nerve keys most relevant to a provisional diagnosis
 * (Section 11 note: "Only relevant nerves shown per provisional diagnosis").
 */
export function getRelevantCranialNerves(
  provisionalTitle: string
): Array<'cn2' | 'cn3_4_6' | 'cn5' | 'cn7' | 'cn8' | 'cn9_10'> {
  const t = (provisionalTitle || '').toLowerCase();

  if (
    t.includes('stroke') ||
    t.includes('central') ||
    t.includes('pseudo') ||
    t.includes('vertebrobasilar') ||
    t.includes('vbi')
  ) {
    return ['cn2', 'cn3_4_6', 'cn5', 'cn7', 'cn8', 'cn9_10'];
  }
  if (t.includes('bppv')) {
    return ['cn3_4_6', 'cn8'];
  }
  if (t.includes('labyrinthitis') || t.includes('meniere') || t.includes('ototox')) {
    return ['cn7', 'cn8'];
  }
  if (t.includes('neuritis')) {
    return ['cn3_4_6', 'cn7', 'cn8'];
  }
  if (t.includes('migraine')) {
    return ['cn2', 'cn3_4_6', 'cn5', 'cn8'];
  }
  if (t.includes('fistula') || t.includes('scds') || t.includes('dehiscence')) {
    return ['cn7', 'cn8'];
  }
  // Safe broad subset when uncertain
  return ['cn3_4_6', 'cn5', 'cn7', 'cn8', 'cn9_10'];
}

/**
 * Pure deterministic audit of Sections 1–11 of the Otoneurological Examination
 * per `Otoneurological examination input.xlsx` and HINTS-to-INFARCT safety rules.
 */
export function auditOtoneurologicalExam(
  intake: ClinicalIntakeRecord,
  exam: OtoneurologicalExamRecord
): OtoneuroAuditOutput {
  const centralFlags: string[] = [];
  const peripheralFindings: string[] = [];
  const functionalClues: string[] = [];
  const lowFpsCaveats: string[] = [];
  const examSummaryBullets: string[] = [];

  const titrate = extractTiTrATEVariables(intake);
  const isAvs =
    titrate.timingCategory === 'AVS' ||
    titrate.continuousMoreThan24h ||
    (intake.episodicOrPersistent === 'Persistent' && intake.onset !== 'Gradual');

  // --- Section 1: Spontaneous Nystagmus ---
  if (exam.q1_1_spontaneousPresent === 'Yes') {
    const dir = exam.q1_2_fastPhaseDirection || 'unspecified';
    const sup = exam.q1_3_fixationSuppressed || 'not specified';
    examSummaryBullets.push(`Spontaneous Nystagmus: Present (${dir}; fixation: ${sup}).`);

    if (
      exam.q1_2_fastPhaseDirection === 'Bidirectional' ||
      exam.q1_2_fastPhaseDirection === 'Direction-changing' ||
      exam.q1_2_fastPhaseDirection === 'Upbeat (vertical)' ||
      exam.q1_2_fastPhaseDirection === 'Downbeat (vertical)'
    ) {
      centralFlags.push(`Central spontaneous nystagmus pattern (${exam.q1_2_fastPhaseDirection}).`);
    } else if (exam.q1_2_fastPhaseDirection === 'Right' || exam.q1_2_fastPhaseDirection === 'Left') {
      peripheralFindings.push(`Unidirectional horizontal spontaneous nystagmus (${dir}-beating).`);
    }

    if (exam.q1_3_fixationSuppressed === 'No — persists with fixation (central)') {
      centralFlags.push('Spontaneous nystagmus persists with visual fixation (central sign).');
    } else if (exam.q1_3_fixationSuppressed === 'Yes — suppressed (peripheral sign)') {
      peripheralFindings.push('Spontaneous nystagmus suppressed by visual fixation (peripheral sign).');
    }
  } else if (exam.q1_1_spontaneousPresent === 'No') {
    examSummaryBullets.push('Spontaneous Nystagmus: Absent.');
  }

  // --- Section 2: Gaze-Evoked Nystagmus (GEN) ---
  if (exam.q2_1_genPresent === 'Yes') {
    const dirs = exam.q2_2_gazeDirections.length > 0 ? exam.q2_2_gazeDirections.join(', ') : 'unspecified';
    examSummaryBullets.push(
      `Gaze-Evoked Nystagmus: Present (${dirs}; dissociated: ${exam.q2_3_dissociatedNystagmus || 'N/A'}; rebound: ${exam.q2_4_reboundNystagmus || 'N/A'}).`
    );

    const hasVerticalOrBilateral = exam.q2_2_gazeDirections.some(
      (d) =>
        d.includes('Upward') ||
        d.includes('Downward') ||
        d.includes('Bilateral')
    );
    if (hasVerticalOrBilateral) {
      centralFlags.push(`Central gaze-evoked nystagmus (${dirs}).`);
    }
    if (exam.q2_3_dissociatedNystagmus === 'Yes') {
      centralFlags.push('Dissociated gaze-evoked nystagmus (suspect INO / brainstem lesion).');
    }
    if (exam.q2_4_reboundNystagmus === 'Yes') {
      centralFlags.push('Rebound nystagmus on return to primary position (cerebellar/flocculus sign).');
    }
  } else if (exam.q2_1_genPresent === 'No') {
    examSummaryBullets.push('Gaze-Evoked Nystagmus: Absent.');
  }

  // --- Low-FPS Caveat Check (Camera AI) ---
  if (exam.cameraHitResult && exam.cameraHitResult.achievedFps > 0 && exam.cameraHitResult.achievedFps < 115) {
    lowFpsCaveats.push(
      `Camera vHIT ran at ${exam.cameraHitResult.achievedFps} Hz (<120 Hz): covert saccades (<100 ms) cannot be excluded, and a normal low-FPS result CANNOT rule out peripheral vestibulopathy.`
    );
  }
  for (const obs of exam.cameraObservations || []) {
    if (obs.isLowFpsWarning && obs.achievedFps > 0 && obs.achievedFps < 115) {
      lowFpsCaveats.push(
        `Ocular camera capture (${obs.section.replace(/_/g, ' ')}) ran at ${obs.achievedFps} Hz (<120 Hz): fine slow-phase velocity cannot be reliably excluded.`
      );
    }
  }

  // --- Section 3: Head Impulse Test (HIT) ---
  if (exam.q3_1_hitResult === 'Normal') {
    examSummaryBullets.push('Head Impulse Test (HIT): Normal (preserved fixation).');
    if (isAvs) {
      centralFlags.push(
        'HINTS Alert: Normal Head Impulse Test in continuous Acute Vestibular Syndrome (paradoxical central stroke sign).'
      );
    }
  } else if (exam.q3_1_hitResult === 'Abnormal') {
    const side = exam.q3_2_saccadeSide || 'unspecified side';
    examSummaryBullets.push(`Head Impulse Test (HIT): Abnormal (catch-up saccade: ${side}).`);
    if (side === 'Right' || side === 'Left') {
      peripheralFindings.push(`Unilateral impaired VOR on ${side} Head Impulse Test.`);
    } else if (side === 'Both sides') {
      peripheralFindings.push('Bilateral impaired VOR on Head Impulse Test (bilateral vestibulopathy / ototoxicity pattern).');
    }
  }

  // --- Section 4: Test of Skew ---
  if (exam.q4_1_skewPresent === 'Yes') {
    const higher = exam.q4_2_higherEye || 'unspecified eye higher';
    examSummaryBullets.push(`Test of Skew: Present (${higher}).`);
    centralFlags.push(`Vertical skew deviation on alternate-cover test (${higher}) — central HINTS sign.`);
  } else if (exam.q4_1_skewPresent === 'No') {
    examSummaryBullets.push('Test of Skew: Negative.');
  }

  // --- Section 5: Dix-Hallpike Manoeuvre ---
  let dixHallpikePositiveBppv = false;
  if (exam.q5_1_dixHallpikePerformed === 'Yes') {
    const res = exam.q5_2_dixHallpikeResult || 'not recorded';
    if (res.startsWith('Positive')) {
      const chars = exam.q5_3_nystagmusCharacter.join(', ') || 'character not specified';
      examSummaryBullets.push(
        `Dix-Hallpike: ${res} (${chars}; latency: ${exam.q5_3_latency || 'N/A'}; fatigable: ${exam.q5_3_fatigable || 'N/A'}).`
      );
      if (exam.q5_3_nystagmusCharacter.some((c) => c.toLowerCase().includes('purely vertical'))) {
        centralFlags.push('Purely vertical (downbeat/upbeat) positional nystagmus on Dix-Hallpike (central positional sign).');
      } else if (exam.q5_3_nystagmusCharacter.some((c) => c.toLowerCase().includes('torsional-vertical'))) {
        dixHallpikePositiveBppv = true;
        peripheralFindings.push(`Confirmed posterior canal BPPV pattern on Dix-Hallpike (${res}).`);
      } else {
        peripheralFindings.push(`Positive Dix-Hallpike test (${res}).`);
      }
    } else {
      examSummaryBullets.push(`Dix-Hallpike: ${res}.`);
    }
  }

  // --- Section 6: Supine Roll Test ---
  let supineRollPositiveBppv = false;
  if (exam.q6_1_supineRollPerformed === 'Yes') {
    const res = exam.q6_2_supineRollResult || 'not recorded';
    if (res.startsWith('Positive')) {
      supineRollPositiveBppv = true;
      const side = exam.q6_3_moreIntenseSide || 'unspecified';
      examSummaryBullets.push(`Supine Roll Test: ${res} (stronger: ${side}).`);
      peripheralFindings.push(`Positive Supine Roll Test consistent with horizontal canal BPPV (${res}; stronger: ${side}).`);
    } else {
      examSummaryBullets.push(`Supine Roll Test: ${res}.`);
    }
  }

  // --- Section 7: Fistula Test ---
  if (exam.q7_1_fistulaPerformed === 'Yes') {
    const res = exam.q7_2_fistulaResult || 'not recorded';
    if (res.startsWith('Positive')) {
      const dir = exam.q7_3_fistulaNystagmusDirection || 'unspecified';
      examSummaryBullets.push(`Fistula Test: ${res} (nystagmus: ${dir}).`);
      peripheralFindings.push(`Positive Fistula Test (${res}; ${dir}) — suspect perilymph fistula or superior canal dehiscence (SCDS).`);
    } else {
      examSummaryBullets.push(`Fistula Test: ${res}.`);
    }
  }

  // --- Section 8: Romberg Test ---
  if (exam.q8_1_rombergResult) {
    examSummaryBullets.push(
      `Romberg Test: ${exam.q8_1_rombergResult}${exam.q8_2_swayDirection ? ` (sway: ${exam.q8_2_swayDirection})` : ''}${exam.q8_3_distractionEffect ? ` (distraction: ${exam.q8_3_distractionEffect})` : ''}.`
    );
    if (exam.q8_1_rombergResult === 'Abnormal eyes open and closed') {
      centralFlags.push('Romberg abnormal with eyes open AND closed (central/cerebellar balance deficit).');
    } else if (exam.q8_1_rombergResult === 'Abnormal eyes closed only (worsens with eye closure)') {
      peripheralFindings.push(
        `Romberg abnormal with eyes closed only${exam.q8_2_swayDirection ? ` (${exam.q8_2_swayDirection})` : ''} — peripheral vestibular/proprioceptive pattern.`
      );
    }
    if (exam.q8_3_distractionEffect === 'Improves with distraction') {
      functionalClues.push('Unsteadiness improves with mental distraction (supports functional / PPPD etiology).');
    }
  }

  // --- Section 9: Unterberger-Fukuda Stepping Test ---
  if (exam.q9_1_unterbergerResult && exam.q9_1_unterbergerResult !== 'Not performed') {
    examSummaryBullets.push(
      `Unterberger-Fukuda: ${exam.q9_1_unterbergerResult}${exam.q9_2_rotationDirection ? ` (${exam.q9_2_rotationDirection})` : ''}.`
    );
    if (exam.q9_1_unterbergerResult === 'Abnormal — rotated > 30°') {
      peripheralFindings.push(
        `Unterberger-Fukuda > 30° rotation to ${exam.q9_2_rotationDirection || 'affected side'} (unilateral vestibular asymmetry).`
      );
    }
  }

  // --- Section 10: Cerebellar Function Tests ---
  if (exam.q10_cerebellarResult && exam.q10_cerebellarResult !== 'Not tested') {
    examSummaryBullets.push(`Cerebellar Function Tests: ${exam.q10_cerebellarResult}.`);
    if (exam.q10_cerebellarResult === 'Abnormal Left' || exam.q10_cerebellarResult === 'Abnormal Right') {
      centralFlags.push(`Abnormal cerebellar function test (${exam.q10_cerebellarResult}).`);
    }
  }

  // --- Section 11: Cranial Nerve Examination ---
  const cnEntries: Array<[string, string]> = [
    ['CN II', exam.cn2],
    ['CN III/IV/VI', exam.cn3_4_6],
    ['CN V', exam.cn5],
    ['CN VII', exam.cn7],
    ['CN VIII', exam.cn8],
    ['CN IX/X', exam.cn9_10],
  ];
  const abnormalCns = cnEntries.filter(([, val]) => val === 'Abnormal').map(([label]) => label);
  const testedCns = cnEntries.filter(([, val]) => val === 'Normal' || val === 'Abnormal');
  if (testedCns.length > 0) {
    examSummaryBullets.push(
      abnormalCns.length > 0
        ? `Cranial Nerves: ABNORMAL (${abnormalCns.join(', ')}).`
        : `Cranial Nerves Tested (${testedCns.map(([l]) => l).join(', ')}): Normal.`
    );
  }
  const centralAbnormalCns = abnormalCns.filter((cn) => cn !== 'CN VIII');
  if (centralAbnormalCns.length > 0) {
    centralFlags.push(`Focal cranial nerve abnormality (${centralAbnormalCns.join(', ')}).`);
  } else if (abnormalCns.includes('CN VIII')) {
    peripheralFindings.push('CN VIII (vestibulocochlear) abnormality noted on exam.');
  }

  // Determine strongest exam-driven subtype suggestion
  let recommendedExamSubtype: VertigoSubtype | null = null;
  if (centralFlags.length > 0) {
    recommendedExamSubtype = 'URGENT_CENTRAL_STROKE';
  } else if (dixHallpikePositiveBppv || supineRollPositiveBppv) {
    recommendedExamSubtype = 'BPPV_CANALITHIASIS';
  } else if (
    isAvs &&
    exam.q3_1_hitResult === 'Abnormal' &&
    (exam.q3_2_saccadeSide === 'Right' || exam.q3_2_saccadeSide === 'Left')
  ) {
    const hasHL = titrate.acuteUnilateralHearingLoss || intake.earSymptoms.includes('Hearing loss');
    recommendedExamSubtype = hasHL
      ? 'ACUTE_PERIPHERAL_LABYRINTHITIS'
      : 'ACUTE_PERIPHERAL_NEURITIS';
  }

  return {
    centralFlags,
    peripheralFindings,
    functionalClues,
    lowFpsCaveats,
    recommendedExamSubtype,
    examSummaryBullets,
  };
}

function buildDeterministicVerifiedResult(
  provisional: VertigoClassificationResult,
  audit: OtoneuroAuditOutput,
  exam: OtoneurologicalExamRecord
): VertigoClassificationResult {
  const hasCentral = provisional.isCentralRedFlagTriggered || audit.centralFlags.length > 0;
  const sideLabel =
    exam.q3_2_saccadeSide === 'Right' || exam.q3_2_saccadeSide === 'Left'
      ? ` (${exam.q3_2_saccadeSide})`
      : '';

  if (hasCentral) {
    return {
      primarySubtype: 'URGENT_CENTRAL_STROKE',
      confidenceScore: 0.95,
      warningPriority: 'EMERGENCY',
      isCentralRedFlagTriggered: true,
      summaryTitle: '🚨 URGENT CENTRAL / STROKE WARNING (Exam Verified)',
      clinicalReasoning: [
        ...audit.lowFpsCaveats,
        ...audit.centralFlags,
        ...(provisional.isCentralRedFlagTriggered ? provisional.clinicalReasoning : []),
      ],
      titrateSummary: {
        ...provisional.titrateSummary,
        targetedExam: 'Central Sign Detected on Otoneurological Exam',
      },
      hintsResultsSummary: {
        headImpulse:
          exam.q3_1_hitResult === 'Normal'
            ? audit.lowFpsCaveats.length > 0
              ? 'Normal at Low FPS (<120 Hz) — Covert saccades not excluded; Stroke Flag in AVS'
              : 'Normal (Stroke Flag in AVS)'
            : exam.q3_1_hitResult === 'Abnormal'
            ? `Abnormal${sideLabel}`
            : 'Not Recorded',
        nystagmus:
          exam.q1_1_spontaneousPresent === 'Yes'
            ? exam.q1_2_fastPhaseDirection || 'Present'
            : exam.q2_1_genPresent === 'Yes'
            ? 'Gaze-evoked'
            : 'None',
        testOfSkew:
          exam.q4_1_skewPresent === 'Yes'
            ? `Abnormal (${exam.q4_2_higherEye || 'Skew'})`
            : 'Normal / Not Recorded',
        interpretation: 'HIGH STROKE SUSPICION',
      },
      recommendedActions: [
        'STAT Emergency Department / Code Stroke evaluation.',
        'Urgent Brain MRI with Diffusion-Weighted Imaging (DWI) and MRA head/neck.',
        'Immediate neurology consultation; do not discharge on vestibular suppressants alone.',
      ],
      verificationStatus: provisional.isCentralRedFlagTriggered
        ? 'CONFIRMED'
        : 'OVERRIDDEN_CENTRAL_RED_FLAG',
      initialProvisionalTitle: provisional.summaryTitle,
      otoneuroSummary: audit.examSummaryBullets,
      analysisSource: 'rule_engine',
      disclaimer: DECISION_SUPPORT_DISCLAIMER,
      generatedAt: new Date().toISOString(),
    };
  }

  const targetSubtype = audit.recommendedExamSubtype || provisional.primarySubtype;
  const isConfirmed =
    audit.recommendedExamSubtype === null ||
    audit.recommendedExamSubtype === provisional.primarySubtype;

  let summaryTitle = provisional.summaryTitle;
  if (!isConfirmed && audit.recommendedExamSubtype === 'BPPV_CANALITHIASIS') {
    summaryTitle =
      exam.q5_2_dixHallpikeResult?.startsWith('Positive')
        ? `Confirmed BPPV — Posterior Canal (${exam.q5_2_dixHallpikeResult})`
        : `Confirmed BPPV — Horizontal Canal (${exam.q6_2_supineRollResult})`;
  } else if (!isConfirmed && audit.recommendedExamSubtype === 'ACUTE_PERIPHERAL_NEURITIS') {
    summaryTitle = `Acute Vestibular Neuritis${sideLabel}`;
  } else if (!isConfirmed && audit.recommendedExamSubtype === 'ACUTE_PERIPHERAL_LABYRINTHITIS') {
    summaryTitle = `Acute Labyrinthitis${sideLabel}`;
  }

  return {
    ...provisional,
    primarySubtype: targetSubtype,
    summaryTitle,
    clinicalReasoning: [
      ...audit.lowFpsCaveats,
      ...audit.peripheralFindings,
      ...audit.functionalClues,
      ...provisional.clinicalReasoning,
    ],
    hintsResultsSummary: {
      headImpulse:
        exam.q3_1_hitResult === 'Abnormal'
          ? `Abnormal${sideLabel}`
          : exam.q3_1_hitResult === 'Normal'
          ? audit.lowFpsCaveats.length > 0
            ? 'Normal at Low FPS (<120 Hz — Covert saccades not excluded)'
            : 'Normal'
          : 'Not Recorded',
      nystagmus:
        exam.q1_1_spontaneousPresent === 'Yes'
          ? exam.q1_2_fastPhaseDirection || 'Present'
          : 'None',
      testOfSkew: exam.q4_1_skewPresent === 'Yes' ? 'Abnormal' : 'Negative / Not Recorded',
      interpretation: audit.peripheralFindings.length > 0 ? 'PERIPHERAL PATTERN' : 'CORRELATE CLINICALLY',
    },
    verificationStatus: isConfirmed ? 'CONFIRMED' : 'REFINED',
    initialProvisionalTitle: provisional.summaryTitle,
    otoneuroSummary: audit.examSummaryBullets,
    analysisSource: 'rule_engine',
    disclaimer: DECISION_SUPPORT_DISCLAIMER,
    generatedAt: new Date().toISOString(),
  };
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
 * Verifies the initial Gemini text-only result against the 11-section Otoneurological
 * Examination (plus Camera AI vHIT/ocular metrics).
 * Strictly enforces central red-flag overrides and <120 Hz safety caveats.
 */
export async function verifyDiagnosisWithOtoneuroExam(
  intake: ClinicalIntakeRecord,
  provisional: VertigoClassificationResult,
  exam: OtoneurologicalExamRecord
): Promise<VertigoClassificationResult> {
  const audit = auditOtoneurologicalExam(intake, exam);
  const deterministic = buildDeterministicVerifiedResult(provisional, audit, exam);

  const apiKey = getApiKey();
  if (!apiKey) {
    return deterministic;
  }

  const cameraHitInfo = exam.cameraHitResult
    ? `Camera vHIT: Achieved FPS=${exam.cameraHitResult.achievedFps} Hz, Left=${exam.cameraHitResult.leftCanalStatus} (gain ${exam.cameraHitResult.overallVorGainLeft}), Right=${exam.cameraHitResult.rightCanalStatus} (gain ${exam.cameraHitResult.overallVorGainRight}), LowFPSWarning=${exam.cameraHitResult.isLowFpsWarning}`
    : 'Camera vHIT: Not run';

  const obsInfo =
    exam.cameraObservations && exam.cameraObservations.length > 0
      ? exam.cameraObservations
          .map(
            (o) =>
              `- ${o.section}: ${o.achievedFps} Hz, dur=${o.durationSec}s, H-range=${o.horizontalGazeRangeDeg}°, V-range=${o.verticalGazeRangeDeg}°, rapidTransitions=${o.rapidGazeTransitions}, coverEvents=${o.coverEventsDetected}, note="${o.note}"`
          )
          .join('\n')
      : 'No supplemental ocular camera recordings';

  const prompt = `You are a neuro-otology clinical decision-support verification engine.
Stage 1 produced a provisional text-only assessment. Now Stage 2 provides the structured 11-section Otoneurological Examination (matching the clinical sheet) plus Camera AI observations.

INITIAL PROVISIONAL RESULT (Stage 1 Text-Only):
- Provisional Title: ${provisional.summaryTitle}
- Subtype: ${provisional.primarySubtype}
- Priority: ${provisional.warningPriority}
- Confidence: ${provisional.confidenceScore}

STAGE 2 OTONEUROLOGICAL EXAMINATION (Sections 1–11):
${audit.examSummaryBullets.join('\n') || 'Minimal exam fields recorded.'}

CAMERA AI METRICS:
${cameraHitInfo}
${obsInfo}

DETERMINISTIC SAFETY AUDIT:
- Central Red Flags Detected: ${audit.centralFlags.length > 0 ? audit.centralFlags.join(' | ') : 'None'}
- Peripheral Findings: ${audit.peripheralFindings.length > 0 ? audit.peripheralFindings.join(' | ') : 'None'}
- Functional Clues: ${audit.functionalClues.length > 0 ? audit.functionalClues.join(' | ') : 'None'}
- Low-FPS Caveats: ${audit.lowFpsCaveats.length > 0 ? audit.lowFpsCaveats.join(' | ') : 'None'}

Return ONLY valid JSON (no markdown fences) matching:
{
  "summaryTitle": "Verified clinical impression name",
  "primarySubtype": "URGENT_CENTRAL_STROKE | ACUTE_PERIPHERAL_NEURITIS | ACUTE_PERIPHERAL_LABYRINTHITIS | BPPV_CANALITHIASIS | MENIERES_DISEASE | VESTIBULAR_MIGRAINE | NON_VESTIBULAR_PRESYNCOPE | INCONCLUSIVE_FURTHER_WORKUP",
  "confidenceScore": 0.90,
  "warningPriority": "EMERGENCY | URGENT | ROUTINE | ADVISORY",
  "verificationStatus": "CONFIRMED | REFINED | OVERRIDDEN_CENTRAL_RED_FLAG",
  "clinicalReasoning": ["bullet 1", "bullet 2"],
  "differentialDiagnoses": [
    { "name": "Top condition", "probability": 85, "reason": "Brief justification citing Stage 2 exam" }
  ],
  "recommendedActions": ["step 1", "step 2"]
}

RULES:
1. If ANY central red flag is present, primarySubtype MUST be URGENT_CENTRAL_STROKE and warningPriority MUST be EMERGENCY.
2. NEVER claim a low-FPS (<120 Hz) normal camera test rules out peripheral vestibulopathy.
3. Explicitly note whether the Stage 2 exam CONFIRMED, REFINED, or OVERRODE the Stage 1 provisional result.`;

  const genAI = new GoogleGenerativeAI(apiKey);
  const modelNames = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash-latest'];

  for (const modelName of modelNames) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      });
      const res = await model.generateContent(prompt);
      const text = res.response?.text?.() || '';
      const parsed = parseJsonResponse(text);
      if (!parsed || !parsed.summaryTitle) continue;

      const mustEmergency = deterministic.isCentralRedFlagTriggered;
      const subtype: VertigoSubtype = mustEmergency
        ? 'URGENT_CENTRAL_STROKE'
        : VALID_SUBTYPES.includes(parsed.primarySubtype)
        ? parsed.primarySubtype
        : deterministic.primarySubtype;
      const priority: WarningPriority = mustEmergency
        ? 'EMERGENCY'
        : VALID_PRIORITIES.includes(parsed.warningPriority)
        ? parsed.warningPriority
        : deterministic.warningPriority;

      const status =
        mustEmergency && !provisional.isCentralRedFlagTriggered
          ? 'OVERRIDDEN_CENTRAL_RED_FLAG'
          : parsed.verificationStatus === 'CONFIRMED' ||
            parsed.verificationStatus === 'REFINED' ||
            parsed.verificationStatus === 'OVERRIDDEN_CENTRAL_RED_FLAG'
          ? parsed.verificationStatus
          : deterministic.verificationStatus;

      const reasoning: string[] = Array.isArray(parsed.clinicalReasoning)
        ? parsed.clinicalReasoning.map(String).filter(Boolean)
        : [];
      const mergedReasoning = [
        ...audit.lowFpsCaveats,
        ...(mustEmergency ? audit.centralFlags : []),
        ...reasoning,
      ];

      return {
        primarySubtype: subtype,
        confidenceScore:
          Number.isFinite(Number(parsed.confidenceScore)) &&
          Number(parsed.confidenceScore) >= 0 &&
          Number(parsed.confidenceScore) <= 1
            ? Number(parsed.confidenceScore)
            : deterministic.confidenceScore,
        warningPriority: priority,
        isCentralRedFlagTriggered: mustEmergency || subtype === 'URGENT_CENTRAL_STROKE',
        summaryTitle:
          mustEmergency && !String(parsed.summaryTitle).toUpperCase().includes('URGENT')
            ? `🚨 URGENT CENTRAL / STROKE WARNING (${parsed.summaryTitle})`
            : String(parsed.summaryTitle),
        clinicalReasoning:
          mergedReasoning.length > 0 ? mergedReasoning : deterministic.clinicalReasoning,
        titrateSummary: deterministic.titrateSummary,
        hintsResultsSummary: deterministic.hintsResultsSummary,
        recommendedActions:
          Array.isArray(parsed.recommendedActions) && parsed.recommendedActions.length > 0
            ? parsed.recommendedActions.map(String)
            : deterministic.recommendedActions,
        differentialDiagnoses: Array.isArray(parsed.differentialDiagnoses)
          ? parsed.differentialDiagnoses
              .filter((d: any) => d && typeof d.name === 'string')
              .map((d: any) => ({
                name: d.name,
                probability: Math.max(0, Math.min(100, Math.round(Number(d.probability) || 0))),
                reason: typeof d.reason === 'string' ? d.reason : undefined,
              }))
          : undefined,
        verificationStatus: status,
        initialProvisionalTitle: provisional.summaryTitle,
        otoneuroSummary: audit.examSummaryBullets,
        analysisSource: 'gemini',
        disclaimer: DECISION_SUPPORT_DISCLAIMER,
        generatedAt: new Date().toISOString(),
      };
    } catch (err: any) {
      console.warn(`Gemini verification (${modelName}) attempt:`, err?.message || String(err));
    }
  }

  return deterministic;
}
