import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  HitExamResult,
  OcularCameraObservation,
  OtoneurologicalExamRecord,
} from '../../types/clinicalIntake';
import { getRelevantCranialNerves } from '../../services/ai/otoneuroVerification';
import { HitCameraCaptureModal } from './HitCameraCaptureModal';
import { OcularCameraAssistant } from './OcularCameraAssistant';

interface OtoneurologicalExamModalProps {
  visible: boolean;
  provisionalTitle: string;
  isVerifying?: boolean;
  onClose: () => void;
  onSubmitVerification: (exam: OtoneurologicalExamRecord) => void;
}

const createInitialExam = (): OtoneurologicalExamRecord => ({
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

const CN_DEFS: Array<{
  key: 'cn2' | 'cn3_4_6' | 'cn5' | 'cn7' | 'cn8' | 'cn9_10';
  label: string;
}> = [
  { key: 'cn2', label: 'CN II (Optic / Visual Fields)' },
  { key: 'cn3_4_6', label: 'CN III/IV/VI (Ocular Motor)' },
  { key: 'cn5', label: 'CN V (Trigeminal / Facial Sensation)' },
  { key: 'cn7', label: 'CN VII (Facial Nerve)' },
  { key: 'cn8', label: 'CN VIII (Vestibulocochlear)' },
  { key: 'cn9_10', label: 'CN IX/X (Glossopharyngeal / Vagus)' },
];

export const OtoneurologicalExamModal: React.FC<OtoneurologicalExamModalProps> = ({
  visible,
  provisionalTitle,
  isVerifying = false,
  onClose,
  onSubmitVerification,
}) => {
  const [exam, setExam] = useState<OtoneurologicalExamRecord>(createInitialExam);
  const [showAllCns, setShowAllCns] = useState(false);
  const [showVhitCamera, setShowVhitCamera] = useState(false);
  const [ocularSection, setOcularSection] = useState<
    'spontaneous_nystagmus' | 'gaze_evoked_nystagmus' | 'test_of_skew' | null
  >(null);

  const relevantCns = useMemo(
    () => getRelevantCranialNerves(provisionalTitle),
    [provisionalTitle]
  );

  const displayedCns = showAllCns
    ? CN_DEFS
    : CN_DEFS.filter((cn) => relevantCns.includes(cn.key));

  const setField = <K extends keyof OtoneurologicalExamRecord>(
    key: K,
    value: OtoneurologicalExamRecord[K]
  ) => {
    setExam((prev) => ({ ...prev, [key]: value }));
  };

  const toggleMulti = (key: 'q2_2_gazeDirections' | 'q5_3_nystagmusCharacter', value: string) => {
    setExam((prev) => {
      const list = prev[key];
      const next = list.includes(value) ? list.filter((i) => i !== value) : [...list, value];
      return { ...prev, [key]: next };
    });
  };

  const handleVhitComplete = (result: HitExamResult) => {
    setShowVhitCamera(false);
    const leftImp = result.leftCanalStatus === 'impaired';
    const rightImp = result.rightCanalStatus === 'impaired';

    let hitResult: OtoneurologicalExamRecord['q3_1_hitResult'] = '';
    let side: OtoneurologicalExamRecord['q3_2_saccadeSide'] = '';

    if (leftImp && rightImp) {
      hitResult = 'Abnormal';
      side = 'Both sides';
    } else if (leftImp) {
      hitResult = 'Abnormal';
      side = 'Left';
    } else if (rightImp) {
      hitResult = 'Abnormal';
      side = 'Right';
    } else if (result.leftCanalStatus === 'normal' && result.rightCanalStatus === 'normal') {
      hitResult = 'Normal';
    }

    setExam((prev) => ({
      ...prev,
      q3_1_hitResult: hitResult || prev.q3_1_hitResult,
      q3_2_saccadeSide: side,
      q3_cameraHitSource: 'camera_ai',
      cameraHitResult: result,
    }));
  };

  const handleOcularCapture = (obs: OcularCameraObservation) => {
    setExam((prev) => {
      const filtered = (prev.cameraObservations || []).filter((o) => o.section !== obs.section);
      return { ...prev, cameraObservations: [...filtered, obs] };
    });
  };

  const getObs = (section: OcularCameraObservation['section']) =>
    (exam.cameraObservations || []).find((o) => o.section === section);

  const renderChipRow = <T extends string>(
    options: readonly T[],
    selected: T | '',
    onSelect: (val: T) => void,
    warnValues: string[] = []
  ) => (
    <View style={styles.chipRow}>
      {options.map((opt) => {
        const isActive = selected === opt;
        const isWarn = warnValues.includes(opt);
        return (
          <TouchableOpacity
            key={opt}
            style={[
              styles.chip,
              isActive && (isWarn ? styles.chipActiveWarn : styles.chipActive),
            ]}
            onPress={() => onSelect(opt)}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.chipText,
                isActive && (isWarn ? styles.chipTextWarn : styles.chipTextActive),
              ]}
            >
              {opt}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderMultiChipRow = (
    options: string[],
    selectedList: string[],
    onToggle: (val: string) => void
  ) => (
    <View style={styles.chipRow}>
      {options.map((opt) => {
        const isActive = selectedList.includes(opt);
        return (
          <TouchableOpacity
            key={opt}
            style={[styles.chip, isActive && styles.chipActive]}
            onPress={() => onToggle(opt)}
            activeOpacity={0.75}
          >
            <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
              {isActive ? '✓ ' : ''}
              {opt}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderObsSummary = (obs?: OcularCameraObservation) => {
    if (!obs) return null;
    return (
      <View style={styles.obsCard}>
        <Text style={styles.obsTitle}>
          Camera AI Captured ({obs.achievedFps} Hz, {obs.durationSec}s, {obs.sampleCount} frames)
        </Text>
        <Text style={styles.obsBody}>
          H-Range: {obs.horizontalGazeRangeDeg}° | V-Range: {obs.verticalGazeRangeDeg}° | Rapid shifts: {obs.rapidGazeTransitions}
          {obs.section === 'test_of_skew' ? ` | Covers: ${obs.coverEventsDetected}` : ''}
        </Text>
        <Text style={styles.obsNote}>{obs.note}</Text>
      </View>
    );
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent={false}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Otoneurological Examination Verification</Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              Verifying Stage 1 Gemini Result: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{provisionalTitle}</Text>
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close-circle" size={26} color="#64748B" />
          </TouchableOpacity>
        </View>

        <View style={styles.disclaimerStrip}>
          <Ionicons name="information-circle-outline" size={16} color="#00796B" style={{ marginRight: 6 }} />
          <Text style={styles.disclaimerStripText}>
            Decision Support Only — This tool is intended for clinician assistance and does not replace comprehensive medical judgment or neuro-otologic consultation.
          </Text>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {/* SECTION 1 — SPONTANEOUS NYSTAGMUS */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Section 1 — Spontaneous Nystagmus</Text>
              <TouchableOpacity
                style={styles.camBtn}
                onPress={() => setOcularSection('spontaneous_nystagmus')}
              >
                <Ionicons name="videocam" size={14} color="#00796B" style={{ marginRight: 4 }} />
                <Text style={styles.camBtnText}>Camera AI</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHint}>Examine in primary gaze preferably using Frenzel glasses.</Text>
            {renderObsSummary(getObs('spontaneous_nystagmus'))}

            <Text style={styles.qLabel}>Q1.1 Is spontaneous nystagmus present?</Text>
            {renderChipRow(['Yes', 'No'] as const, exam.q1_1_spontaneousPresent, (v) => {
              setField('q1_1_spontaneousPresent', v);
              if (v === 'No') {
                setField('q1_2_fastPhaseDirection', '');
                setField('q1_3_fixationSuppressed', '');
              }
            })}

            {exam.q1_1_spontaneousPresent === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q1.2 Direction of fast phase?</Text>
                {renderChipRow(
                  [
                    'Right',
                    'Left',
                    'Bidirectional',
                    'Direction-changing',
                    'Upbeat (vertical)',
                    'Downbeat (vertical)',
                    'Torsional',
                  ] as const,
                  exam.q1_2_fastPhaseDirection,
                  (v) => setField('q1_2_fastPhaseDirection', v),
                  ['Bidirectional', 'Direction-changing', 'Upbeat (vertical)', 'Downbeat (vertical)']
                )}

                <Text style={[styles.qLabel, { marginTop: 10 }]}>
                  Q1.3 Is nystagmus suppressed by visual fixation?
                </Text>
                {renderChipRow(
                  [
                    'Yes — suppressed (peripheral sign)',
                    'No — persists with fixation (central)',
                    'Partially suppressed',
                  ] as const,
                  exam.q1_3_fixationSuppressed,
                  (v) => setField('q1_3_fixationSuppressed', v),
                  ['No — persists with fixation (central)']
                )}
              </View>
            )}
          </View>

          {/* SECTION 2 — GAZE-EVOKED NYSTAGMUS */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Section 2 — Gaze-Evoked Nystagmus (GEN)</Text>
              <TouchableOpacity
                style={styles.camBtn}
                onPress={() => setOcularSection('gaze_evoked_nystagmus')}
              >
                <Ionicons name="videocam" size={14} color="#00796B" style={{ marginRight: 4 }} />
                <Text style={styles.camBtnText}>Camera AI</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHint}>Look 30° in each direction; observe both eyes.</Text>
            {renderObsSummary(getObs('gaze_evoked_nystagmus'))}

            <Text style={styles.qLabel}>Q2.1 Is gaze-evoked nystagmus present?</Text>
            {renderChipRow(['Yes', 'No'] as const, exam.q2_1_genPresent, (v) => {
              setField('q2_1_genPresent', v);
              if (v === 'No') {
                setField('q2_2_gazeDirections', []);
                setField('q2_3_dissociatedNystagmus', '');
                setField('q2_4_reboundNystagmus', '');
              }
            })}

            {exam.q2_1_genPresent === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q2.2 In which gaze direction(s)?</Text>
                {renderMultiChipRow(
                  [
                    'Right gaze',
                    'Left gaze',
                    'Upward gaze',
                    'Downward gaze',
                    'Bilateral (both horizontal)',
                  ],
                  exam.q2_2_gazeDirections,
                  (v) => toggleMulti('q2_2_gazeDirections', v)
                )}

                <Text style={[styles.qLabel, { marginTop: 10 }]}>
                  Q2.3 Is there dissociated nystagmus? (one eye beats more than the other)
                </Text>
                {renderChipRow(
                  ['Yes', 'No'] as const,
                  exam.q2_3_dissociatedNystagmus,
                  (v) => setField('q2_3_dissociatedNystagmus', v),
                  ['Yes']
                )}

                <Text style={[styles.qLabel, { marginTop: 10 }]}>
                  Q2.4 Rebound nystagmus on return to primary position? (hold 15s, return to center)
                </Text>
                {renderChipRow(
                  ['Yes', 'No'] as const,
                  exam.q2_4_reboundNystagmus,
                  (v) => setField('q2_4_reboundNystagmus', v),
                  ['Yes']
                )}
              </View>
            )}
          </View>

          {/* SECTION 3 — HEAD IMPULSE TEST (HIT) */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Section 3 — Head Impulse Test (HIT)</Text>
              <TouchableOpacity style={styles.camBtnPrimary} onPress={() => setShowVhitCamera(true)}>
                <Ionicons name="videocam" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.camBtnPrimaryText}>Run Camera vHIT</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHint}>Rapid horizontal head thrust; watch for catch-up saccade.</Text>

            {exam.cameraHitResult && (
              <View style={styles.obsCard}>
                <Text style={styles.obsTitle}>
                  Camera vHIT ({exam.cameraHitResult.achievedFps} Hz) — Left: {exam.cameraHitResult.leftCanalStatus} (Gain {exam.cameraHitResult.overallVorGainLeft}) | Right: {exam.cameraHitResult.rightCanalStatus} (Gain {exam.cameraHitResult.overallVorGainRight})
                </Text>
                {exam.cameraHitResult.isLowFpsWarning && (
                  <Text style={[styles.obsNote, { color: '#92400E', fontWeight: '700' }]}>
                    ⚠️ Low-FPS (&lt;120 Hz): Covert saccades cannot be excluded; normal result CANNOT rule out peripheral vestibulopathy.
                  </Text>
                )}
              </View>
            )}

            <Text style={styles.qLabel}>Q3.1 Head Impulse Test result?</Text>
            {renderChipRow(['Normal', 'Abnormal'] as const, exam.q3_1_hitResult, (v) => {
              setExam((prev) => ({
                ...prev,
                q3_1_hitResult: v,
                q3_2_saccadeSide: v === 'Normal' ? '' : prev.q3_2_saccadeSide,
                q3_cameraHitSource:
                  prev.cameraHitResult ? 'camera_plus_override' : 'clinician_manual',
                q3_overrideTimestamp: prev.cameraHitResult ? new Date().toISOString() : prev.q3_overrideTimestamp,
              }));
            })}

            {exam.q3_1_hitResult === 'Abnormal' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q3.2 Catch-up saccade on which side?</Text>
                {renderChipRow(['Right', 'Left', 'Both sides'] as const, exam.q3_2_saccadeSide, (v) =>
                  setExam((prev) => ({
                    ...prev,
                    q3_2_saccadeSide: v,
                    q3_cameraHitSource:
                      prev.cameraHitResult ? 'camera_plus_override' : 'clinician_manual',
                    q3_overrideTimestamp: prev.cameraHitResult ? new Date().toISOString() : prev.q3_overrideTimestamp,
                  }))
                )}
              </View>
            )}
          </View>

          {/* SECTION 4 — TEST OF SKEW */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Section 4 — Test of Skew</Text>
              <TouchableOpacity
                style={styles.camBtn}
                onPress={() => setOcularSection('test_of_skew')}
              >
                <Ionicons name="videocam" size={14} color="#00796B" style={{ marginRight: 4 }} />
                <Text style={styles.camBtnText}>Camera AI</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHint}>Alternate cover test — look for vertical corrective movement.</Text>
            {renderObsSummary(getObs('test_of_skew'))}

            <Text style={styles.qLabel}>Q4.1 Is skew deviation present?</Text>
            {renderChipRow(
              ['Yes', 'No'] as const,
              exam.q4_1_skewPresent,
              (v) => {
                setField('q4_1_skewPresent', v);
                if (v === 'No') setField('q4_2_higherEye', '');
              },
              ['Yes']
            )}

            {exam.q4_1_skewPresent === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q4.2 Higher eye on which side?</Text>
                {renderChipRow(
                  ['Right eye higher', 'Left eye higher'] as const,
                  exam.q4_2_higherEye,
                  (v) => setField('q4_2_higherEye', v),
                  ['Right eye higher', 'Left eye higher']
                )}
              </View>
            )}
          </View>

          {/* SECTION 5 — DIX-HALLPIKE MANOEUVRE */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 5 — Dix-Hallpike Manoeuvre</Text>
            <Text style={styles.sectionHint}>Posterior canal test for suspected BPPV.</Text>

            <Text style={styles.qLabel}>Q5.1 Was Dix-Hallpike performed?</Text>
            {renderChipRow(['Yes', 'No'] as const, exam.q5_1_dixHallpikePerformed, (v) => {
              setField('q5_1_dixHallpikePerformed', v);
              if (v === 'No') {
                setField('q5_2_dixHallpikeResult', '');
                setField('q5_3_nystagmusCharacter', []);
                setField('q5_3_latency', '');
                setField('q5_3_fatigable', '');
              }
            })}

            {exam.q5_1_dixHallpikePerformed === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q5.2 Result of Dix-Hallpike?</Text>
                {renderChipRow(
                  [
                    'Negative bilaterally',
                    'Positive — Right ear down',
                    'Positive — Left ear down',
                    'Positive — bilateral',
                  ] as const,
                  exam.q5_2_dixHallpikeResult,
                  (v) => {
                    setField('q5_2_dixHallpikeResult', v);
                    if (v === 'Negative bilaterally') {
                      setField('q5_3_nystagmusCharacter', []);
                      setField('q5_3_latency', '');
                      setField('q5_3_fatigable', '');
                    }
                  }
                )}

                {exam.q5_2_dixHallpikeResult.startsWith('Positive') && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={styles.qLabel}>Q5.3 Character of triggered nystagmus?</Text>
                    {renderMultiChipRow(
                      [
                        'Torsional-vertical (upbeat + torsional toward undermost ear)',
                        'Purely vertical (downbeat/upbeat)',
                        'Purely horizontal',
                      ],
                      exam.q5_3_nystagmusCharacter,
                      (v) => toggleMulti('q5_3_nystagmusCharacter', v)
                    )}

                    <Text style={[styles.qLabel, { marginTop: 8 }]}>Latency:</Text>
                    {renderChipRow(['Present', 'Absent'] as const, exam.q5_3_latency, (v) =>
                      setField('q5_3_latency', v)
                    )}

                    <Text style={[styles.qLabel, { marginTop: 8 }]}>Fatigable on repeat testing:</Text>
                    {renderChipRow(['Present', 'Absent'] as const, exam.q5_3_fatigable, (v) =>
                      setField('q5_3_fatigable', v)
                    )}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* SECTION 6 — SUPINE ROLL TEST */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 6 — Supine Roll Test</Text>
            <Text style={styles.sectionHint}>Horizontal canal BPPV test.</Text>

            <Text style={styles.qLabel}>Q6.1 Was Supine Roll Test performed?</Text>
            {renderChipRow(['Yes', 'Not performed'] as const, exam.q6_1_supineRollPerformed, (v) => {
              setField('q6_1_supineRollPerformed', v);
              if (v === 'Not performed') {
                setField('q6_2_supineRollResult', '');
                setField('q6_3_moreIntenseSide', '');
              }
            })}

            {exam.q6_1_supineRollPerformed === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q6.2 Result of Supine Roll Test?</Text>
                {renderChipRow(
                  [
                    'Negative bilaterally',
                    'Positive — Geotropic (nystagmus toward ground)',
                    'Positive — Ageotropic (nystagmus toward ceiling)',
                  ] as const,
                  exam.q6_2_supineRollResult,
                  (v) => {
                    setField('q6_2_supineRollResult', v);
                    if (v === 'Negative bilaterally') setField('q6_3_moreIntenseSide', '');
                  }
                )}

                {exam.q6_2_supineRollResult.startsWith('Positive') && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.qLabel}>
                      Q6.3 More intense nystagmus with head turned to which side?
                    </Text>
                    {renderChipRow(
                      ['Right', 'Left', 'Equal both sides'] as const,
                      exam.q6_3_moreIntenseSide,
                      (v) => setField('q6_3_moreIntenseSide', v)
                    )}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* SECTION 7 — FISTULA TEST */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 7 — Fistula Test</Text>
            <Text style={styles.sectionHint}>
              Tragal compression / Politzer balloon / Valsalva / Toynbee.
            </Text>

            <Text style={styles.qLabel}>Q7.1 Fistula test performed?</Text>
            {renderChipRow(['Yes', 'Not performed'] as const, exam.q7_1_fistulaPerformed, (v) => {
              setField('q7_1_fistulaPerformed', v);
              if (v === 'Not performed') {
                setField('q7_2_fistulaResult', '');
                setField('q7_3_fistulaNystagmusDirection', '');
              }
            })}

            {exam.q7_1_fistulaPerformed === 'Yes' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q7.2 Result on pressure application?</Text>
                {renderChipRow(
                  [
                    'Negative',
                    'Positive — vertigo triggered',
                    'Positive — nystagmus triggered',
                  ] as const,
                  exam.q7_2_fistulaResult,
                  (v) => {
                    setField('q7_2_fistulaResult', v);
                    if (v === 'Negative') setField('q7_3_fistulaNystagmusDirection', '');
                  }
                )}

                {exam.q7_2_fistulaResult.startsWith('Positive') && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.qLabel}>Q7.3 Direction of triggered nystagmus?</Text>
                    {renderChipRow(
                      ['Vertical-torsional', 'Horizontal', 'Mixed'] as const,
                      exam.q7_3_fistulaNystagmusDirection,
                      (v) => setField('q7_3_fistulaNystagmusDirection', v)
                    )}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* SECTION 8 — ROMBERG TEST */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 8 — Romberg Test</Text>
            <Text style={styles.sectionHint}>
              Static balance — feet together, eyes open then closed.
            </Text>

            <Text style={styles.qLabel}>Q8.1 Romberg test result?</Text>
            {renderChipRow(
              [
                'Normal (stable eyes open and closed)',
                'Abnormal eyes closed only (worsens with eye closure)',
                'Abnormal eyes open and closed',
              ] as const,
              exam.q8_1_rombergResult,
              (v) => {
                setField('q8_1_rombergResult', v);
                if (v.startsWith('Normal')) {
                  setField('q8_2_swayDirection', '');
                  setField('q8_3_distractionEffect', '');
                }
              },
              ['Abnormal eyes open and closed']
            )}

            {exam.q8_1_rombergResult.startsWith('Abnormal') && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q8.2 Direction of fall / sway?</Text>
                {renderChipRow(
                  [
                    'Ipsilateral (toward affected side)',
                    'Contralateral',
                    'Forward / backward',
                    'Variable',
                  ] as const,
                  exam.q8_2_swayDirection,
                  (v) => setField('q8_2_swayDirection', v)
                )}

                <Text style={[styles.qLabel, { marginTop: 10 }]}>
                  Q8.3 Effect of distraction on unsteadiness? (mental arithmetic while standing)
                </Text>
                {renderChipRow(
                  [
                    'Improves with distraction',
                    'No change',
                    'Worsens with distraction',
                    'Not tested',
                  ] as const,
                  exam.q8_3_distractionEffect,
                  (v) => setField('q8_3_distractionEffect', v)
                )}
              </View>
            )}
          </View>

          {/* SECTION 9 — UNTERBERGER-FUKUDA STEPPING TEST */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 9 — Unterberger-Fukuda Stepping Test</Text>
            <Text style={styles.sectionHint}>March 50 steps eyes closed, arms extended.</Text>

            <Text style={styles.qLabel}>Q9.1 Unterberger-Fukuda Stepping Test result?</Text>
            {renderChipRow(
              [
                'Normal (< 30° rotation)',
                'Abnormal — rotated > 30°',
                'Not performed',
              ] as const,
              exam.q9_1_unterbergerResult,
              (v) => {
                setField('q9_1_unterbergerResult', v);
                if (!v.startsWith('Abnormal')) setField('q9_2_rotationDirection', '');
              }
            )}

            {exam.q9_1_unterbergerResult === 'Abnormal — rotated > 30°' && (
              <View style={styles.subBlock}>
                <Text style={styles.qLabel}>Q9.2 Direction of rotation?</Text>
                {renderChipRow(['Right', 'Left'] as const, exam.q9_2_rotationDirection, (v) =>
                  setField('q9_2_rotationDirection', v)
                )}
              </View>
            )}
          </View>

          {/* SECTION 10 — CEREBELLAR FUNCTION TESTS */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Section 10 — Cerebellar Function Tests</Text>
            {renderChipRow(
              ['Normal', 'Abnormal Left', 'Abnormal Right', 'Not tested'] as const,
              exam.q10_cerebellarResult,
              (v) => setField('q10_cerebellarResult', v),
              ['Abnormal Left', 'Abnormal Right']
            )}
          </View>

          {/* SECTION 11 — CRANIAL NERVE EXAMINATION */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Section 11 — Cranial Nerve Examination</Text>
              <TouchableOpacity onPress={() => setShowAllCns((p) => !p)}>
                <Text style={styles.toggleLink}>
                  {showAllCns ? 'Show Relevant Only' : 'Show All 6'}
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHint}>
              Showing cranial nerves relevant to provisional diagnosis (tap "Show All 6" to view all).
            </Text>

            {displayedCns.map((cn) => (
              <View key={cn.key} style={styles.cnRow}>
                <Text style={styles.cnLabel}>{cn.label}</Text>
                {renderChipRow(
                  ['Normal', 'Abnormal'] as const,
                  exam[cn.key],
                  (v) => setField(cn.key, v),
                  ['Abnormal']
                )}
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.submitBtn, isVerifying && { opacity: 0.7 }]}
            onPress={() => onSubmitVerification(exam)}
            disabled={isVerifying}
            activeOpacity={0.8}
          >
            {isVerifying ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.submitBtnText}>Verifying Result with Exam Data...</Text>
              </>
            ) : (
              <>
                <Ionicons name="checkmark-done-circle" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.submitBtnText}>Verify Gemini Result with Exam</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Nested Camera Modals */}
        <HitCameraCaptureModal
          visible={showVhitCamera}
          onClose={() => setShowVhitCamera(false)}
          onExamComplete={handleVhitComplete}
        />

        {ocularSection && (
          <OcularCameraAssistant
            visible={true}
            section={ocularSection}
            onClose={() => setOcularSection(null)}
            onCaptureComplete={handleOcularCapture}
          />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: { fontSize: 17, fontWeight: '800', color: '#00796B' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  closeBtn: { padding: 4 },
  disclaimerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderBottomWidth: 1,
    borderBottomColor: '#A7F3D0',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  disclaimerStripText: { flex: 1, fontSize: 11, color: '#065F46', lineHeight: 15 },
  scroll: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 28, gap: 12 },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', flex: 1 },
  sectionHint: { fontSize: 12, color: '#64748B', marginBottom: 8, fontStyle: 'italic' },
  qLabel: { fontSize: 13, fontWeight: '600', color: '#1E293B', marginBottom: 6 },
  subBlock: {
    marginTop: 10,
    paddingLeft: 12,
    borderLeftWidth: 3,
    borderLeftColor: '#99F6E4',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1.25,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    backgroundColor: '#F8FAFC',
  },
  chipActive: {
    backgroundColor: '#00796B',
    borderColor: '#00796B',
  },
  chipActiveWarn: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  chipText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  chipTextWarn: { color: '#FFFFFF' },
  camBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2F1',
    borderWidth: 1,
    borderColor: '#00796B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  camBtnText: { fontSize: 12, fontWeight: '700', color: '#00796B' },
  camBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00796B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  camBtnPrimaryText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  obsCard: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    padding: 8,
    marginBottom: 10,
  },
  obsTitle: { fontSize: 12, fontWeight: '700', color: '#0F766E' },
  obsBody: { fontSize: 12, color: '#115E59', marginTop: 2 },
  obsNote: { fontSize: 11, color: '#475569', marginTop: 2 },
  cnRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 6,
  },
  cnLabel: { fontSize: 13, fontWeight: '600', color: '#334155' },
  toggleLink: { fontSize: 12, fontWeight: '700', color: '#00796B' },
  footer: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00796B',
    paddingVertical: 14,
    borderRadius: 10,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});

export default OtoneurologicalExamModal;
