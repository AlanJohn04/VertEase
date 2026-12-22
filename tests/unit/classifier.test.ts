import { VertigoClassifier } from '../../services/classifier/vertigoClassifier';
import { extractTiTrATEVariables } from '../../utils/intakeAdapter';
import { ClinicalIntakeRecord, TiTrATEVariables, HitExamResult } from '../../types/clinicalIntake';

const extractTiTrATEForTest = extractTiTrATEVariables;

function createMockIntake(overrides: Partial<ClinicalIntakeRecord> = {}): ClinicalIntakeRecord {
  return {
    id: 'PT1001',
    name: 'Test Patient',
    age: '55',
    sex: 'Female',
    comorbidities: [],
    otherComorbidity: '',
    isTrueVertigo: 'Yes',
    nonVertigoSymptom: '',
    onset: 'Sudden',
    duration: { months: '1', years: '0' },
    vertigoSensation: 'Spinning',
    episodicOrPersistent: 'Persistent',
    episodeDuration: {},
    remission: '',
    vertigoProgression: 'Static',
    triggers: [],
    headMovementEffect: '',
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
    ...overrides,
  };
}

function createMockTiTrATE(overrides: Partial<TiTrATEVariables> = {}): TiTrATEVariables {
  return {
    timingCategory: 'AVS',
    continuousMoreThan24h: true,
    briefTransientUnder1Min: false,
    diplopia: false,
    dysarthria: false,
    dysphagia: false,
    dysphonia: false,
    dysmetria: false,
    inabilityToStandWalkUnassisted: false,
    suddenSeverePosteriorNeckPain: false,
    alteredMentalStatus: false,
    syncopeOrNearSyncope: false,
    age60OrOlder: false,
    hypertension: false,
    diabetes: false,
    priorStrokeOrTia: false,
    anticoagulantTherapy: false,
    personalMigraineHistory: false,
    visualAuraPresent: false,
    positionalRollingInBed: false,
    positionalLyingDownOrLookingUp: false,
    orthostaticTrigger: false,
    spontaneousNoTrigger: true,
    valsalvaOrSoundTrigger: false,
    acuteUnilateralHearingLoss: false,
    fluctuatingHearingLoss: false,
    tinnitusOrAuralFullness: false,
    ...overrides,
  };
}

function createMockHit(left: 'normal' | 'impaired', right: 'normal' | 'impaired'): HitExamResult {
  return {
    examId: 'test-exam',
    timestamp: new Date().toISOString(),
    achievedFps: 120,
    isLowFpsWarning: false,
    calibrationBaselineZeroDeg: 0,
    calibratedDistanceCm: 40,
    impulses: [],
    leftCanalStatus: left,
    rightCanalStatus: right,
    overallVorGainLeft: left === 'normal' ? 0.95 : 0.55,
    overallVorGainRight: right === 'normal' ? 0.95 : 0.55,
    nystagmusPresent: false,
  };
}

describe('Vertigo Classifier Truth-Table & Safety Rules Suite', () => {
  test('Rule 1: Triggers EMERGENCY CENTRAL / STROKE WARNING on any Dangerous D red flag', () => {
    const intake = createMockIntake();
    const titrate = createMockTiTrATE({ diplopia: true }); // Dangerous D: Diplopia
    const hit = createMockHit('impaired', 'normal');

    const result = VertigoClassifier.classify(intake, titrate, hit);

    expect(result.primarySubtype).toBe('URGENT_CENTRAL_STROKE');
    expect(result.warningPriority).toBe('EMERGENCY');
    expect(result.isCentralRedFlagTriggered).toBe(true);
    expect(result.clinicalReasoning.some((r) => r.includes('Diplopia'))).toBe(true);
  });

  test('Rule 2: HINTS to INFARCT: Normal Bilateral HIT in Acute Vestibular Syndrome triggers STROKE WARNING', () => {
    const intake = createMockIntake({ episodicOrPersistent: 'Persistent', onset: 'Sudden' });
    const titrate = createMockTiTrATE({ timingCategory: 'AVS', continuousMoreThan24h: true });
    // In continuous AVS, a normal bilateral HIT is a paradoxically dangerous sign!
    const hit = createMockHit('normal', 'normal');

    const result = VertigoClassifier.classify(intake, titrate, hit);

    expect(result.primarySubtype).toBe('URGENT_CENTRAL_STROKE');
    expect(result.warningPriority).toBe('EMERGENCY');
    expect(result.clinicalReasoning.some((r) => r.includes('Normal Head Impulse'))).toBe(true);
  });

  test('Rule 3: Acute Peripheral Neuritis: Continuous vertigo + Unilateral Impaired HIT without hearing loss', () => {
    const intake = createMockIntake({ episodicOrPersistent: 'Persistent' });
    const titrate = createMockTiTrATE({ timingCategory: 'AVS', acuteUnilateralHearingLoss: false });
    const hit = createMockHit('impaired', 'normal'); // Left impaired

    const result = VertigoClassifier.classify(intake, titrate, hit);

    expect(result.primarySubtype).toBe('ACUTE_PERIPHERAL_NEURITIS');
    expect(result.isCentralRedFlagTriggered).toBe(false);
    expect(result.summaryTitle).toBe('Acute Vestibular Neuritis');
  });

  test('Rule 4: Acute Labyrinthitis: Continuous vertigo + Unilateral Impaired HIT + Acute Hearing Loss', () => {
    const intake = createMockIntake({ episodicOrPersistent: 'Persistent', earSymptoms: ['Hearing loss'] });
    const titrate = createMockTiTrATE({ timingCategory: 'AVS', acuteUnilateralHearingLoss: true });
    const hit = createMockHit('normal', 'impaired'); // Right impaired

    const result = VertigoClassifier.classify(intake, titrate, hit);

    expect(result.primarySubtype).toBe('ACUTE_PERIPHERAL_LABYRINTHITIS');
    expect(result.summaryTitle).toBe('Acute Labyrinthitis');
  });

  test('Rule 5: BPPV: Brief positional spells + Normal interictal HIT', () => {
    const intake = createMockIntake({ episodicOrPersistent: 'Episodic', triggers: ['Head movements'] });
    const titrate = createMockTiTrATE({
      timingCategory: 'EVS_triggered',
      continuousMoreThan24h: false,
      briefTransientUnder1Min: true,
      positionalRollingInBed: true,
    });
    const hit = createMockHit('normal', 'normal');

    const result = VertigoClassifier.classify(intake, titrate, hit);

    expect(result.primarySubtype).toBe('BPPV_CANALITHIASIS');
    expect(result.recommendedActions.some((a) => a.includes('Dix-Hallpike'))).toBe(true);
  });

  test('Rule 6: Ménières Pattern: Recurrent episodic + fluctuating hearing loss & tinnitus', () => {
    const intake = createMockIntake({
      episodicOrPersistent: 'Episodic',
      earSymptoms: ['Hearing loss', 'Tinnitus', 'Aural fullness'],
      hearingLossDuration: 'Fluctuating',
    });
    const titrate = createMockTiTrATE({
      timingCategory: 'EVS_spontaneous',
      continuousMoreThan24h: false,
      fluctuatingHearingLoss: true,
      tinnitusOrAuralFullness: true,
      personalMigraineHistory: false,
    });

    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('MENIERES_DISEASE');
    expect(result.summaryTitle).toContain("Ménière's");
  });

  test('Rule 7: Vestibular Migraine Pattern: Recurrent episodic + migraine history & photophobia', () => {
    const intake = createMockIntake({
      episodicOrPersistent: 'Episodic',
      comorbidities: ['Migraine'],
      symptoms: ['Photophobia/phonophobia', 'Headache'],
    });
    const titrate = createMockTiTrATE({
      timingCategory: 'EVS_spontaneous',
      continuousMoreThan24h: false,
      personalMigraineHistory: true,
      visualAuraPresent: true,
    });

    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('VESTIBULAR_MIGRAINE');
    expect(result.summaryTitle).toContain('Vestibular Migraine');
  });

  test('Rule 8: Non-vestibular presyncope when isTrueVertigo is No', () => {
    const intake = createMockIntake({ isTrueVertigo: 'No', nonVertigoSymptom: 'Lightheadedness' });
    const titrate = createMockTiTrATE({ timingCategory: 'unclear', continuousMoreThan24h: false });

    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('NON_VESTIBULAR_PRESYNCOPE');
    expect(result.summaryTitle).toContain('Non-Vestibular');
  });

  test("Rule 9: Meniere's with Head movements Aggravated and multi-hour spells is NOT misclassified as BPPV", () => {
    const intake = createMockIntake({
      episodicOrPersistent: 'Episodic',
      episodeDuration: { hours: '3', minutes: '0' },
      triggers: ['Head movements'],
      headMovementEffect: 'Aggravated',
      earSymptoms: ['Hearing loss', 'Tinnitus', 'Aural fullness'],
      hearingLossDuration: 'Fluctuating',
    });
    const titrate = extractTiTrATEForTest(intake);
    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('MENIERES_DISEASE');
  });

  test('Rule 10: Vestibular Migraine with Head movements Aggravated and 4h episodes classifies as Vestibular Migraine', () => {
    const intake = createMockIntake({
      episodicOrPersistent: 'Episodic',
      episodeDuration: { hours: '4', minutes: '0' },
      comorbidities: ['Migraine'],
      triggers: ['Head movements', 'Visual stimuli'],
      headMovementEffect: 'Aggravated',
      symptoms: ['Headache', 'Photophobia/phonophobia'],
    });
    const titrate = extractTiTrATEForTest(intake);
    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('VESTIBULAR_MIGRAINE');
  });

  test('Rule 11: Chronic gradual persistent vertigo classifies as CVS pattern instead of Acute Neuritis', () => {
    const intake = createMockIntake({
      onset: 'Gradual',
      episodicOrPersistent: 'Persistent',
      duration: { months: '8', years: '0' },
      triggers: ['Visual stimuli', 'Anxiety or stress'],
    });
    const titrate = extractTiTrATEForTest(intake);
    const result = VertigoClassifier.classify(intake, titrate);

    expect(result.primarySubtype).toBe('INCONCLUSIVE_FURTHER_WORKUP');
    expect(result.summaryTitle).toContain('Chronic Vestibular Syndrome');
    expect(result.isCentralRedFlagTriggered).toBe(false);
  });
});

