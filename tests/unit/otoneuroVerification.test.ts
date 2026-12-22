import {
  auditOtoneurologicalExam,
  getRelevantCranialNerves,
  verifyDiagnosisWithOtoneuroExam,
} from '../../services/ai/otoneuroVerification';
import {
  ClinicalIntakeRecord,
  OtoneurologicalExamRecord,
  VertigoClassificationResult,
} from '../../types/clinicalIntake';

const baseIntake: ClinicalIntakeRecord = {
  id: 'PT-OTO-1',
  name: 'Test Patient',
  age: '58',
  sex: 'Female',
  comorbidities: [],
  otherComorbidity: '',
  isTrueVertigo: 'Yes',
  nonVertigoSymptom: '',
  onset: 'Sudden',
  duration: { days: '2', months: '0', years: '0' },
  vertigoSensation: 'Spinning',
  episodicOrPersistent: 'Persistent',
  episodeDuration: {},
  remission: '',
  vertigoProgression: 'Static',
  triggers: ['Head movements'],
  headMovementEffect: 'Aggravated',
  headInjury: 'No',
  recentAirTravelOrDiving: 'No',
  earMastoidSurgery: 'No',
  previousVertigoDiagnosis: 'No',
  symptoms: ['Nausea'],
  earSymptoms: [],
  hearingLossSide: '',
  hearingLossOnset: '',
  hearingLossDuration: '',
  hearingLossProgression: '',
  cerebellumSymptoms: [],
  cranialNerveSymptoms: [],
  antiepileptics: [],
  antipsychotics: [],
  ototoxicDrugs: [],
  medicationsTaken: [],
  otherMedications: '',
  treatmentHistory: '',
  additionalInfo: '',
};

const emptyExam = (): OtoneurologicalExamRecord => ({
  examTimestamp: new Date().toISOString(),
  q1_1_spontaneousPresent: '',
  q1_2_fastPhaseDirection: '',
  q1_3_fixationSuppressed: '',
  q2_1_genPresent: '',
  q2_2_gazeDirections: [],
  q2_3_dissociatedNystagmus: '',
  q2_4_reboundNystagmus: '',
  q3_1_hitResult: '',
  q3_2_saccadeSide: '',
  q4_1_skewPresent: '',
  q4_2_higherEye: '',
  q5_1_dixHallpikePerformed: '',
  q5_2_dixHallpikeResult: '',
  q5_3_nystagmusCharacter: [],
  q5_3_latency: '',
  q5_3_fatigable: '',
  q6_1_supineRollPerformed: '',
  q6_2_supineRollResult: '',
  q6_3_moreIntenseSide: '',
  q7_1_fistulaPerformed: '',
  q7_2_fistulaResult: '',
  q7_3_fistulaNystagmusDirection: '',
  q8_1_rombergResult: '',
  q8_2_swayDirection: '',
  q8_3_distractionEffect: '',
  q9_1_unterbergerResult: '',
  q9_2_rotationDirection: '',
  q10_cerebellarResult: '',
  cn2: '',
  cn3_4_6: '',
  cn5: '',
  cn7: '',
  cn8: '',
  cn9_10: '',
  cameraObservations: [],
});

const provisionalNeuritis: VertigoClassificationResult = {
  primarySubtype: 'ACUTE_PERIPHERAL_NEURITIS',
  confidenceScore: 0.8,
  warningPriority: 'URGENT',
  isCentralRedFlagTriggered: false,
  summaryTitle: 'Acute Vestibular Neuritis',
  clinicalReasoning: ['Sudden continuous vertigo without hearing loss.'],
  titrateSummary: {
    timing: 'AVS',
    triggers: 'Spontaneous',
    targetedExam: 'HINTS',
  },
  recommendedActions: ['Perform HINTS exam.'],
  disclaimer: 'Decision Support Only',
  generatedAt: new Date().toISOString(),
  analysisSource: 'gemini',
};

describe('Otoneurological Examination Verification Suite (Sections 1–11)', () => {
  test('Flags central red flag on non-suppressed direction-changing spontaneous nystagmus (Section 1)', () => {
    const exam = emptyExam();
    exam.q1_1_spontaneousPresent = 'Yes';
    exam.q1_2_fastPhaseDirection = 'Direction-changing';
    exam.q1_3_fixationSuppressed = 'No — persists with fixation (central)';

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.centralFlags.length).toBeGreaterThanOrEqual(2);
    expect(audit.recommendedExamSubtype).toBe('URGENT_CENTRAL_STROKE');
  });

  test('Flags central red flag on dissociated + rebound GEN (Section 2)', () => {
    const exam = emptyExam();
    exam.q2_1_genPresent = 'Yes';
    exam.q2_2_gazeDirections = ['Bilateral (both horizontal)'];
    exam.q2_3_dissociatedNystagmus = 'Yes';
    exam.q2_4_reboundNystagmus = 'Yes';

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.centralFlags.length).toBe(3);
    expect(audit.recommendedExamSubtype).toBe('URGENT_CENTRAL_STROKE');
  });

  test('Normal HIT in AVS triggers paradoxical HINTS central stroke flag (Section 3)', () => {
    const exam = emptyExam();
    exam.q3_1_hitResult = 'Normal';

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.centralFlags.some((f) => f.includes('HINTS Alert'))).toBe(true);
    expect(audit.recommendedExamSubtype).toBe('URGENT_CENTRAL_STROKE');
  });

  test('Unilateral abnormal HIT + suppressed horizontal nystagmus supports peripheral neuritis (Sections 1 & 3)', () => {
    const exam = emptyExam();
    exam.q1_1_spontaneousPresent = 'Yes';
    exam.q1_2_fastPhaseDirection = 'Left';
    exam.q1_3_fixationSuppressed = 'Yes — suppressed (peripheral sign)';
    exam.q3_1_hitResult = 'Abnormal';
    exam.q3_2_saccadeSide = 'Right';
    exam.q4_1_skewPresent = 'No';

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.centralFlags).toHaveLength(0);
    expect(audit.recommendedExamSubtype).toBe('ACUTE_PERIPHERAL_NEURITIS');
  });

  test('Skew deviation overrides Stage 1 peripheral result into EMERGENCY stroke warning (Section 4)', async () => {
    const origKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
    delete process.env.EXPO_PUBLIC_GEMINI_API_KEY;
    try {
      const exam = emptyExam();
      exam.q4_1_skewPresent = 'Yes';
      exam.q4_2_higherEye = 'Right eye higher';

      const verified = await verifyDiagnosisWithOtoneuroExam(
        baseIntake,
        provisionalNeuritis,
        exam
      );
      expect(verified.primarySubtype).toBe('URGENT_CENTRAL_STROKE');
      expect(verified.warningPriority).toBe('EMERGENCY');
      expect(verified.isCentralRedFlagTriggered).toBe(true);
      expect(verified.verificationStatus).toBe('OVERRIDDEN_CENTRAL_RED_FLAG');
    } finally {
      if (origKey !== undefined) process.env.EXPO_PUBLIC_GEMINI_API_KEY = origKey;
    }
  });

  test('Positive Dix-Hallpike torsional-vertical confirms BPPV; purely vertical flags central (Section 5)', () => {
    const bppvIntake: ClinicalIntakeRecord = {
      ...baseIntake,
      episodicOrPersistent: 'Episodic',
      episodeDuration: { minutes: '1' },
      headMovementEffect: 'Triggered',
    };

    const peripheralExam = emptyExam();
    peripheralExam.q5_1_dixHallpikePerformed = 'Yes';
    peripheralExam.q5_2_dixHallpikeResult = 'Positive — Right ear down';
    peripheralExam.q5_3_nystagmusCharacter = [
      'Torsional-vertical (upbeat + torsional toward undermost ear)',
    ];
    expect(auditOtoneurologicalExam(bppvIntake, peripheralExam).recommendedExamSubtype).toBe(
      'BPPV_CANALITHIASIS'
    );

    const centralExam = emptyExam();
    centralExam.q5_1_dixHallpikePerformed = 'Yes';
    centralExam.q5_2_dixHallpikeResult = 'Positive — Left ear down';
    centralExam.q5_3_nystagmusCharacter = ['Purely vertical (downbeat/upbeat)'];
    expect(auditOtoneurologicalExam(bppvIntake, centralExam).recommendedExamSubtype).toBe(
      'URGENT_CENTRAL_STROKE'
    );
  });

  test('Supine Roll, Fistula, Romberg, Unterberger, Cerebellar, and CN rules evaluate cleanly (Sections 6–11)', () => {
    const exam = emptyExam();
    exam.q6_1_supineRollPerformed = 'Yes';
    exam.q6_2_supineRollResult = 'Positive — Geotropic (nystagmus toward ground)';
    exam.q6_3_moreIntenseSide = 'Right';
    exam.q7_1_fistulaPerformed = 'Yes';
    exam.q7_2_fistulaResult = 'Positive — nystagmus triggered';
    exam.q7_3_fistulaNystagmusDirection = 'Vertical-torsional';
    exam.q8_1_rombergResult = 'Abnormal eyes open and closed';
    exam.q8_3_distractionEffect = 'Improves with distraction';
    exam.q9_1_unterbergerResult = 'Abnormal — rotated > 30°';
    exam.q9_2_rotationDirection = 'Right';
    exam.q10_cerebellarResult = 'Abnormal Left';
    exam.cn7 = 'Abnormal';

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.centralFlags.length).toBeGreaterThanOrEqual(3);
    expect(audit.functionalClues.length).toBe(1);
    expect(audit.peripheralFindings.some((p) => p.includes('horizontal canal BPPV'))).toBe(true);
    expect(audit.peripheralFindings.some((p) => p.includes('Fistula Test'))).toBe(true);
  });

  test('Preserves Low-FPS (<120 Hz) caveat when camera vHIT ran below 120 Hz', () => {
    const exam = emptyExam();
    exam.q3_1_hitResult = 'Normal';
    exam.cameraHitResult = {
      examId: 'cam-1',
      timestamp: new Date().toISOString(),
      achievedFps: 30,
      isLowFpsWarning: true,
      calibrationBaselineZeroDeg: 0,
      calibratedDistanceCm: 38,
      impulses: [],
      leftCanalStatus: 'normal',
      rightCanalStatus: 'normal',
      overallVorGainLeft: 0.94,
      overallVorGainRight: 0.92,
      nystagmusPresent: false,
    };

    const audit = auditOtoneurologicalExam(baseIntake, exam);
    expect(audit.lowFpsCaveats.length).toBe(1);
    expect(audit.lowFpsCaveats[0]).toContain('CANNOT rule out peripheral vestibulopathy');
  });

  test('Returns relevant cranial nerves per provisional diagnosis (Section 11)', () => {
    expect(getRelevantCranialNerves('BPPV')).toEqual(['cn3_4_6', 'cn8']);
    expect(getRelevantCranialNerves('URGENT CENTRAL / STROKE WARNING')).toEqual([
      'cn2',
      'cn3_4_6',
      'cn5',
      'cn7',
      'cn8',
      'cn9_10',
    ]);
  });
});
