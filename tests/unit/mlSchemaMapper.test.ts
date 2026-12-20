import fs from 'fs';
import path from 'path';
import {
  normalizePatientToMLAnswers,
  encodeFeaturesForModel,
} from '../../utils/mlSchemaMapper';

const repoRoot = path.resolve(__dirname, '../..');
const featureColumns: string[] = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'server/ml/models/feature_columns.json'), 'utf8')
);

describe('ML Schema Mapper Unit Suite', () => {
  test('Feature column metadata defines all 123 ONNX inputs', () => {
    expect(featureColumns).toHaveLength(123);
  });

  test('Sets _NA one-hot flags cleanly when conditional branches are omitted', () => {
    const vec = encodeFeaturesForModel(
      {
        age: '50',
        sex: 'Other',
        isTrueVertigo: 'Yes',
        onset: 'Sudden',
        episodicOrPersistent: 'Persistent',
        comorbidities: ['Cardiac arrhythmia'],
        medicationsTaken: ['Labyrinthine sedatives (Cinnarizine, Meclizine, Prochlorperazine, etc)'],
      },
      featureColumns
    );

    expect(vec).toHaveLength(123);
    expect(vec[featureColumns.indexOf('sex_Others')]).toBe(1);
    expect(vec[featureColumns.indexOf('episode_duration_unit_NA')]).toBe(1);
    expect(vec[featureColumns.indexOf('remission_between_episodes_NA')]).toBe(1);
    expect(vec[featureColumns.indexOf('hearing_loss_laterality_NA')]).toBe(1);
    expect(vec[featureColumns.indexOf('drug_history_detail_NA')]).toBe(1);
    expect(vec[featureColumns.indexOf('comorbidities__Cardiac arrythmia')]).toBe(1);
    expect(
      vec[
        featureColumns.indexOf(
          'post_onset_medication_Labyrinthine sedatives (Cinnarizine, Meclizine, Procholorperazine, etc)'
        )
      ]
    ).toBe(1);
  });

  test('Normalizes AddPatient camelCase options accurately (fractional minutes, spelling quirks, Step 13 HL)', () => {
    const normalized = normalizePatientToMLAnswers({
      age: '48',
      sex: 'Female',
      isTrueVertigo: 'Yes',
      onset: 'Sudden',
      episodicOrPersistent: 'Episodic',
      episodeDuration: { minutes: '0.5', hours: '' },
      triggers: ['Head movements', 'Visual stimuli'],
      headMovementEffect: 'Triggered',
      symptoms: ['Ear symptoms', 'Photophobia/phonophobia', 'Cranial nerve dysfunction'],
      earSymptoms: ['Hearing loss', 'Tinnitus'],
      hearingLossSide: 'UnilateralLeft',
      hearingLossOnset: 'Sudden',
      hearingLossDuration: 'Fluctuating',
      cranialNerveSymptoms: ['Deviation of angle of mouth'],
      antiepileptics: ['Gabapentin'],
    });

    expect(normalized.episode_duration_unit).toBe('Seconds');
    expect(normalized.episode_duration_value).toBe(30);
    expect(normalized.triggers).toContain('Visual Stimuli');
    expect(normalized.associated_complaints).toEqual(
      expect.arrayContaining([
        'Ear Symptoms',
        'Photophobia/ phonophobia',
        'Cranial nerve dysfunction symptoms',
      ])
    );
    expect(normalized.hearing_loss_laterality).toBe('Unilateral Left');
    expect(normalized.hearing_loss_progression).toBe('Fluctuating');
    expect(normalized.cranial_nerve_symptoms_detail).toContain(
      'Deviation of angle of mouth at rest or when asked to smile'
    );
    expect(normalized.drug_history_category).toBe('Antiepileptics');
    expect(normalized.drug_history_detail).toBe('Gabapentine');
  });

  test('Maps Persistent patients with acute duration=0 to Days and episodeDuration=NA', () => {
    const vec = encodeFeaturesForModel(
      {
        age: '42',
        sex: 'Male',
        isTrueVertigo: 'Yes',
        onset: 'Sudden',
        duration: { months: '0', years: '0' },
        vertigoSensation: 'Spinning',
        episodicOrPersistent: 'Persistent',
      },
      featureColumns
    );

    expect(vec[featureColumns.indexOf('duration_unit_Days')]).toBe(1);
    expect(vec[featureColumns.indexOf('duration_value')]).toBe(2);
    expect(vec[featureColumns.indexOf('episode_duration_unit_NA')]).toBe(1);
    expect(vec[featureColumns.indexOf('episode_duration_value')]).toBe(0);
    expect(vec[featureColumns.indexOf('remission_between_episodes_NA')]).toBe(1);
  });

  test('Maps BPPV positional triggers without swallowing Mens/VM aggravated cases', () => {
    const bppvVec = encodeFeaturesForModel(
      {
        age: '65',
        sex: 'Female',
        isTrueVertigo: 'Yes',
        onset: 'Sudden',
        episodicOrPersistent: 'Episodic',
        episodeDuration: { minutes: '1', hours: '0' },
        remission: 'Complete',
        triggers: ['Head movements'],
        headMovementEffect: 'Triggered',
      },
      featureColumns
    );

    expect(bppvVec[featureColumns.indexOf('head_movement_triggered_or_aggravated_Triggered')]).toBe(1);
    expect(bppvVec[featureColumns.indexOf('triggers__Head movements')]).toBe(1);
    expect(bppvVec[featureColumns.indexOf('remission_between_episodes_Complete')]).toBe(1);
  });
});
