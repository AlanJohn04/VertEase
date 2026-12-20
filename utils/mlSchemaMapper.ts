/**
 * Canonical Schema Mapper for VertEase 123-Feature ONNX Model (`vertigo_diagnosis.onnx`)
 *
 * Bridges camelCase React intake state (`app/AddPatient.tsx` & Neon DB `patients`)
 * AND snake_case CSV questionnaire payloads to the exact feature vocabulary
 * defined in `server/ml/models/feature_columns.json`.
 */

export interface NormalizedMLAnswers {
  age: number;
  sex: string;
  comorbidities: string[];
  presenting_symptom: string;
  onset: string;
  duration_unit: string;
  duration_value: number;
  sensation_type: string;
  episodic_or_persistent: string;
  episode_duration_unit: string;
  episode_duration_value: number;
  remission_between_episodes: string;
  triggers: string[];
  head_movement_triggered_or_aggravated: string;
  recent_head_injury: string;
  associated_complaints: string[];
  ear_symptoms_detail: string[];
  hearing_loss_laterality: string;
  hearing_loss_onset: string;
  hearing_loss_timing: string;
  hearing_loss_progression: string;
  cerebellar_symptoms_detail: string[];
  cranial_nerve_symptoms_detail: string[];
  drug_history_category: string;
  drug_history_detail: string;
  post_onset_medication: string;
}

const SINGLE_SELECT_FIELDS = [
  'sex',
  'presenting_symptom',
  'onset',
  'duration_unit',
  'sensation_type',
  'episodic_or_persistent',
  'episode_duration_unit',
  'remission_between_episodes',
  'head_movement_triggered_or_aggravated',
  'recent_head_injury',
  'hearing_loss_laterality',
  'hearing_loss_onset',
  'hearing_loss_timing',
  'hearing_loss_progression',
  'drug_history_category',
  'drug_history_detail',
  'post_onset_medication',
] as const;

function toStringArray(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim()).filter(Boolean);
  }
  const str = String(val).trim();
  if (
    !str ||
    str === 'NA' ||
    str === 'Not asked / unknown' ||
    str === 'No comorbidities' ||
    str === 'No associated complaints reported' ||
    str === 'None reported / spontaneous'
  ) {
    return [];
  }
  return str.split(';').map((s) => s.trim()).filter(Boolean);
}

function normalizeComorbidity(item: string): string {
  const lower = item.toLowerCase();
  if (lower.includes('arrhythmia') || lower.includes('arrythmia')) return 'Cardiac arrythmia';
  if (lower.includes('anemia') || lower.includes('anaemia')) return 'Anaemia';
  if (lower.includes('anxiety') || lower.includes('stress')) return 'Anxiety or stress disorders';
  if (lower.includes('autoimmune')) return 'Autoimmune disorders';
  if (lower.includes('diabetes')) return 'Diabetes';
  if (lower.includes('hypertension')) return 'Hypertension';
  if (lower.includes('migraine')) return 'Migraine';
  if (lower.includes('panic')) return 'Panic episodes';
  return item;
}

function normalizeTrigger(item: string): string | null {
  const lower = item.toLowerCase();
  if (lower.includes('head movement')) return 'Head movements';
  if (lower.includes('middle ear pressure') || lower.includes('coughing')) {
    return 'Changes in middle ear pressure (Coughing, defecation)';
  }
  if (lower.includes('air travel') || lower.includes('ascend or descend')) {
    return 'During ascend or descend in air travel';
  }
  if (lower.includes('loud sound')) return 'Loud sounds';
  if (lower.includes('visual stimuli') || lower.includes('visual')) return 'Visual Stimuli';
  if (lower.includes('anxiety') || lower.includes('stress')) return 'Anxiety or stress';
  if (lower.includes('motion sensitivity')) return 'Visual Stimuli';
  return item;
}

function normalizeAssociatedComplaint(item: string): string {
  const lower = item.toLowerCase();
  if (lower === 'ear symptoms' || lower.includes('ear symptom')) return 'Ear Symptoms';
  if (lower.includes('photophobia') || lower.includes('phonophobia')) return 'Photophobia/ phonophobia';
  if (lower.includes('cerebellar')) return 'Cerebellar symptoms';
  if (lower.includes('cranial nerve')) return 'Cranial nerve dysfunction symptoms';
  if (lower.includes('dyspnoea') || lower.includes('dyspnea')) return 'Dyspnoea';
  if (lower === 'nausea') return 'Nausea';
  if (lower === 'vomiting') return 'Vomiting';
  if (lower === 'headache') return 'Headache';
  if (lower === 'fever') return 'Fever';
  if (lower.includes('neck stiffness')) return 'Neck stiffness';
  if (lower.includes('palpitation')) return 'Palpitation';
  return item;
}

function normalizeCerebellarSymptom(item: string): string {
  const lower = item.toLowerCase();
  if (lower.includes('unsteady gait') || lower.includes('walking straight')) {
    return 'Unsteady gait/ difficulty walking straight';
  }
  if (lower.includes('dysarthria')) return 'Dysarthria';
  if (lower.includes('combing hair')) return 'Difficulty combing hair';
  if (lower.includes('weakness of limbs')) return 'Weakness of limbs';
  return item;
}

function normalizeCranialNerveSymptom(item: string): string {
  const lower = item.toLowerCase();
  if (lower.includes('blurring')) return 'Blurring of vision';
  if (lower.includes('deviation of angle of mouth')) {
    return 'Deviation of angle of mouth at rest or when asked to smile';
  }
  if (lower.includes('swallowing')) return 'Difficulty swallowing';
  if (lower.includes('diplopia')) return 'Diplopia';
  if (lower.includes('dysphonia')) return 'Dysphonia';
  if (lower.includes('loss of sensation on face')) return 'Loss of sensation on face';
  return item;
}

function normalizeDrugDetail(item: string): string {
  const lower = item.toLowerCase().trim();
  if (lower === 'gabapentin' || lower === 'gabapentine') return 'Gabapentine';
  if (lower === 'carbamazepine') return 'Carbamazepine';
  if (lower === 'phenytoin') return 'Phenytoin';
  if (lower === 'valproate') return 'Valproate';
  if (lower === 'lamotrigine') return 'Lamotrigine';
  if (lower === 'vigabatrin') return 'Vigabatrin';
  if (lower === 'oxcarbazepine') return 'Oxcarbazepine';
  if (lower === 'chlorpromazine') return 'Chlorpromazine';
  if (lower === 'haloperidol') return 'Haloperidol';
  if (lower === 'thioridazine') return 'Thioridazine';
  if (lower === 'risperidone') return 'Risperidone';
  if (lower === 'olanzapine') return 'Olanzapine';
  if (lower === 'quetiapine') return 'Quetiapine';
  if (lower === 'clozapine') return 'Clozapine';
  if (lower === 'cisplatin') return 'Cisplatin';
  if (lower === 'carboplatin') return 'Carboplatin';
  if (lower === 'aminoglycosides') return 'Aminoglycosides';
  if (lower === 'loop diuretics') return 'Loop diuretics';
  if (lower === 'quinine') return 'Quinine';
  if (lower === 'erythromycin') return 'Erythromycin';
  if (lower === 'aspirin') return 'Aspirin';
  if (lower === 'vancomycin') return 'Vancomycin';
  if (!lower || lower === 'na') return 'NA';
  return 'Others';
}

function normalizePostOnsetMedication(item: string): string {
  const lower = item.toLowerCase();
  if (lower.includes('betahistine')) return 'Betahistine';
  if (lower.includes('labyrinthine') || lower.includes('cinnarizine') || lower.includes('meclizine')) {
    return 'Labyrinthine sedatives (Cinnarizine, Meclizine, Procholorperazine, etc)';
  }
  if (lower.includes('benzodiazepine')) return 'Benzodiazepines';
  return 'None of the above';
}

function extractTotalDuration(raw: any): { unit: string; value: number } {
  if (raw.duration_unit && raw.duration_value !== undefined && raw.duration_value !== '') {
    const val = parseFloat(raw.duration_value);
    return {
      unit: String(raw.duration_unit).trim() || 'Days',
      value: Number.isFinite(val) ? val : 0,
    };
  }

  const d = raw.duration && typeof raw.duration === 'object' ? raw.duration : {};
  const years = parseFloat(d.years || '0') || 0;
  const months = parseFloat(d.months || '0') || 0;
  const days = parseFloat(d.days || '0') || 0;
  const hours = parseFloat(d.hours || '0') || 0;
  const minutes = parseFloat(d.minutes || '0') || 0;

  if (years > 0) return { unit: 'Years', value: years };
  if (months > 0) return { unit: 'Months', value: months };
  if (days > 0) return { unit: 'Days', value: days };
  if (hours > 0) return { unit: 'Hours', value: hours };
  if (minutes > 0) return { unit: 'Minutes', value: minutes };

  // Step 5 collects only Months & Years; if patient has acute vertigo (< 1 month) left as 0/blank:
  if (raw.episodicOrPersistent === 'Persistent' || raw.episodic_or_persistent === 'Persistent') {
    return { unit: 'Days', value: raw.onset === 'Sudden' ? 2 : 14 };
  }
  return { unit: 'Days', value: 3 };
}

function extractEpisodeDuration(raw: any, pattern: string, hasHeadTrigger: boolean): { unit: string; value: number } {
  if (pattern === 'Persistent') {
    return { unit: 'NA', value: 0 };
  }

  if (
    raw.episode_duration_unit &&
    raw.episode_duration_unit !== 'NA' &&
    raw.episode_duration_value !== undefined &&
    raw.episode_duration_value !== 'NA' &&
    raw.episode_duration_value !== ''
  ) {
    const val = parseFloat(raw.episode_duration_value);
    return {
      unit: String(raw.episode_duration_unit).trim(),
      value: Number.isFinite(val) ? val : 0,
    };
  }

  const ep = raw.episodeDuration && typeof raw.episodeDuration === 'object' ? raw.episodeDuration : {};
  const days = parseFloat(ep.days || '0') || 0;
  const hours = parseFloat(ep.hours || '0') || 0;
  const minutes = parseFloat(ep.minutes || '0') || 0;
  const seconds = parseFloat(ep.seconds || '0') || 0;

  if (days > 0) return { unit: 'Days', value: days };
  if (hours > 0) {
    if (hours < 1) {
      return { unit: 'Minutes', value: Math.max(1, Math.round(hours * 60)) };
    }
    return { unit: 'Hours', value: hours };
  }
  if (minutes > 0) {
    // Support fractional minutes (e.g. 0.5 min = 30s) cleanly since Step 7 removed Seconds input
    if (minutes < 1) {
      return { unit: 'Seconds', value: Math.max(1, Math.round(minutes * 60)) };
    }
    return { unit: 'Minutes', value: minutes };
  }
  if (seconds > 0) return { unit: 'Seconds', value: seconds };

  if (pattern === 'Episodic' && hasHeadTrigger) {
    return { unit: 'Seconds', value: 30 };
  }
  return { unit: pattern === 'Episodic' ? 'Minutes' : 'NA', value: pattern === 'Episodic' ? 15 : 0 };
}

/**
 * Normalizes either an `AddPatient.tsx` / Neon record or CSV-shaped payload
 * into the exact canonical schema expected by `feature_columns.json`.
 */
export function normalizePatientToMLAnswers(raw: any): NormalizedMLAnswers {
  const input = raw && typeof raw === 'object' ? { ...raw, ...(raw.medicalData || {}) } : {};

  // Age
  const parsedAge = parseFloat(input.age);
  const age = Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : 45;

  // Sex
  const rawSex = String(input.sex || '').trim();
  let sex = 'NA';
  if (/^female$/i.test(rawSex)) sex = 'Female';
  else if (/^male$/i.test(rawSex)) sex = 'Male';
  else if (/^other/i.test(rawSex)) sex = 'Others';

  // Comorbidities
  const comorbidities = toStringArray(input.comorbidities).map(normalizeComorbidity);

  // Presenting symptom
  let presenting_symptom = String(input.presenting_symptom || '').trim();
  if (!presenting_symptom) {
    if (input.isTrueVertigo === 'No') {
      if (input.nonVertigoSymptom === 'Lightheadedness') {
        presenting_symptom = 'Dizziness/ Light headedness';
      } else if (input.nonVertigoSymptom === 'Imbalance') {
        presenting_symptom = 'Unsteadiness';
      } else {
        presenting_symptom = 'Dizziness/ Light headedness';
      }
    } else if (input.isTrueVertigo === 'Yes' || input.vertigoSensation) {
      presenting_symptom = 'Vertigo';
    } else {
      presenting_symptom = 'Vertigo';
    }
  }

  // Onset
  const rawOnset = String(input.onset || '').trim();
  const onset = /^gradual$/i.test(rawOnset)
    ? 'Gradual'
    : /^sudden$/i.test(rawOnset)
    ? 'Sudden'
    : 'NA';

  // Pattern
  const rawPattern = String(input.episodic_or_persistent || input.episodicOrPersistent || '').trim();
  const episodic_or_persistent = /^persistent$/i.test(rawPattern)
    ? 'Persistent'
    : /^episodic$/i.test(rawPattern)
    ? 'Episodic'
    : 'NA';

  // Sensation
  const rawSensation = String(input.sensation_type || input.vertigoSensation || '').trim();
  let sensation_type = 'NA';
  if (/spin/i.test(rawSensation)) sensation_type = 'Spinning';
  else if (/back/i.test(rawSensation)) sensation_type = 'Back and Forth';

  // Triggers
  const rawTriggers = toStringArray(input.triggers);
  const triggerSet = new Set<string>();
  for (const t of rawTriggers) {
    const mapped = normalizeTrigger(t);
    if (mapped) triggerSet.add(mapped);
  }
  if (input.recentAirTravelOrDiving === 'Yes') {
    triggerSet.add('During ascend or descend in air travel');
  }
  const triggers = Array.from(triggerSet);
  const hasHeadTrigger = triggers.includes('Head movements');

  // Head movement effect
  const rawHm = String(
    input.head_movement_triggered_or_aggravated || input.headMovementEffect || ''
  ).trim();
  let head_movement_triggered_or_aggravated = 'NA';
  if (hasHeadTrigger || /^triggered$|^aggravated$/i.test(rawHm)) {
    if (/^triggered$/i.test(rawHm)) head_movement_triggered_or_aggravated = 'Triggered';
    else if (/^aggravated$/i.test(rawHm)) head_movement_triggered_or_aggravated = 'Aggravated';
  }

  // Head injury
  const rawInjury = String(input.recent_head_injury || input.headInjury || '').trim();
  const recent_head_injury = /^yes$/i.test(rawInjury) ? 'Yes' : 'No';

  // Durations
  const { unit: duration_unit, value: duration_value } = extractTotalDuration(input);
  const { unit: episode_duration_unit, value: episode_duration_value } = extractEpisodeDuration(
    input,
    episodic_or_persistent,
    hasHeadTrigger && head_movement_triggered_or_aggravated === 'Triggered'
  );

  // Remission
  let remission_between_episodes = 'NA';
  if (episodic_or_persistent === 'Episodic') {
    const rawRem = String(input.remission_between_episodes || input.remission || '').trim();
    if (/complete/i.test(rawRem)) remission_between_episodes = 'Complete';
    else if (/partial/i.test(rawRem)) remission_between_episodes = 'Partial with reduced severity';
  }

  // Associated complaints & sub-symptoms
  const ear_symptoms_detail = toStringArray(input.ear_symptoms_detail ?? input.earSymptoms);
  const cerebellar_symptoms_detail = toStringArray(
    input.cerebellar_symptoms_detail ?? input.cerebellumSymptoms
  ).map(normalizeCerebellarSymptom);
  const cranial_nerve_symptoms_detail = toStringArray(
    input.cranial_nerve_symptoms_detail ?? input.cranialNerveSymptoms
  ).map(normalizeCranialNerveSymptom);

  const complaintSet = new Set(
    toStringArray(input.associated_complaints ?? input.symptoms).map(normalizeAssociatedComplaint)
  );
  if (ear_symptoms_detail.length > 0) complaintSet.add('Ear Symptoms');
  if (cerebellar_symptoms_detail.length > 0) complaintSet.add('Cerebellar symptoms');
  if (cranial_nerve_symptoms_detail.length > 0) {
    complaintSet.add('Cranial nerve dysfunction symptoms');
  }
  const associated_complaints = Array.from(complaintSet);

  // Hearing loss fields
  const hasHearingLoss = ear_symptoms_detail.some((e) => e.toLowerCase() === 'hearing loss');
  let hearing_loss_laterality = 'NA';
  let hearing_loss_onset = 'NA';
  let hearing_loss_timing = 'NA';
  let hearing_loss_progression = 'NA';

  if (hasHearingLoss) {
    const rawLat = String(input.hearing_loss_laterality || input.hearingLossSide || '').trim();
    if (/unilateral\s*left/i.test(rawLat)) hearing_loss_laterality = 'Unilateral Left';
    else if (/unilateral\s*right/i.test(rawLat)) hearing_loss_laterality = 'Unilateral Right';
    else if (/bilateral/i.test(rawLat)) hearing_loss_laterality = 'Bilateral';

    const rawHlOnset = String(input.hearing_loss_onset || input.hearingLossOnset || '').trim();
    if (/sudden/i.test(rawHlOnset)) hearing_loss_onset = 'Sudden';
    else if (/insidious/i.test(rawHlOnset)) hearing_loss_onset = 'Insidious';

    const rawTiming = String(input.hearing_loss_timing || input.hearingLossDuration || '').trim();
    if (/preexisting/i.test(rawTiming)) {
      hearing_loss_timing = 'Preexisting';
    } else if (/with/i.test(rawTiming)) {
      hearing_loss_timing = 'With or Following vertigo';
    } else if (/fluctuat|complete/i.test(rawTiming)) {
      hearing_loss_timing = 'With or Following vertigo';
    }

    const rawProg = String(input.hearing_loss_progression || '').trim();
    if (/fluctuating hearing loss/i.test(rawProg)) {
      hearing_loss_progression = 'Fluctuating hearing loss';
    } else if (/fluctuat/i.test(rawProg) || /fluctuat/i.test(String(input.hearingLossDuration || ''))) {
      hearing_loss_progression = 'Fluctuating';
    } else {
      const appProg = String(input.hearingLossProgression || '').trim();
      if (/non[-\s]*progressive/i.test(rawProg || appProg)) {
        hearing_loss_progression = 'Non progressive';
      } else if (/progressive/i.test(rawProg || appProg)) {
        hearing_loss_progression = 'Progressive';
      }
    }
  }

  // Drug history
  let drug_history_category = String(input.drug_history_category || '').trim();
  let drug_history_detail = String(input.drug_history_detail || '').trim();

  if (!drug_history_category) {
    const ototoxic = toStringArray(input.ototoxicDrugs);
    const antiepileptic = toStringArray(input.antiepileptics);
    const antipsychotic = toStringArray(input.antipsychotics);

    if (ototoxic.length > 0) {
      drug_history_category = 'Ototoxic Drugs';
      drug_history_detail = normalizeDrugDetail(ototoxic[0]);
    } else if (antiepileptic.length > 0) {
      drug_history_category = 'Antiepileptics';
      drug_history_detail = normalizeDrugDetail(antiepileptic[0]);
    } else if (antipsychotic.length > 0) {
      drug_history_category = 'Antipsychotics';
      drug_history_detail = normalizeDrugDetail(antipsychotic[0]);
    } else {
      drug_history_category = 'None of the above';
      drug_history_detail = 'NA';
    }
  } else {
    drug_history_detail = drug_history_detail ? normalizeDrugDetail(drug_history_detail) : 'NA';
  }

  // Post-onset medications
  let post_onset_medication = String(input.post_onset_medication || '').trim();
  if (post_onset_medication) {
    post_onset_medication = normalizePostOnsetMedication(post_onset_medication);
  } else {
    const meds = toStringArray(input.medicationsTaken);
    if (meds.length === 0) {
      post_onset_medication = 'None of the above';
    } else {
      const nonEmpty = meds.find((m) => !/^none/i.test(m));
      post_onset_medication = nonEmpty ? normalizePostOnsetMedication(nonEmpty) : 'None of the above';
    }
  }

  return {
    age,
    sex,
    comorbidities,
    presenting_symptom,
    onset,
    duration_unit,
    duration_value,
    sensation_type,
    episodic_or_persistent,
    episode_duration_unit,
    episode_duration_value,
    remission_between_episodes,
    triggers,
    head_movement_triggered_or_aggravated,
    recent_head_injury,
    associated_complaints,
    ear_symptoms_detail,
    hearing_loss_laterality,
    hearing_loss_onset,
    hearing_loss_timing,
    hearing_loss_progression,
    cerebellar_symptoms_detail,
    cranial_nerve_symptoms_detail,
    drug_history_category,
    drug_history_detail,
    post_onset_medication,
  };
}

/**
 * Encodes either raw or pre-normalized questionnaire answers into the exact
 * Float32 feature vector matching `featureColumns`.
 * Guarantees `_NA` one-hot columns are properly set to 1.0 when a field is NA/missing.
 */
export function encodeFeaturesForModel(rawAnswers: any, featureColumns: string[]): number[] {
  const answers = normalizePatientToMLAnswers(rawAnswers);
  const vector = new Array<number>(featureColumns.length).fill(0);

  for (let i = 0; i < featureColumns.length; i++) {
    const col = featureColumns[i];

    if (col === 'age') {
      vector[i] = answers.age;
    } else if (col === 'duration_value') {
      vector[i] = answers.duration_value;
    } else if (col === 'episode_duration_value') {
      vector[i] = answers.episode_duration_value;
    } else if (col.includes('__')) {
      const sepIdx = col.indexOf('__');
      const field = col.slice(0, sepIdx) as keyof NormalizedMLAnswers;
      const expectedValue = col.slice(sepIdx + 2);
      const val = answers[field];
      if (Array.isArray(val) && val.includes(expectedValue)) {
        vector[i] = 1.0;
      }
    } else if (col.includes('_')) {
      for (const field of SINGLE_SELECT_FIELDS) {
        const prefix = `${field}_`;
        if (col.startsWith(prefix)) {
          const expectedValue = col.slice(prefix.length);
          const actualValue = String(answers[field] ?? 'NA').trim() || 'NA';
          if (actualValue === expectedValue) {
            vector[i] = 1.0;
          }
          break;
        }
      }
    }
  }

  return vector;
}
