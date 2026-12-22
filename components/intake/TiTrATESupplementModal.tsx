import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Checkbox, RadioButton } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';
import { TiTrATEVariables } from '../../types/clinicalIntake';

interface TiTrATESupplementModalProps {
  visible: boolean;
  initialValues: TiTrATEVariables;
  onSaveAndProceed: (supplement: TiTrATEVariables, launchCamera: boolean) => void;
  onClose: () => void;
}

export const TiTrATESupplementModal: React.FC<TiTrATESupplementModalProps> = ({
  visible,
  initialValues,
  onSaveAndProceed,
  onClose,
}) => {
  const [titrate, setTitrate] = useState<TiTrATEVariables>({ ...initialValues });

  const toggleFlag = (key: keyof TiTrATEVariables) => {
    setTitrate((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="medical" size={22} color="#00796B" style={{ marginRight: 8 }} />
              <Text style={styles.title}>TiTrATE & Vascular Triage Supplement</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Please review emergency red flags and TiTrATE parameters before proceeding to physical testing.
          </Text>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Section 1: Dangerous Ds & Emergency Flags */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Ionicons name="warning" size={18} color="#D97706" style={{ marginRight: 6 }} />
                <Text style={styles.sectionTitle}>"Dangerous Ds" & Neurological Red Flags</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.inabilityToStandWalkUnassisted ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('inabilityToStandWalkUnassisted')}
                  color="#DC2626"
                />
                <Text style={styles.checkboxLabel}>Inability to stand or walk unassisted (Grade 3 Ataxia)</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.suddenSeverePosteriorNeckPain ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('suddenSeverePosteriorNeckPain')}
                  color="#DC2626"
                />
                <Text style={styles.checkboxLabel}>Sudden, severe occipital or posterior neck pain (Dissection suspect)</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.dysmetria ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('dysmetria')}
                  color="#DC2626"
                />
                <Text style={styles.checkboxLabel}>Limb dysmetria (finger-to-nose or heel-to-shin ataxia)</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.alteredMentalStatus ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('alteredMentalStatus')}
                  color="#DC2626"
                />
                <Text style={styles.checkboxLabel}>Altered mental status or acute confusion</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.syncopeOrNearSyncope ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('syncopeOrNearSyncope')}
                  color="#DC2626"
                />
                <Text style={styles.checkboxLabel}>Syncope or sudden loss of consciousness</Text>
              </View>
            </View>

            {/* Section 2: Timing Category */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Ionicons name="time" size={18} color="#00796B" style={{ marginRight: 6 }} />
                <Text style={styles.sectionTitle}>Episode Timing (TiTrATE Timing)</Text>
              </View>

              <RadioButton.Group
                onValueChange={(val) =>
                  setTitrate((prev) => ({
                    ...prev,
                    timingCategory: val as TiTrATEVariables['timingCategory'],
                    continuousMoreThan24h: val === 'AVS',
                    briefTransientUnder1Min: val === 'EVS_triggered',
                  }))
                }
                value={titrate.timingCategory}
              >
                <View style={styles.radioOption}>
                  <RadioButton value="AVS" color="#00796B" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioTitle}>Acute Vestibular Syndrome (AVS)</Text>
                    <Text style={styles.radioSub}>Continuous, spontaneous vertigo lasting &gt; 24 hours</Text>
                  </View>
                </View>

                <View style={styles.radioOption}>
                  <RadioButton value="EVS_triggered" color="#00796B" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioTitle}>Triggered Episodic (tEVS)</Text>
                    <Text style={styles.radioSub}>Brief transient spells (&lt; 1 min) provoked by head position changes</Text>
                  </View>
                </View>

                <View style={styles.radioOption}>
                  <RadioButton value="EVS_spontaneous" color="#00796B" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioTitle}>Spontaneous Episodic (sEVS)</Text>
                    <Text style={styles.radioSub}>Recurrent spontaneous spells lasting minutes to hours</Text>
                  </View>
                </View>

                <View style={styles.radioOption}>
                  <RadioButton value="CVS" color="#00796B" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.radioTitle}>Chronic Vestibular Syndrome (CVS)</Text>
                    <Text style={styles.radioSub}>Persistent unsteadiness or dizziness for weeks or months</Text>
                  </View>
                </View>
              </RadioButton.Group>
            </View>

            {/* Section 3: Cerebrovascular ABCD2 Risk Modifiers */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Ionicons name="fitness" size={18} color="#00796B" style={{ marginRight: 6 }} />
                <Text style={styles.sectionTitle}>Vascular Risk & ABCD2 Modifiers</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.priorStrokeOrTia ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('priorStrokeOrTia')}
                  color="#00796B"
                />
                <Text style={styles.checkboxLabel}>Prior history of Stroke or TIA</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.anticoagulantTherapy ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('anticoagulantTherapy')}
                  color="#00796B"
                />
                <Text style={styles.checkboxLabel}>Currently on Anticoagulant or Antiplatelet therapy</Text>
              </View>

              <View style={styles.checkboxItem}>
                <Checkbox
                  status={titrate.positionalRollingInBed ? 'checked' : 'unchecked'}
                  onPress={() => toggleFlag('positionalRollingInBed')}
                  color="#00796B"
                />
                <Text style={styles.checkboxLabel}>Vertigo specifically triggered by rolling over in bed (BPPV indicator)</Text>
              </View>
            </View>
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => onSaveAndProceed(titrate, false)}
            >
              <Text style={styles.secondaryButtonText}>Save Intake Only</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => onSaveAndProceed(titrate, true)}
            >
              <Ionicons name="videocam" size={18} color="#fff" style={{ marginRight: 6 }} />
              <Text style={styles.primaryButtonText}>Launch Camera Exam</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#00796B',
  },
  subtitle: {
    fontSize: 13,
    color: '#666',
    marginBottom: 16,
    lineHeight: 18,
  },
  body: {
    marginBottom: 16,
  },
  section: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F2937',
  },
  checkboxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  checkboxLabel: {
    fontSize: 14,
    color: '#374151',
    flex: 1,
    marginLeft: 4,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  radioTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  radioSub: {
    fontSize: 12,
    color: '#6B7280',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  secondaryButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00796B',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
});

