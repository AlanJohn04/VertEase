import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Modal,
} from "react-native";
import {
  Checkbox,
  RadioButton,
  Divider,
  ProgressBar,
} from "react-native-paper";
import { useRouter, useLocalSearchParams } from "expo-router";
import { API_BASE_URL } from "@/api/config";
import { useAuth } from "@/api/AuthContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Spacing, BorderRadius, Typography } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { adaptFormDataToClinicalIntake, extractTiTrATEVariables } from "@/utils/intakeAdapter";
import { TiTrATEVariables, HitExamResult, OtoneurologicalExamRecord, VertigoClassificationResult } from "@/types/clinicalIntake";
import { TiTrATESupplementModal } from "@/components/intake/TiTrATESupplementModal";
import { HitCameraCaptureModal } from "@/components/exam/HitCameraCaptureModal";
import { ClassificationSummaryModal } from "@/components/exam/ClassificationSummaryModal";
import { OtoneurologicalExamModal } from "@/components/exam/OtoneurologicalExamModal";
import { ScrollableNumberPicker } from "@/components/shared/ScrollableNumberPicker";
import { DurationUnitValuePicker } from "@/components/shared/DurationUnitValuePicker";
import { VertigoClassifier } from "@/services/classifier/vertigoClassifier";
import { analyzePatientWithGemini } from "@/services/ai/geminiClinicalAnalysis";
import { verifyDiagnosisWithOtoneuroExam } from "@/services/ai/otoneuroVerification";

const colors = {
  primary: "#4db6ac",
  primaryDark: "#00796B",
  accent: "#e0f2f1",
  white: "#ffffff",
  lightGray: "#f2f2f2",
  mediumGray: "#e0e0e0",
  textDark: "#212121",
  textMedium: "#757575",
  textLight: "#9e9e9e",
  border: "#bdbdbd",
  error: "#f44336",
};

const AddPatient: React.FC = () => {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams();
  const isSelfPatient = params.selfPatient === "true" || user?.role === "patient";
  const [editingMode, setEditingMode] = useState(params.isEditing === "true");
  const [activePatientId, setActivePatientId] = useState<string>(
    (params.patientId as string) || ""
  );
  const [duplicateMatch, setDuplicateMatch] = useState<any | null>(null);
  const isEditing = editingMode;
  const patientId = activePatientId;

  useEffect(() => {
    if (!user) {
      Alert.alert("Authentication Required", "Please sign in to enter patient details.");
      const t = setTimeout(() => router.replace("/SignIn"), 100);
      return () => clearTimeout(t);
    }
    // Auto-fill Step 1 for patients entering/updating their own record
    if (isSelfPatient && user) {
      const selfId = (params.patientId as string) || user.patientCode || user.uid;
      setActivePatientId(selfId);
      setEditingMode(true);
      setFormData((prev) => ({
        ...prev,
        id: prev.id && prev.id.startsWith("PAT-") ? prev.id : selfId,
        name: prev.name || user.displayName || "",
        email: prev.email || user.email || "",
        age: prev.age || user.age || "",
        sex: prev.sex || user.sex || "",
      }));
    }
  }, [user, isSelfPatient]);

  useEffect(() => {
    const loadPatientData = async () => {
      if (isEditing && patientId) {
        try {
          const response = await fetch(`${API_BASE_URL}/patients/${patientId}`);
          if (response.ok) {
            const patientData = await response.json();
            setFormData((prev) => ({
              ...prev,
              ...patientData,
              ...(patientData.medicalData || {})
            }));
          }
        } catch (error) {
          console.error("Error loading patient data:", error);
          Alert.alert("Error", "Failed to load patient data");
        }
      }
    };

    loadPatientData();
  }, [isEditing, patientId]);

  const [step, setStep] = useState(1);
  const totalSteps = 16;
  const [showVertigoDef, setShowVertigoDef] = useState(false);
  const [showLightheadedDef, setShowLightheadedDef] = useState(false);
  const [showImbalanceDef, setShowImbalanceDef] = useState(false);
  const [showTiTrATEModal, setShowTiTrATEModal] = useState(false);
  const [showCameraExamModal, setShowCameraExamModal] = useState(false);
  const [showClassificationModal, setShowClassificationModal] = useState(false);
  const [classificationResult, setClassificationResult] = useState<VertigoClassificationResult | null>(null);
  const [currentTiTrATE, setCurrentTiTrATE] = useState<TiTrATEVariables | null>(null);
  const [isAnalyzingGemini, setIsAnalyzingGemini] = useState(false);
  const [showOtoneuroModal, setShowOtoneuroModal] = useState(false);
  const [isVerifyingOtoneuro, setIsVerifyingOtoneuro] = useState(false);

  const [formData, setFormData] = useState({
    id: generatePatientId(),
    name: "",
    email: "",
    patientId: "",
    age: "",
    sex: "",
    comorbidities: [] as string[],
    otherComorbidity: "",
    isTrueVertigo: "", // Yes / No
    nonVertigoSymptom: "", // Lightheadedness / Imbalance
    onset: "",
    duration: { minutes: "", hours: "", days: "", months: "", years: "" },
    vertigoSensation: "",
    episodicOrPersistent: "",
    episodeDuration: { seconds: "", minutes: "", hours: "", days: "" },
    remission: "",
    vertigoProgression: "", // Worsening, Static, Improving
    triggers: [] as string[],
    headMovementEffect: "",
    headInjury: "",
    recentAirTravelOrDiving: "", // Yes / No
    earMastoidSurgery: "", // Yes / No
    previousVertigoDiagnosis: "", // Yes / No
    previousVertigoDiagnosisDetails: "",
    symptoms: [] as string[],
    earSymptoms: [] as string[],
    hearingLossSide: "",
    hearingLossOnset: "",
    hearingLossDuration: "",
    hearingLossProgression: "",
    cerebellumSymptoms: [] as string[],
    cranialNerveSymptoms: [] as string[],
    antiepileptics: [] as string[],
    antipsychotics: [] as string[],
    ototoxicDrugs: [] as string[],
    medicationsTaken: [] as string[],
    otherMedications: "",
    hasTreatmentHistory: "", // Yes / No
    treatmentHistory: "", // History of rehab etc.
    hasAdditionalInfo: "", // Yes / No
    additionalInfo: "", // Free text for final step
    cause: "",
    vertigo: "",
  });

  function generatePatientId() {
    return "PT" + Math.floor(100000 + Math.random() * 900000);
  }

  const handleAnalyzeWithGemini = async () => {
    try {
      setIsAnalyzingGemini(true);
      const intake = adaptFormDataToClinicalIntake(formData);
      const titrate = extractTiTrATEVariables(intake);
      setCurrentTiTrATE(titrate);

      const result = await analyzePatientWithGemini(intake);
      setClassificationResult(result);
      setShowClassificationModal(true);

      try {
        await handleSubmit(
          {
            cause: formData.cause || result.summaryTitle,
            tiTrATE: titrate,
            classification: result,
          },
          false
        );
      } catch (err) {
        console.warn("Backend save failed:", err);
      }
    } catch (err) {
      console.error("Gemini analysis error:", err);
      Alert.alert("Analysis Error", "Unable to complete analysis. Please try again.");
    } finally {
      setIsAnalyzingGemini(false);
    }
  };

  const handleOtoneuroVerificationSubmit = async (exam: OtoneurologicalExamRecord) => {
    if (!classificationResult) return;
    try {
      setIsVerifyingOtoneuro(true);
      const intake = adaptFormDataToClinicalIntake(formData);
      const verified = await verifyDiagnosisWithOtoneuroExam(intake, classificationResult, exam);
      setShowOtoneuroModal(false);
      setClassificationResult(verified);
      setShowClassificationModal(true);

      try {
        await handleSubmit(
          {
            cause: formData.cause || verified.summaryTitle,
            tiTrATE: currentTiTrATE || extractTiTrATEVariables(intake),
            otoneuroExam: exam,
            ...(exam.cameraHitResult
              ? { hitExam: exam.cameraHitResult, hitData: exam.cameraHitResult }
              : {}),
            classification: verified,
          },
          false
        );
      } catch (err) {
        console.warn("Backend verification save failed:", err);
      }
    } catch (err) {
      console.error("Otoneurological verification error:", err);
      Alert.alert("Verification Error", "Unable to verify with exam data. Please try again.");
    } finally {
      setIsVerifyingOtoneuro(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleNestedInputChange = (
    field: keyof typeof formData,
    subField: string,
    value: string
  ) => {
    setFormData((prev: any) => ({
      ...prev,
      [field]: { ...prev[field], [subField]: value },
    }));
  };

  const getActiveDurationSelection = (
    durationObj: Record<string, string>,
    unitOrder: string[],
    fallbackUnit: string
  ): { unit: string; value: string } => {
    for (const key of unitOrder) {
      const val = durationObj[key];
      if (val !== undefined && val !== "" && val !== "0") {
        return { unit: key, value: val };
      }
    }
    for (const key of unitOrder) {
      const val = durationObj[key];
      if (val !== undefined && val !== "") {
        return { unit: key, value: val };
      }
    }
    return { unit: fallbackUnit, value: "0" };
  };

  const handleDurationUnitValueChange = (
    field: "duration" | "episodeDuration",
    allKeys: string[],
    selectedKey: string,
    value: string
  ) => {
    setFormData((prev: any) => {
      const cleared: Record<string, string> = {};
      for (const k of allKeys) {
        cleared[k] = k === selectedKey ? value : "";
      }
      return {
        ...prev,
        [field]: { ...prev[field], ...cleared },
      };
    });
  };

  const handleRadioChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleCheckboxChange = (field: keyof typeof formData, value: string) => {
    setFormData((prev: any) => ({
      ...prev,
      [field]: prev[field].includes(value)
        ? prev[field].filter((item: string) => item !== value)
        : [...prev[field], value],
    }));
  };

  const nextStep = async () => {
    if (step === 1 && !isEditing && !isSelfPatient) {
      const nameTrim = formData.name.trim();
      const emailTrim = formData.email.trim().toLowerCase();
      const ageTrim = String(formData.age || "").trim();
      const sexTrim = formData.sex.trim();

      if (nameTrim && emailTrim && ageTrim && sexTrim) {
        try {
          const checkRes = await fetch(`${API_BASE_URL}/patients/check-existing`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: nameTrim,
              email: emailTrim,
              age: ageTrim,
              sex: sexTrim,
            }),
          });
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            if (checkData?.match && checkData?.patient?.id) {
              setDuplicateMatch(checkData.patient);
              return;
            }
          }
        } catch (err) {
          console.warn("Duplicate patient check failed; proceeding with new intake:", err);
        }
      }
    }

    if (step === 3) {
      if (!formData.isTrueVertigo) {
        Alert.alert(
          "Selection Required",
          "Please indicate whether the patient is experiencing true vertigo."
        );
        return;
      }
      if (formData.isTrueVertigo === "No") {
        if (!formData.nonVertigoSymptom) {
          Alert.alert(
            "Selection Required",
            "Please select what the patient is suffering from (Lightheadedness or Imbalance)."
          );
          return;
        }
        Alert.alert(
          "Upcoming Update Notice",
          "This version of the app currently supports diagnosis of true vertigo conditions only. Support for lightheadedness and imbalance will be added in an upcoming update.",
          [
            {
              text: "Save Patient Record",
              onPress: () => handleSubmit(),
            },
            {
              text: "Return Home",
              onPress: () => router.replace("/(tabs)/Home"),
            },
            {
              text: "Cancel",
              style: "cancel",
            },
          ]
        );
        return;
      }
    }
    setStep((prev) => Math.min(prev + 1, totalSteps));
  };
  const prevStep = () => setStep((prev) => Math.max(prev - 1, 1));

  const handleSubmit = async (customOverrides?: any, showAlert = true) => {
    try {
      if (!user?.uid) {
        Alert.alert("Error", "Unable to identify current user. Please login again.");
        return;
      }

      const practitionerId = isSelfPatient
        ? user.matchedPractitionerUid || "unassigned"
        : user.uid;

      const patientData = {
        ...formData,
        ...(customOverrides || {}),
        practitionerId,
        ...(isSelfPatient ? { patientUid: user.uid } : {}),
        updatedAt: new Date().toISOString(),
      };

      if (isEditing && patientId) {
        // Update existing patient (or fall back to POST upsert if not yet created)
        console.log("Updating patient via API...");
        const response = await fetch(`${API_BASE_URL}/patients/${encodeURIComponent(patientId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patientData)
        });
        if (response.status === 404) {
          const postRes = await fetch(`${API_BASE_URL}/patients`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...patientData, id: patientId })
          });
          if (!postRes.ok) throw new Error("Failed to save patient record");
        } else if (!response.ok) {
          throw new Error("Failed to update patient");
        }
      } else {
        // Add new patient
        console.log("Submitting new patient data:", JSON.stringify(patientData, null, 2));
        const response = await fetch(`${API_BASE_URL}/patients`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patientData)
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error("Server Error:", errorText);
          throw new Error(`Failed to create patient: ${errorText}`);
        }

        const result = await response.json();
        console.log("Patient created successfully:", result);
      }

      // After successful addition/update
      await AsyncStorage.setItem(
        "patientsLastUpdated",
        new Date().toISOString()
      );
      if (showAlert) {
        const homeRoute = isSelfPatient ? "/(patient)/PatientHome" : "/(tabs)/Home";
        if (Platform.OS === "web") {
          window.alert("Patient saved successfully!");
          router.replace(homeRoute);
        } else {
          Alert.alert("Success", "Patient saved successfully!", [
            {
              text: "OK",
              onPress: () => router.replace(homeRoute),
            },
          ]);
        }
      }
    } catch (error) {
      console.error("Error:", error);
      Alert.alert("Error", "Failed to save patient");
    }
  };

  const handleSaveSupplementAndProceed = async (supplement: TiTrATEVariables, launchCamera: boolean) => {
    setCurrentTiTrATE(supplement);
    setShowTiTrATEModal(false);

    if (launchCamera) {
      setShowCameraExamModal(true);
    } else {
      const intake = adaptFormDataToClinicalIntake(formData);
      const classification = VertigoClassifier.classify(intake, supplement);
      setClassificationResult(classification);
      setShowClassificationModal(true);
      try {
        await handleSubmit({
          cause: formData.cause || classification.summaryTitle,
          tiTrATE: supplement,
          classification,
        }, false);
      } catch (err) {
        console.warn("Backend save failed:", err);
      }
    }
  };

  const handleExamComplete = async (hitResult: HitExamResult) => {
    setShowCameraExamModal(false);
    const intake = adaptFormDataToClinicalIntake(formData);
    const titrate = currentTiTrATE || extractTiTrATEVariables(intake);
    const classification = VertigoClassifier.classify(intake, titrate, hitResult);
    setClassificationResult(classification);
    setShowClassificationModal(true);

    try {
      await handleSubmit({
        cause: formData.cause || classification.summaryTitle,
        tiTrATE: titrate,
        hitExam: hitResult,
        hitData: hitResult,
        classification,
      }, false);
    } catch (err) {
      console.warn("Backend save failed:", err);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ flex: 1 }}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {isEditing ? "Edit Patient" : "Add Patient"}
          </Text>
        </View>

        <View style={styles.progressContainer}>
          <Text style={styles.progressText}>
            Step {step} of {totalSteps}
          </Text>
          <ProgressBar
            progress={step / totalSteps}
            color="#2D9F88"
            style={styles.progressBar}
          />
        </View>

        <View style={styles.formCard}>
          {/* Step 1: Basic Patient Details */}
          {step === 1 && (
            <>
              <Text style={styles.sectionTitle}>Patient Information</Text>
              <Text style={styles.label}>Patient ID</Text>
              <TextInput
                style={styles.input}
                value={formData.id}
                placeholder="Auto-generated"
                editable={false}
              />

              <Text style={styles.label}>Patient Name (Optional)</Text>
              <TextInput
                style={styles.input}
                value={formData.name}
                placeholder="Enter patient name"
                onChangeText={(text) => handleInputChange("name", text)}
              />

              <Text style={styles.label}>Email ID</Text>
              <TextInput
                style={styles.input}
                value={formData.email}
                placeholder="Enter patient email address"
                keyboardType="email-address"
                autoCapitalize="none"
                onChangeText={(text) => handleInputChange("email", text)}
              />

              <View style={styles.rowContainer}>
                <View style={styles.halfInput}>
                  <Text style={styles.label}>Age</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Years"
                    keyboardType="numeric"
                    value={formData.age}
                    onChangeText={(text) => handleInputChange("age", text)}
                  />
                </View>

                <View style={styles.halfInput}>
                  <Text style={styles.label}>Sex</Text>
                  <View style={styles.dropdownStyle}>
                    <RadioButton.Group
                      onValueChange={(value) => handleRadioChange("sex", value)}
                      value={formData.sex}
                    >
                      <View style={styles.radioRowContainer}>
                        {["Male", "Female", "Other"].map((option) => {
                          const isSelected = formData.sex === option;
                          return (
                            <TouchableOpacity
                              key={option}
                              activeOpacity={0.75}
                              onPress={() => handleRadioChange("sex", option)}
                              style={[
                                styles.radioOption,
                                isSelected && styles.radioOptionActive,
                              ]}
                            >
                              <View pointerEvents="none">
                                <RadioButton value={option} color="#2D9F88" />
                              </View>
                              <Text style={styles.radioOptionText}>{option}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </RadioButton.Group>
                  </View>
                </View>
              </View>
            </>
          )}

          {/* Step 2: Comorbidities */}
          {step === 2 && (
            <>
              <Text style={styles.sectionTitle}>Comorbidities</Text>
              <Text style={styles.label}>
                Is your patient suffering from any of the following conditions?
              </Text>

              {[
                "Diabetes",
                "Hypertension",
                "Migraine",
                "Anxiety or stress disorders",
                "Autoimmune disorders",
                "Panic episodes",
                "Anaemia",
                "Cardiac arrhythmia",
              ].map((condition) => {
                const isChecked = formData.comorbidities.includes(condition);
                return (
                  <TouchableOpacity
                    key={condition}
                    activeOpacity={0.75}
                    onPress={() =>
                      handleCheckboxChange("comorbidities", condition)
                    }
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{condition}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.label}>Other Comorbidities (if any)</Text>
              <TextInput
                style={styles.input}
                placeholder="Specify other condition"
                value={formData.otherComorbidity}
                onChangeText={(text) => handleInputChange("otherComorbidity", text)}
              />
            </>
          )}

          {/* Step 3: True Vertigo Check */}
          {step === 3 && (
            <>
              <Text style={styles.sectionTitle}>Symptom Check</Text>

              <Text style={styles.label}>
                Is it true vertigo?
              </Text>

              {/* Clickable link to see definition of true vertigo */}
              <TouchableOpacity
                style={styles.definitionToggle}
                onPress={() => setShowVertigoDef(!showVertigoDef)}
                activeOpacity={0.7}
              >
                <Ionicons name="information-circle-outline" size={18} color="#00796B" style={{ marginRight: 6 }} />
                <Text style={styles.definitionToggleText}>
                  (please click to see definition of true vertigo)
                </Text>
                <Ionicons
                  name={showVertigoDef ? "chevron-up" : "chevron-down"}
                  size={16}
                  color="#00796B"
                  style={{ marginLeft: 4 }}
                />
              </TouchableOpacity>

              {/* Definition Box */}
              {showVertigoDef && (
                <View style={styles.definitionCard}>
                  <View style={styles.definitionHeader}>
                    <Ionicons name="book-outline" size={16} color="#00796B" style={{ marginRight: 6 }} />
                    <Text style={styles.definitionTitle}>Definition of Vertigo</Text>
                  </View>
                  <Text style={styles.definitionContent}>
                    Vertigo is the sensation of movement when there is none—typically a feeling that you are spinning or that the world around you is moving or tilting, despite remaining completely still.
                  </Text>
                </View>
              )}

              {/* Yes / No Radio Buttons */}
              <RadioButton.Group
                onValueChange={(value) => {
                  handleRadioChange("isTrueVertigo", value);
                  if (value === "Yes") {
                    handleRadioChange("nonVertigoSymptom", "");
                  }
                }}
                value={formData.isTrueVertigo}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    style={[
                      styles.selectableCard,
                      formData.isTrueVertigo === "Yes" && styles.selectableCardActive,
                    ]}
                    onPress={() => {
                      handleRadioChange("isTrueVertigo", "Yes");
                      handleRadioChange("nonVertigoSymptom", "");
                    }}
                  >
                    <RadioButton value="Yes" color="#2D9F88" />
                    <Text style={styles.selectableCardText}>Yes</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.selectableCard,
                      formData.isTrueVertigo === "No" && styles.selectableCardActive,
                    ]}
                    onPress={() => handleRadioChange("isTrueVertigo", "No")}
                  >
                    <RadioButton value="No" color="#2D9F88" />
                    <Text style={styles.selectableCardText}>No</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>

              {/* If NO is selected */}
              {formData.isTrueVertigo === "No" && (
                <View style={styles.nonVertigoContainer}>
                  <Text style={[styles.label, { marginTop: 6, color: "#1F2937", fontWeight: "600" }]}>
                    Is the patient suffering from
                  </Text>

                  {/* Option 1: Lightheadedness */}
                  <View style={styles.symptomOptionBox}>
                    <View style={styles.symptomHeaderRow}>
                      <TouchableOpacity
                        style={styles.symptomRadioRow}
                        onPress={() => handleRadioChange("nonVertigoSymptom", "Lightheadedness")}
                      >
                        <RadioButton
                          value="Lightheadedness"
                          status={formData.nonVertigoSymptom === "Lightheadedness" ? "checked" : "unchecked"}
                          color="#2D9F88"
                          onPress={() => handleRadioChange("nonVertigoSymptom", "Lightheadedness")}
                        />
                        <Text style={styles.symptomOptionTitle}>Lightheadedness</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.defInlineLink}
                        onPress={() => setShowLightheadedDef(!showLightheadedDef)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.defInlineLinkText}>(see for definition)</Text>
                        <Ionicons
                          name={showLightheadedDef ? "chevron-up" : "chevron-down"}
                          size={14}
                          color="#00796B"
                        />
                      </TouchableOpacity>
                    </View>

                    {showLightheadedDef && (
                      <View style={styles.definitionCard}>
                        <View style={styles.definitionHeader}>
                          <Ionicons name="book-outline" size={15} color="#00796B" style={{ marginRight: 6 }} />
                          <Text style={styles.definitionTitle}>Definition: Lightheadedness</Text>
                        </View>
                        <Text style={styles.definitionContent}>
                          Lightheadedness is a vague sensation of impending faintness or syncope, often described as feeling faint, woozy.
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Option 2: Imbalance */}
                  <View style={styles.symptomOptionBox}>
                    <View style={styles.symptomHeaderRow}>
                      <TouchableOpacity
                        style={styles.symptomRadioRow}
                        onPress={() => handleRadioChange("nonVertigoSymptom", "Imbalance")}
                      >
                        <RadioButton
                          value="Imbalance"
                          status={formData.nonVertigoSymptom === "Imbalance" ? "checked" : "unchecked"}
                          color="#2D9F88"
                          onPress={() => handleRadioChange("nonVertigoSymptom", "Imbalance")}
                        />
                        <Text style={styles.symptomOptionTitle}>Imbalance</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.defInlineLink}
                        onPress={() => setShowImbalanceDef(!showImbalanceDef)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.defInlineLinkText}>(see for definition)</Text>
                        <Ionicons
                          name={showImbalanceDef ? "chevron-up" : "chevron-down"}
                          size={14}
                          color="#00796B"
                        />
                      </TouchableOpacity>
                    </View>

                    {showImbalanceDef && (
                      <View style={styles.definitionCard}>
                        <View style={styles.definitionHeader}>
                          <Ionicons name="book-outline" size={15} color="#00796B" style={{ marginRight: 6 }} />
                          <Text style={styles.definitionTitle}>Definition: Disequilibrium / Imbalance</Text>
                        </View>
                        <Text style={styles.definitionContent}>
                          Disequilibrium is a sensation of impending fall or of the need to obtain external assistance for proper locomotion. It is sometimes described as a feeling of improper tilt of the floor, or as a sense of floating.
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Upcoming Update Notice when Lightheadedness or Imbalance is selected */}
                  {Boolean(formData.nonVertigoSymptom) && (
                    <View style={styles.unsupportedNoticeBox}>
                      <View style={styles.noticeHeaderRow}>
                        <Ionicons name="alert-circle" size={22} color="#7E22CE" style={{ marginRight: 8 }} />
                        <Text style={styles.noticeHeaderTitle}>Upcoming Update Notice</Text>
                      </View>
                      <Text style={styles.noticeText}>
                        This version of the app currently supports diagnosis of true vertigo conditions only. Support for lightheadedness and imbalance will be added in an upcoming update.
                      </Text>

                      <View style={styles.noticeActions}>
                        <TouchableOpacity
                          style={styles.saveRecordButton}
                          onPress={handleSubmit}
                        >
                          <Ionicons name="save-outline" size={16} color="#ffffff" style={{ marginRight: 6 }} />
                          <Text style={styles.saveRecordButtonText}>Save Patient Record</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.returnHomeButton}
                          onPress={() => router.replace("/(tabs)/Home")}
                        >
                          <Text style={styles.returnHomeButtonText}>Return to Home</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </>
          )}

          {/* Step 4: Vertigo Onset */}
          {step === 4 && (
            <>
              <Text style={styles.sectionTitle}>Vertigo Characteristics</Text>
              <Text style={styles.label}>
                Was the onset of vertigo sudden or gradual?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => handleRadioChange("onset", value)}
                value={formData.onset}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleRadioChange("onset", "Sudden")}
                    style={[
                      styles.radioButton,
                      formData.onset === "Sudden" && styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="Sudden" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Sudden</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleRadioChange("onset", "Gradual")}
                    style={[
                      styles.radioButton,
                      formData.onset === "Gradual" && styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="Gradual" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Gradual</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 5: Duration */}
          {step === 5 && (() => {
            const activeDuration = getActiveDurationSelection(
              formData.duration as Record<string, string>,
              ["days", "months", "years"],
              "days"
            );
            return (
              <>
                <Text style={styles.sectionTitle}>Duration of Vertigo</Text>
                <Text style={styles.label}>
                  How long has the patient had vertigo?
                </Text>
                <Text style={styles.sublabel}>
                  (Select unit and value from the dropdowns)
                </Text>

                <DurationUnitValuePicker
                  units={[
                    { key: "days", label: "Days", max: 31 },
                    { key: "months", label: "Months", max: 12 },
                    { key: "years", label: "Years", max: 60 },
                  ]}
                  selectedUnit={activeDuration.unit}
                  selectedValue={activeDuration.value}
                  onChange={(unitKey, val) =>
                    handleDurationUnitValueChange(
                      "duration",
                      ["days", "months", "years"],
                      unitKey,
                      val
                    )
                  }
                  testIDPrefix="duration-picker"
                />
              </>
            );
          })()}

          {/* Step 6: Vertigo Sensation */}
          {step === 6 && (
            <>
              <Text style={styles.sectionTitle}>Type of Sensation</Text>
              <Text style={styles.label}>
                Is the vertigo characterized by a spinning sensation or a
                back-and-forth motion?
              </Text>
              <RadioButton.Group
                onValueChange={(value) =>
                  handleRadioChange("vertigoSensation", value)
                }
                value={formData.vertigoSensation}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      handleRadioChange("vertigoSensation", "Spinning")
                    }
                    style={[
                      styles.radioButton,
                      formData.vertigoSensation === "Spinning" &&
                        styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="Spinning" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Spinning</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      handleRadioChange("vertigoSensation", "BackAndForth")
                    }
                    style={[
                      styles.radioButton,
                      formData.vertigoSensation === "BackAndForth" &&
                        styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="BackAndForth" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Back-and-forth motion</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 7: Episodic or Persistent */}
          {step === 7 && (
            <>
              <Text style={styles.sectionTitle}>Pattern of Symptoms</Text>
              <Text style={styles.label}>
                Are the symptoms episodic or persistent?
              </Text>
              <RadioButton.Group
                onValueChange={(value) =>
                  handleRadioChange("episodicOrPersistent", value)
                }
                value={formData.episodicOrPersistent}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      handleRadioChange("episodicOrPersistent", "Episodic")
                    }
                    style={[
                      styles.radioButton,
                      formData.episodicOrPersistent === "Episodic" &&
                        styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="Episodic" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Episodic</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() =>
                      handleRadioChange("episodicOrPersistent", "Persistent")
                    }
                    style={[
                      styles.radioButton,
                      formData.episodicOrPersistent === "Persistent" &&
                        styles.radioButtonActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <RadioButton value="Persistent" color="#2D9F88" />
                    </View>
                    <Text style={styles.radioText}>Persistent</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>

              {formData.episodicOrPersistent === "Episodic" && (() => {
                const activeEpisode = getActiveDurationSelection(
                  formData.episodeDuration as Record<string, string>,
                  ["seconds", "minutes", "hours"],
                  "seconds"
                );
                return (
                <>
                  <Text style={styles.label}>
                    How long does each episode last?
                  </Text>
                  <Text style={styles.sublabel}>
                    (Select unit and value from the dropdowns)
                  </Text>
                  <DurationUnitValuePicker
                    units={[
                      { key: "seconds", label: "Seconds", max: 59 },
                      { key: "minutes", label: "Minutes", max: 59 },
                      { key: "hours", label: "Hours", max: 24 },
                    ]}
                    selectedUnit={activeEpisode.unit}
                    selectedValue={activeEpisode.value}
                    onChange={(unitKey, val) =>
                      handleDurationUnitValueChange(
                        "episodeDuration",
                        ["seconds", "minutes", "hours"],
                        unitKey,
                        val
                      )
                    }
                    testIDPrefix="episode-duration-picker"
                  />

                  <Text style={styles.label}>
                    Does the patient experience remission between episodes?
                  </Text>
                  <RadioButton.Group
                    onValueChange={(value) =>
                      handleRadioChange("remission", value)
                    }
                    value={formData.remission}
                  >
                    <View style={styles.radioContainer}>
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => handleRadioChange("remission", "Partial")}
                        style={[
                          styles.radioButton,
                          formData.remission === "Partial" &&
                            styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value="Partial" color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>
                          Partial with reduced severity
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => handleRadioChange("remission", "Complete")}
                        style={[
                          styles.radioButton,
                          formData.remission === "Complete" &&
                            styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value="Complete" color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>Complete</Text>
                      </TouchableOpacity>
                    </View>
                  </RadioButton.Group>
                </>
                );
              })()}
            </>
          )}

          {/* Step 8: Vertigo Progression */}
          {step === 8 && (
            <>
              <Text style={styles.sectionTitle}>Progression</Text>
              <Text style={styles.label}>How has the vertigo been since its onset?</Text>
              <RadioButton.Group
                onValueChange={(value) => handleRadioChange("vertigoProgression", value)}
                value={formData.vertigoProgression}
              >
                <View style={styles.radioContainer}>
                  {[
                    { value: "Worsening", label: "Worsening" },
                    { value: "Static", label: "Static" },
                    { value: "Improving", label: "Improving" },
                  ].map((opt) => {
                    const isSelected = formData.vertigoProgression === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        activeOpacity={0.75}
                        onPress={() => handleRadioChange("vertigoProgression", opt.value)}
                        style={[
                          styles.radioButton,
                          isSelected && styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value={opt.value} color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>{opt.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 9: Triggers */}
          {step === 9 && (
            <>
              <Text style={styles.sectionTitle}>
                Triggers and Aggravating Factors
              </Text>
              <Text style={styles.label}>
                What triggers or aggravates the vertigo?
              </Text>
              <Text style={styles.sublabel}>(Select all that apply)</Text>

              {[
                "Head movements",
                "Changes in middle ear pressure (coughing, defecation)",
                "Loud sounds",
                "During ascend or descend in air travel",
                "Visual stimuli",
                "Anxiety or stress",
                "Motion sensitivity",
              ].map((trigger) => {
                const isChecked = formData.triggers.includes(trigger);
                return (
                  <TouchableOpacity
                    key={trigger}
                    activeOpacity={0.75}
                    onPress={() => handleCheckboxChange("triggers", trigger)}
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{trigger}</Text>
                  </TouchableOpacity>
                );
              })}

              {formData.triggers.includes("Head movements") && (
                <>
                  <Text style={styles.label}>
                    Is vertigo triggered or aggravated by head movements?
                  </Text>
                  <RadioButton.Group
                    onValueChange={(value) =>
                      handleRadioChange("headMovementEffect", value)
                    }
                    value={formData.headMovementEffect}
                  >
                    <View style={styles.radioContainer}>
                      {[
                        { value: "Triggered", label: "Triggered" },
                        { value: "Aggravated", label: "Aggravated" },
                      ].map((opt) => {
                        const isSelected = formData.headMovementEffect === opt.value;
                        return (
                          <TouchableOpacity
                            key={opt.value}
                            activeOpacity={0.75}
                            onPress={() =>
                              handleRadioChange("headMovementEffect", opt.value)
                            }
                            style={[
                              styles.radioButton,
                              isSelected && styles.radioButtonActive,
                            ]}
                          >
                            <View pointerEvents="none">
                              <RadioButton value={opt.value} color="#2D9F88" />
                            </View>
                            <Text style={styles.radioText}>{opt.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </RadioButton.Group>
                </>
              )}

              <Divider style={styles.divider} />

              <Text style={styles.label}>
                Did the patient sustain head injury in any form in the recent
                past?
              </Text>
              <RadioButton.Group
                onValueChange={(value) =>
                  handleRadioChange("headInjury", value)
                }
                value={formData.headInjury}
              >
                <View style={styles.radioContainer}>
                  {["Yes", "No"].map((opt) => {
                    const isSelected = formData.headInjury === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        activeOpacity={0.75}
                        onPress={() => handleRadioChange("headInjury", opt)}
                        style={[
                          styles.radioButton,
                          isSelected && styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value={opt} color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>{opt}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 10: Air Travel or Diving */}
          {step === 10 && (
            <>
              <Text style={styles.sectionTitle}>Recent History</Text>
              <Text style={styles.label}>
                Did the vertigo occur during or immediately after air travel or diving?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => handleRadioChange("recentAirTravelOrDiving", value)}
                value={formData.recentAirTravelOrDiving}
              >
                <View style={styles.radioContainer}>
                  {["Yes", "No"].map((opt) => {
                    const isSelected = formData.recentAirTravelOrDiving === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        activeOpacity={0.75}
                        onPress={() =>
                          handleRadioChange("recentAirTravelOrDiving", opt)
                        }
                        style={[
                          styles.radioButton,
                          isSelected && styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value={opt} color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>{opt}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 11: Surgery */}
          {step === 11 && (
            <>
              <Text style={styles.sectionTitle}>Surgical History</Text>
              <Text style={styles.label}>
                Did the patient undergo any ear/mastoid surgery in the past?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => handleRadioChange("earMastoidSurgery", value)}
                value={formData.earMastoidSurgery}
              >
                <View style={styles.radioContainer}>
                  {["Yes", "No"].map((opt) => {
                    const isSelected = formData.earMastoidSurgery === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        activeOpacity={0.75}
                        onPress={() =>
                          handleRadioChange("earMastoidSurgery", opt)
                        }
                        style={[
                          styles.radioButton,
                          isSelected && styles.radioButtonActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <RadioButton value={opt} color="#2D9F88" />
                        </View>
                        <Text style={styles.radioText}>{opt}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </RadioButton.Group>
            </>
          )}

          {/* Step 12: Previous Diagnosis */}
          {step === 12 && (
            <>
              <Text style={styles.sectionTitle}>Medical History</Text>
              <Text style={styles.label}>
                Have you ever been diagnosed with a vertigo-related condition in the past?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => {
                  handleRadioChange("previousVertigoDiagnosis", value);
                  if (value === "No") {
                    handleInputChange("previousVertigoDiagnosisDetails", "");
                    setStep(13);
                  }
                }}
                value={formData.previousVertigoDiagnosis}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => handleRadioChange("previousVertigoDiagnosis", "Yes")}
                  >
                    <RadioButton value="Yes" color="#2D9F88" />
                    <Text style={styles.radioText}>Yes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => {
                      handleRadioChange("previousVertigoDiagnosis", "No");
                      handleInputChange("previousVertigoDiagnosisDetails", "");
                      setStep(13);
                    }}
                  >
                    <RadioButton value="No" color="#2D9F88" />
                    <Text style={styles.radioText}>No</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>

              {formData.previousVertigoDiagnosis === "Yes" && (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.label}>
                    Please describe the previous vertigo diagnosis:
                  </Text>
                  <TextInput
                    style={styles.textArea}
                    placeholder="Enter previous diagnosis, when it occurred, and details..."
                    multiline
                    numberOfLines={4}
                    value={formData.previousVertigoDiagnosisDetails}
                    onChangeText={(text) =>
                      handleInputChange("previousVertigoDiagnosisDetails", text)
                    }
                    testID="previous-vertigo-description-input"
                  />
                </View>
              )}
            </>
          )}

          {/* Step 13: Associated Symptoms */}
          {step === 13 && (
            <>
              <Text style={styles.sectionTitle}>Associated Symptoms</Text>
              <Text style={styles.label}>
                What other complaints are associated with vertigo?
              </Text>
              <Text style={styles.sublabel}>(Select all that apply)</Text>

              {[
                "Nausea",
                "Vomiting",
                "Ear symptoms",
                "Headache",
                "Photophobia/phonophobia",
                "Fever",
                "Neck stiffness",
                "Cerebellar symptoms",
                "Cranial nerve dysfunction",
                "Dyspnoea",
                "Palpitation",
              ].map((symptom) => {
                const isChecked = formData.symptoms.includes(symptom);
                return (
                  <TouchableOpacity
                    key={symptom}
                    activeOpacity={0.75}
                    onPress={() => handleCheckboxChange("symptoms", symptom)}
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{symptom}</Text>
                  </TouchableOpacity>
                );
              })}

              {formData.symptoms.includes("Ear symptoms") && (
                <>
                  <Text style={styles.labelIndented}>Ear Symptoms:</Text>
                  {[
                    "Hearing loss",
                    "Tinnitus",
                    "Aural fullness",
                    "Otorrhea",
                    "Otalgia",
                  ].map((symptom) => {
                    const isChecked = formData.earSymptoms.includes(symptom);
                    return (
                      <TouchableOpacity
                        key={symptom}
                        activeOpacity={0.75}
                        onPress={() =>
                          handleCheckboxChange("earSymptoms", symptom)
                        }
                        style={[
                          styles.checkboxIndented,
                          isChecked && styles.checkboxContainerActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <Checkbox
                            status={isChecked ? "checked" : "unchecked"}
                            color="#2D9F88"
                          />
                        </View>
                        <Text style={styles.checkboxText}>{symptom}</Text>
                      </TouchableOpacity>
                    );
                  })}

                  {formData.earSymptoms.includes("Hearing loss") && (
                    <>
                      <Text style={styles.labelIndented}>Hearing loss is:</Text>
                      <RadioButton.Group
                        onValueChange={(value) =>
                          handleRadioChange("hearingLossSide", value)
                        }
                        value={formData.hearingLossSide}
                      >
                        <View style={styles.radioIndented}>
                          {[
                            { value: "UnilateralRight", label: "Unilateral Right" },
                            { value: "UnilateralLeft", label: "Unilateral Left" },
                            { value: "Bilateral", label: "Bilateral" },
                          ].map((opt) => {
                            const isSelected = formData.hearingLossSide === opt.value;
                            return (
                              <TouchableOpacity
                                key={opt.value}
                                activeOpacity={0.75}
                                onPress={() =>
                                  handleRadioChange("hearingLossSide", opt.value)
                                }
                                style={[
                                  styles.radioButton,
                                  isSelected && styles.radioButtonActive,
                                ]}
                              >
                                <View pointerEvents="none">
                                  <RadioButton value={opt.value} color="#2D9F88" />
                                </View>
                                <Text style={styles.radioText}>{opt.label}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </RadioButton.Group>

                      <Text style={styles.labelIndented}>
                        Onset of hearing loss:
                      </Text>
                      <RadioButton.Group
                        onValueChange={(value) =>
                          handleRadioChange("hearingLossOnset", value)
                        }
                        value={formData.hearingLossOnset}
                      >
                        <View style={styles.radioIndented}>
                          {["Sudden", "Insidious"].map((opt) => {
                            const isSelected = formData.hearingLossOnset === opt;
                            return (
                              <TouchableOpacity
                                key={opt}
                                activeOpacity={0.75}
                                onPress={() =>
                                  handleRadioChange("hearingLossOnset", opt)
                                }
                                style={[
                                  styles.radioButton,
                                  isSelected && styles.radioButtonActive,
                                ]}
                              >
                                <View pointerEvents="none">
                                  <RadioButton value={opt} color="#2D9F88" />
                                </View>
                                <Text style={styles.radioText}>{opt}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </RadioButton.Group>

                      <Text style={styles.labelIndented}>
                        Duration of hearing loss:
                      </Text>
                      <RadioButton.Group
                        onValueChange={(value) =>
                          handleRadioChange("hearingLossDuration", value)
                        }
                        value={formData.hearingLossDuration}
                      >
                        <View style={styles.radioIndented}>
                          {[
                            { value: "Preexisting", label: "Preexisting" },
                            { value: "WithOrFollowing", label: "With or following vertigo" },
                            { value: "Complete", label: "Complete hearing loss" },
                            { value: "Fluctuating", label: "Fluctuating hearing loss" },
                          ].map((opt) => {
                            const isSelected = formData.hearingLossDuration === opt.value;
                            return (
                              <TouchableOpacity
                                key={opt.value}
                                activeOpacity={0.75}
                                onPress={() =>
                                  handleRadioChange("hearingLossDuration", opt.value)
                                }
                                style={[
                                  styles.radioButton,
                                  isSelected && styles.radioButtonActive,
                                ]}
                              >
                                <View pointerEvents="none">
                                  <RadioButton value={opt.value} color="#2D9F88" />
                                </View>
                                <Text style={styles.radioText}>{opt.label}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </RadioButton.Group>

                      <Text style={styles.labelIndented}>
                        Hearing loss progression:
                      </Text>
                      <RadioButton.Group
                        onValueChange={(value) =>
                          handleRadioChange("hearingLossProgression", value)
                        }
                        value={formData.hearingLossProgression}
                      >
                        <View style={styles.radioIndented}>
                          {[
                            { value: "NonProgressive", label: "Non-progressive" },
                            { value: "Progressive", label: "Progressive" },
                          ].map((opt) => {
                            const isSelected = formData.hearingLossProgression === opt.value;
                            return (
                              <TouchableOpacity
                                key={opt.value}
                                activeOpacity={0.75}
                                onPress={() =>
                                  handleRadioChange("hearingLossProgression", opt.value)
                                }
                                style={[
                                  styles.radioButton,
                                  isSelected && styles.radioButtonActive,
                                ]}
                              >
                                <View pointerEvents="none">
                                  <RadioButton value={opt.value} color="#2D9F88" />
                                </View>
                                <Text style={styles.radioText}>{opt.label}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </RadioButton.Group>
                    </>
                  )}
                </>
              )}

              {formData.symptoms.includes("Cerebellar symptoms") && (
                <>
                  <Text style={styles.labelIndented}>Cerebellar symptoms:</Text>
                  {[
                    "Unsteady gait/difficulty walking straight",
                    "Dysarthria",
                    "Difficulty combing hair",
                    "Weakness of limbs",
                  ].map((symptom) => {
                    const isChecked = formData.cerebellumSymptoms.includes(symptom);
                    return (
                      <TouchableOpacity
                        key={symptom}
                        activeOpacity={0.75}
                        onPress={() =>
                          handleCheckboxChange("cerebellumSymptoms", symptom)
                        }
                        style={[
                          styles.checkboxIndented,
                          isChecked && styles.checkboxContainerActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <Checkbox
                            status={isChecked ? "checked" : "unchecked"}
                            color="#2D9F88"
                          />
                        </View>
                        <Text style={styles.checkboxText}>{symptom}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </>
              )}

              {formData.symptoms.includes("Cranial nerve dysfunction") && (
                <>
                  <Text style={styles.labelIndented}>
                    Cranial nerve dysfunction:
                  </Text>
                  {[
                    "Hyposmia",
                    "Blurring of vision",
                    "Diplopia",
                    "Loss of sensation on face",
                    "Incomplete closure of eye",
                    "Deviation of angle of mouth",
                    "Alteration of taste",
                    "Difficulty swallowing",
                    "Dysphonia",
                    "Difficulty movements of neck or shoulder",
                    "Difficulty movements of tongue",
                  ].map((symptom) => {
                    const isChecked = formData.cranialNerveSymptoms.includes(symptom);
                    return (
                      <TouchableOpacity
                        key={symptom}
                        activeOpacity={0.75}
                        onPress={() =>
                          handleCheckboxChange("cranialNerveSymptoms", symptom)
                        }
                        style={[
                          styles.checkboxIndented,
                          isChecked && styles.checkboxContainerActive,
                        ]}
                      >
                        <View pointerEvents="none">
                          <Checkbox
                            status={isChecked ? "checked" : "unchecked"}
                            color="#2D9F88"
                          />
                        </View>
                        <Text style={styles.checkboxText}>{symptom}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </>
              )}
            </>
          )}

          {/* Step 14: Medication History */}
          {step === 14 && (
            <>
              <Text style={styles.sectionTitle}>Medication History</Text>
              <Text style={styles.label}>
                Is the patient on any drugs or has taken these drugs in the
                recent past?
              </Text>

              <Text style={styles.categoryLabel}>Antiepileptics:</Text>
              {[
                "Carbamazepine",
                "Phenytoin",
                "Valproate",
                "Lamotrigine",
                "Gabapentin",
                "Vigabatrin",
                "Oxcarbazepine",
              ].map((drug) => {
                const isChecked = formData.antiepileptics.includes(drug);
                return (
                  <TouchableOpacity
                    key={drug}
                    activeOpacity={0.75}
                    onPress={() => handleCheckboxChange("antiepileptics", drug)}
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{drug}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.categoryLabel}>Antipsychotics:</Text>
              {[
                "Chlorpromazine",
                "Haloperidol",
                "Thioridazine",
                "Risperidone",
                "Olanzapine",
                "Quetiapine",
                "Clozapine",
              ].map((drug) => {
                const isChecked = formData.antipsychotics.includes(drug);
                return (
                  <TouchableOpacity
                    key={drug}
                    activeOpacity={0.75}
                    onPress={() => handleCheckboxChange("antipsychotics", drug)}
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{drug}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.categoryLabel}>Ototoxic Drugs:</Text>
              {[
                "Cisplatin",
                "Carboplatin",
                "Aminoglycosides",
                "Loop diuretics",
                "Quinine",
                "Erythromycin",
                "Aspirin",
                "Vancomycin",
              ].map((drug) => {
                const isChecked = formData.ototoxicDrugs.includes(drug);
                return (
                  <TouchableOpacity
                    key={drug}
                    activeOpacity={0.75}
                    onPress={() => handleCheckboxChange("ototoxicDrugs", drug)}
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{drug}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={[styles.categoryLabel, { marginTop: Spacing.lg }]}>Medications Taken for Vertigo:</Text>
              {[
                "Benzodiazepines",
                "Labyrinthine sedatives (Cinnarizine, Meclizine, Prochlorperazine, etc)",
                "Betahistine",
                "None of the above",
              ].map((medication) => {
                const isChecked = formData.medicationsTaken.includes(medication);
                return (
                  <TouchableOpacity
                    key={medication}
                    activeOpacity={0.75}
                    onPress={() =>
                      handleCheckboxChange("medicationsTaken", medication)
                    }
                    style={[
                      styles.checkboxContainer,
                      isChecked && styles.checkboxContainerActive,
                    ]}
                  >
                    <View pointerEvents="none">
                      <Checkbox
                        status={isChecked ? "checked" : "unchecked"}
                        color="#2D9F88"
                      />
                    </View>
                    <Text style={styles.checkboxText}>{medication}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={[styles.categoryLabel, { marginTop: Spacing.lg }]}>Medications taken for current vertigo episode</Text>
              <TextInput
                style={styles.input}
                placeholder="List any medications "
                value={formData.otherMedications}
                onChangeText={(text) => handleInputChange("otherMedications", text)}
              />
            </>
          )}

          {/* Step 15: Treatment History */}
          {step === 15 && (
            <>
              <Text style={styles.sectionTitle}>Treatment History</Text>
              <Text style={styles.label}>
                Has the patient tried any physical maneuvers (e.g., Epley maneuver) or Vestibular Rehabilitation Therapy (VRT)?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => {
                  handleRadioChange("hasTreatmentHistory", value);
                  if (value === "No") {
                    handleInputChange("treatmentHistory", "");
                  }
                }}
                value={formData.hasTreatmentHistory}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => handleRadioChange("hasTreatmentHistory", "Yes")}
                  >
                    <RadioButton value="Yes" color="#2D9F88" />
                    <Text style={styles.radioText}>Yes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => {
                      handleRadioChange("hasTreatmentHistory", "No");
                      handleInputChange("treatmentHistory", "");
                    }}
                  >
                    <RadioButton value="No" color="#2D9F88" />
                    <Text style={styles.radioText}>No</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>

              {formData.hasTreatmentHistory === "Yes" && (
                <TextInput
                  style={styles.textArea}
                  placeholder="Describe previous treatments and outcomes"
                  multiline
                  numberOfLines={4}
                  value={formData.treatmentHistory}
                  onChangeText={(text) => handleInputChange("treatmentHistory", text)}
                  testID="treatment-history-input"
                />
              )}
            </>
          )}

          {/* Step 16: Additional Info */}
          {step === 16 && (
            <>
              <Text style={styles.sectionTitle}>Final Step</Text>
              <Text style={styles.label}>
                Any other information you'd like to provide about the patient's condition?
              </Text>
              <RadioButton.Group
                onValueChange={(value) => {
                  handleRadioChange("hasAdditionalInfo", value);
                  if (value === "No") {
                    handleInputChange("additionalInfo", "");
                  }
                }}
                value={formData.hasAdditionalInfo}
              >
                <View style={styles.radioContainer}>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => handleRadioChange("hasAdditionalInfo", "Yes")}
                  >
                    <RadioButton value="Yes" color="#2D9F88" />
                    <Text style={styles.radioText}>Yes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.radioButton}
                    onPress={() => {
                      handleRadioChange("hasAdditionalInfo", "No");
                      handleInputChange("additionalInfo", "");
                    }}
                  >
                    <RadioButton value="No" color="#2D9F88" />
                    <Text style={styles.radioText}>No</Text>
                  </TouchableOpacity>
                </View>
              </RadioButton.Group>

              {formData.hasAdditionalInfo === "Yes" && (
                <TextInput
                  style={styles.textArea}
                  placeholder="Additional notes"
                  multiline
                  numberOfLines={4}
                  value={formData.additionalInfo}
                  onChangeText={(text) => handleInputChange("additionalInfo", text)}
                  testID="additional-info-input"
                />
              )}
            </>
          )}
        </View>

        {/* Navigation Buttons */}
        {step < totalSteps ? (
          <View style={styles.buttonContainer}>
            {step > 1 ? (
              <TouchableOpacity style={styles.navButton} onPress={prevStep}>
                <Text style={styles.buttonText}>Previous</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ width: 1 }} />
            )}

            <TouchableOpacity style={styles.mainButton} onPress={nextStep}>
              <Text style={styles.buttonText}>Next</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.step16ActionsContainer}>
            {/* Primary Action Button: Text-only Gemini AI Analysis (independent of camera) */}
            <TouchableOpacity
              style={[styles.step16PrimaryButton, isAnalyzingGemini && { opacity: 0.75 }]}
              activeOpacity={0.8}
              disabled={isAnalyzingGemini}
              onPress={handleAnalyzeWithGemini}
            >
              {isAnalyzingGemini ? (
                <>
                  <ActivityIndicator size="small" color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.step16PrimaryButtonText}>Analyzing</Text>
                </>
              ) : (
                <>
                  <Ionicons name="sparkles" size={18} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.step16PrimaryButtonText}>Ckeck Result</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Secondary Actions Row: Previous & Save Only */}
            <View style={styles.step16SecondaryRow}>
              <TouchableOpacity
                style={styles.step16PrevButton}
                onPress={prevStep}
                activeOpacity={0.8}
                disabled={isAnalyzingGemini}
              >
                <Ionicons name="arrow-back" size={16} color="#00796B" style={{ marginRight: 4 }} />
                <Text style={styles.step16PrevButtonText}>Previous</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.step16SaveButton}
                onPress={() => handleSubmit()}
                activeOpacity={0.8}
                disabled={isAnalyzingGemini}
              >
                <Ionicons name="save-outline" size={16} color="#fff" style={{ marginRight: 4 }} />
                <Text style={styles.step16SaveButtonText}>Save Only</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {currentTiTrATE && (
        <TiTrATESupplementModal
          visible={showTiTrATEModal}
          initialValues={currentTiTrATE}
          onSaveAndProceed={handleSaveSupplementAndProceed}
          onClose={() => setShowTiTrATEModal(false)}
        />
      )}

      <HitCameraCaptureModal
        visible={showCameraExamModal}
        onClose={() => setShowCameraExamModal(false)}
        onExamComplete={handleExamComplete}
      />

      <ClassificationSummaryModal
        visible={showClassificationModal}
        result={classificationResult}
        onVerifyWithCamera={() => {
          setShowClassificationModal(false);
          setShowOtoneuroModal(true);
        }}
        onClose={() => {
          setShowClassificationModal(false);
          router.replace("/(tabs)/Home");
        }}
      />

      <OtoneurologicalExamModal
        visible={showOtoneuroModal}
        provisionalTitle={classificationResult?.summaryTitle || "Provisional Assessment"}
        isVerifying={isVerifyingOtoneuro}
        onClose={() => {
          setShowOtoneuroModal(false);
          setShowClassificationModal(true);
        }}
        onSubmitVerification={handleOtoneuroVerificationSubmit}
      />
      <Modal
        visible={Boolean(duplicateMatch)}
        transparent
        animationType="fade"
        onRequestClose={() => setDuplicateMatch(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            justifyContent: "center",
            alignItems: "center",
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: "#FFFFFF",
              borderRadius: 20,
              padding: 22,
              width: "100%",
              maxWidth: 420,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "800", color: "#0F172A", marginBottom: 6 }}>
              Existing Patient Record Found
            </Text>
            <Text style={{ fontSize: 14, color: "#475569", marginBottom: 14, lineHeight: 20 }}>
              {duplicateMatch?.name} (ID: {duplicateMatch?.id}) matches the entered Name, Email, Age, and Sex. What would you like to do?
            </Text>

            <TouchableOpacity
              style={{
                backgroundColor: "#00796B",
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: "center",
                marginBottom: 10,
              }}
              onPress={() => {
                const targetId = duplicateMatch?.id;
                setDuplicateMatch(null);
                if (targetId) router.push(`/PatientDetail/${targetId}`);
              }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 14 }}>
                View Existing Record & ML Result
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                backgroundColor: "#E0F2F1",
                borderWidth: 1,
                borderColor: "#2D9F88",
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: "center",
                marginBottom: 10,
              }}
              onPress={async () => {
                const targetId = duplicateMatch?.id;
                setDuplicateMatch(null);
                if (!targetId) return;
                try {
                  const res = await fetch(`${API_BASE_URL}/patients/${encodeURIComponent(targetId)}`);
                  if (res.ok) {
                    const existing = await res.json();
                    setFormData((prev) => ({
                      ...prev,
                      ...existing,
                      ...(existing.medicalData || {}),
                      id: targetId,
                    }));
                  } else {
                    setFormData((prev) => ({ ...prev, id: targetId }));
                  }
                } catch {
                  setFormData((prev) => ({ ...prev, id: targetId }));
                }
                setActivePatientId(targetId);
                setEditingMode(true);
                setStep(2);
              }}
            >
              <Text style={{ color: "#00796B", fontWeight: "700", fontSize: 14 }}>
                Update Existing Patient's Data
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                backgroundColor: "#F8FAFC",
                borderWidth: 1,
                borderColor: "#CBD5E1",
                borderRadius: 12,
                paddingVertical: 11,
                alignItems: "center",
                marginBottom: 8,
              }}
              onPress={() => {
                setDuplicateMatch(null);
                setStep(2);
              }}
            >
              <Text style={{ color: "#334155", fontWeight: "700", fontSize: 14 }}>
                Insert as New Patient Details
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{ paddingVertical: 8, alignItems: "center" }}
              onPress={() => setDuplicateMatch(null)}
            >
              <Text style={{ color: "#64748B", fontWeight: "600", fontSize: 13 }}>
                Cancel
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};
const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 16,
    backgroundColor: colors.lightGray,
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: colors.primaryDark,
  },
  progressContainer: {
    marginBottom: 16,
  },
  progressText: {
    fontSize: 14,
    color: colors.textMedium,
    marginBottom: 6,
  },
  progressBar: {
    height: 8,
    borderRadius: 4,
  },
  formCard: {
    backgroundColor: colors.white,
    borderRadius: 8,
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.primaryDark,
    marginBottom: 16,
  },
  label: {
    fontSize: 16,
    fontWeight: "500",
    color: colors.textDark,
    marginBottom: 8,
  },
  sublabel: {
    fontSize: 14,
    fontStyle: "italic",
    color: colors.textLight,
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: 12,
    marginBottom: 16,
    backgroundColor: colors.white,
    fontSize: 16,
  },
  textArea: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: 12,
    marginBottom: 16,
    backgroundColor: colors.white,
    fontSize: 16,
    height: 100,
    textAlignVertical: "top",
  },
  rowContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  halfInput: {
    flex: 1,
    marginRight: 8,
  },
  dropdownStyle: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: 4,
    backgroundColor: colors.white,
  },
  radioRowContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  radioOption: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 8,
    marginBottom: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
  },
  radioOptionActive: {
    borderColor: "#2D9F88",
    backgroundColor: "#E6F4F1",
  },
  radioOptionText: {
    fontSize: 15,
    color: colors.textDark,
  },
  radioContainer: {
    marginBottom: 16,
  },
  radioButton: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  radioButtonActive: {
    borderColor: "#2D9F88",
    backgroundColor: "#E6F4F1",
  },
  radioText: {
    fontSize: 16,
    color: colors.textDark,
    marginLeft: 4,
    flex: 1,
  },
  radioIndented: {
    marginLeft: 16,
    marginBottom: 16,
  },
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  checkboxContainerActive: {
    borderColor: "#2D9F88",
    backgroundColor: "#E6F4F1",
  },
  checkboxIndented: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    marginLeft: 24,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  checkboxText: {
    fontSize: 16,
    color: colors.textDark,
    marginLeft: 8,
    flex: 1,
  },
  durationContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    marginBottom: 16,
  },
  durationItem: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 12,
    marginBottom: 8,
  },
  durationInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: 10,
    width: 60,
    marginRight: 8,
    textAlign: "center",
  },
  durationLabel: {
    fontSize: 14,
    color: colors.textDark,
  },
  labelIndented: {
    fontSize: 16,
    fontWeight: "500",
    color: colors.textDark,
    marginBottom: 8,
    marginLeft: 16,
  },
  categoryLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textDark,
    marginTop: 16,
    marginBottom: 8,
  },
  divider: {
    height: 1,
    backgroundColor: colors.mediumGray,
    marginVertical: 16,
  },
  buttonContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 24,
  },
  navButton: {
    backgroundColor: colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 6,
    minWidth: 120,
    alignItems: "center",
    justifyContent: "center",
  },
  mainButton: {
    backgroundColor: colors.primaryDark,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 6,
    minWidth: 120,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: "600",
  },
  step16ActionsContainer: {
    marginTop: 12,
    marginBottom: 28,
    gap: 12,
    width: "100%",
  },
  step16PrimaryButton: {
    backgroundColor: "#00796B",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#00796B",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  step16PrimaryButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  step16SecondaryRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  step16PrevButton: {
    flex: 1,
    backgroundColor: "#E0F2F1",
    borderWidth: 1.5,
    borderColor: "#00796B",
    paddingVertical: 12,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  step16PrevButtonText: {
    color: "#00796B",
    fontSize: 15,
    fontWeight: "600",
  },
  step16SaveButton: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  step16SaveButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
  definitionToggle: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E0F2F1",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 16,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#B2DFDB",
  },
  definitionToggleText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#00796B",
  },
  definitionCard: {
    backgroundColor: "#F4FBF9",
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    marginBottom: 14,
    borderLeftWidth: 4,
    borderLeftColor: "#2D9F88",
    borderWidth: 1,
    borderColor: "#B2DFDB",
  },
  definitionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  definitionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#00796B",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  definitionContent: {
    fontSize: 14,
    lineHeight: 20,
    color: "#2C3E50",
  },
  selectableCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#E0E0E0",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginBottom: 10,
    backgroundColor: "#FAFAFA",
  },
  selectableCardActive: {
    borderColor: "#2D9F88",
    backgroundColor: "#E8F5E9",
  },
  selectableCardText: {
    fontSize: 16,
    fontWeight: "500",
    color: colors.textDark,
    marginLeft: 8,
  },
  nonVertigoContainer: {
    marginTop: 8,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#E0E0E0",
  },
  symptomOptionBox: {
    backgroundColor: "#F9FAFB",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 12,
    marginBottom: 12,
  },
  symptomHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  symptomRadioRow: {
    flexDirection: "row",
    alignItems: "center",
    cursor: "pointer" as any,
  },
  symptomOptionTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1F2937",
    marginLeft: 6,
  },
  defInlineLink: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    backgroundColor: "#E0F2F1",
    cursor: "pointer" as any,
  },
  defInlineLinkText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#00796B",
    marginRight: 4,
  },
  unsupportedNoticeBox: {
    marginTop: 16,
    padding: 16,
    backgroundColor: "#F5EEFA",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#C084FC",
  },
  noticeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  noticeHeaderTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#6B21A8",
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 22,
    color: "#581C87",
    fontWeight: "700",
    marginBottom: 16,
  },
  noticeActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  saveRecordButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#7E22CE",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 6,
  },
  saveRecordButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  returnHomeButton: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EDE9FE",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#C084FC",
  },
  returnHomeButtonText: {
    color: "#6B21A8",
    fontSize: 14,
    fontWeight: "600",
  },
});

export default AddPatient;
