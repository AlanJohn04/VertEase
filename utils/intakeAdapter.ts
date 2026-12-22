import { ClinicalIntakeRecord, TiTrATEVariables } from '../types/clinicalIntake';

/**
 * Adapts raw AddPatient form state into a standardized ClinicalIntakeRecord.
 */
export function adaptFormDataToClinicalIntake(formData: any): ClinicalIntakeRecord {
  return {
    id: formData.id || '',
    name: formData.name || '',
    email: formData.email || '',
    patientId: formData.patientId || formData.id || '',
    age: formData.age || '',
    sex: formData.sex || '',
    comorbidities: Array.isArray(formData.comorbidities) ? formData.comorbidities : [],
    otherComorbidity: formData.otherComorbidity || '',
    isTrueVertigo: formData.isTrueVertigo || '',
    nonVertigoSymptom: formData.nonVertigoSymptom || '',
    onset: formData.onset || '',
    duration: formData.duration || {},
    vertigoSensation: formData.vertigoSensation || '',
    episodicOrPersistent: formData.episodicOrPersistent || '',
    episodeDuration: formData.episodeDuration || {},
    remission: formData.remission || '',
    vertigoProgression: formData.vertigoProgression || '',
    triggers: Array.isArray(formData.triggers) ? formData.triggers : [],
    headMovementEffect: formData.headMovementEffect || '',
    headInjury: formData.headInjury || '',
    recentAirTravelOrDiving: formData.recentAirTravelOrDiving || '',
    earMastoidSurgery: formData.earMastoidSurgery || '',
    previousVertigoDiagnosis: formData.previousVertigoDiagnosis || '',
    previousVertigoDiagnosisDetails: formData.previousVertigoDiagnosisDetails || '',
    symptoms: Array.isArray(formData.symptoms) ? formData.symptoms : [],
    earSymptoms: Array.isArray(formData.earSymptoms) ? formData.earSymptoms : [],
    hearingLossSide: formData.hearingLossSide || '',
    hearingLossOnset: formData.hearingLossOnset || '',
    hearingLossDuration: formData.hearingLossDuration || '',
    hearingLossProgression: formData.hearingLossProgression || '',
    cerebellumSymptoms: Array.isArray(formData.cerebellumSymptoms) ? formData.cerebellumSymptoms : [],
    cranialNerveSymptoms: Array.isArray(formData.cranialNerveSymptoms) ? formData.cranialNerveSymptoms : [],
    antiepileptics: Array.isArray(formData.antiepileptics) ? formData.antiepileptics : [],
    antipsychotics: Array.isArray(formData.antipsychotics) ? formData.antipsychotics : [],
    ototoxicDrugs: Array.isArray(formData.ototoxicDrugs) ? formData.ototoxicDrugs : [],
    medicationsTaken: Array.isArray(formData.medicationsTaken) ? formData.medicationsTaken : [],
    otherMedications: formData.otherMedications || '',
    hasTreatmentHistory: formData.hasTreatmentHistory || '',
    treatmentHistory: formData.treatmentHistory || '',
    hasAdditionalInfo: formData.hasAdditionalInfo || '',
    additionalInfo: formData.additionalInfo || '',
    cause: formData.cause || '',
    vertigo: formData.vertigo || '',
  };
}

/**
 * Extracts available TiTrATE variables from 16-step intake, identifying what is collected vs missing.
 */
export function extractTiTrATEVariables(
  intake: ClinicalIntakeRecord,
  supplementOverrides?: Partial<TiTrATEVariables>
): TiTrATEVariables {
  const ageNum = parseInt(intake.age, 10) || 0;
  const isPersistent = intake.episodicOrPersistent === 'Persistent';
  const isEpisodic = intake.episodicOrPersistent === 'Episodic';

  // Total duration in months (Step 5 primarily captures months and years)
  const durYears = parseFloat(intake.duration?.years || '0') || 0;
  const durMonths = parseFloat(intake.duration?.months || '0') || 0;
  const totalDurationMonths = durYears * 12 + durMonths;

  // Episode duration check (Step 7 captures minutes and hours; seconds/days supported for backwards compat)
  const epDays = parseFloat(intake.episodeDuration?.days || '0') || 0;
  const epHours = parseFloat(intake.episodeDuration?.hours || '0') || 0;
  const epMin = parseFloat(intake.episodeDuration?.minutes || '0') || 0;
  const epSec = parseFloat(intake.episodeDuration?.seconds || '0') || 0;
  const totalEpisodeMinutes = epDays * 1440 + epHours * 60 + epMin + epSec / 60;

  // Brief positional spell check: <= 1 min explicitly, OR <= 2 min when triggered by head movement
  // (accounts for Step 7 removing Seconds input so clinicians enter 1 minute for BPPV)
  const hasHeadMovements = intake.triggers.includes('Head movements');
  const isHeadMovementTriggered = hasHeadMovements && intake.headMovementEffect === 'Triggered';
  const isBrief =
    isEpisodic &&
    ((totalEpisodeMinutes > 0 && totalEpisodeMinutes <= 1.0) ||
      (isHeadMovementTriggered && totalEpisodeMinutes <= 2.0));

  // Dangerous D checks from step 13
  const hasDiplopia = intake.cranialNerveSymptoms.includes('Diplopia');
  const hasDysarthria = intake.cerebellumSymptoms.includes('Dysarthria');
  const hasDysphagia = intake.cranialNerveSymptoms.includes('Difficulty swallowing');
  const hasDysphonia = intake.cranialNerveSymptoms.includes('Dysphonia');
  const hasDysmetria = intake.cerebellumSymptoms.includes('Difficulty combing hair');
  const hasGaitAtaxia = intake.cerebellumSymptoms.some((s) =>
    s.toLowerCase().includes('unsteady gait')
  );
  const hasLimbWeakness = intake.cerebellumSymptoms.includes('Weakness of limbs');

  // Triggers
  const hasValsalvaSound =
    intake.triggers.some((t) => t.toLowerCase().includes('middle ear pressure')) ||
    intake.triggers.includes('Loud sounds');

  // Otologic
  const hasHearingLoss = intake.earSymptoms.includes('Hearing loss');
  const hlSide = String(intake.hearingLossSide || '');
  const isSuddenUnilateralHL =
    hasHearingLoss &&
    intake.hearingLossOnset === 'Sudden' &&
    (hlSide === 'UnilateralRight' ||
      hlSide === 'UnilateralLeft' ||
      hlSide === 'Unilateral Right' ||
      hlSide === 'Unilateral Left');
  const isFluctuatingHL =
    String(intake.hearingLossDuration || '').toLowerCase().includes('fluctuat') ||
    String(intake.hearingLossProgression || '').toLowerCase().includes('fluctuat');
  const hasTinnitusOrFullness =
    intake.earSymptoms.includes('Tinnitus') || intake.earSymptoms.includes('Aural fullness');

  // Baseline Timing: distinguish Acute Vestibular Syndrome (AVS) vs Chronic Vestibular Syndrome (CVS)
  let timingCategory: TiTrATEVariables['timingCategory'] = 'unclear';
  if (isPersistent) {
    if (intake.onset === 'Gradual' && totalDurationMonths >= 1) {
      timingCategory = 'CVS';
    } else if (intake.onset === 'Sudden' || totalDurationMonths < 1) {
      timingCategory = 'AVS';
    } else {
      timingCategory = 'CVS';
    }
  } else if (isEpisodic && (isHeadMovementTriggered || hasValsalvaSound)) {
    timingCategory = 'EVS_triggered';
  } else if (isEpisodic) {
    timingCategory = 'EVS_spontaneous';
  }

  const base: TiTrATEVariables = {
    timingCategory,
    continuousMoreThan24h: isPersistent && timingCategory !== 'CVS',
    briefTransientUnder1Min: isBrief,

    diplopia: hasDiplopia,
    dysarthria: hasDysarthria,
    dysphagia: hasDysphagia,
    dysphonia: hasDysphonia,
    dysmetria: hasDysmetria,
    inabilityToStandWalkUnassisted: hasLimbWeakness && hasGaitAtaxia,
    suddenSeverePosteriorNeckPain: false, // Supplementary question
    alteredMentalStatus: false,
    syncopeOrNearSyncope: false,

    age60OrOlder: ageNum >= 60,
    hypertension: intake.comorbidities.includes('Hypertension'),
    diabetes: intake.comorbidities.includes('Diabetes'),
    priorStrokeOrTia: false, // Supplementary question
    anticoagulantTherapy: false, // Supplementary question
    personalMigraineHistory: intake.comorbidities.includes('Migraine'),
    visualAuraPresent: intake.symptoms.some((s) =>
      s.toLowerCase().includes('photophobia')
    ),

    // Strictly distinguish Triggered (BPPV) from merely Aggravated (Neuritis / VM / Meniere's)
    positionalRollingInBed: isHeadMovementTriggered,
    positionalLyingDownOrLookingUp:
      isHeadMovementTriggered || (hasHeadMovements && isEpisodic && totalEpisodeMinutes > 0 && totalEpisodeMinutes <= 2),
    orthostaticTrigger: false, // Supplementary question
    spontaneousNoTrigger: intake.triggers.length === 0,
    valsalvaOrSoundTrigger: hasValsalvaSound,

    acuteUnilateralHearingLoss: isSuddenUnilateralHL,
    fluctuatingHearingLoss: isFluctuatingHL,
    tinnitusOrAuralFullness: hasTinnitusOrFullness,
  };

  return {
    ...base,
    ...(supplementOverrides || {}),
  };
}
