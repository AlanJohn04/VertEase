import React, { useState, useCallback, useEffect } from "react";
import {
  StyleSheet, Text, View, TextInput, Pressable, Image,
  TouchableOpacity, Alert, StatusBar, ActivityIndicator,
  ScrollView, KeyboardAvoidingView, Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Checkbox } from "react-native-paper";
import Button from "../../components/shared/Button";
import { useAuth, UserRole } from "../../api/AuthContext";
import { uploadImageToFirebase } from "../../utils/imageUpload";
import { getAuthInstance } from "../../api/firebaseConfig";
import { API_BASE_URL } from "../../api/config";
import { Colors, Shadows, BorderRadius, Typography, Spacing } from "../../constants/theme";

export default function SignUp() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const [userRole, setUserRole] = useState<UserRole>(
    params?.role === "patient" ? "patient" : "practitioner"
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"Male" | "Female" | "Other" | "">("");
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem("termsAccepted").then((val) => {
        if (val === "true") {
          setAgreedToTerms(true);
        }
      });
    }, [])
  );

  const handleToggleTerms = async () => {
    const nextVal = !agreedToTerms;
    setAgreedToTerms(nextVal);
    await AsyncStorage.setItem("termsAccepted", nextVal ? "true" : "false");
    if (nextVal) {
      await AsyncStorage.setItem("disclaimerAccepted", "true");
    }
  };

  const { signUp, updateUserProfile } = useAuth();

  const validateForm = () => {
    if (!fullName.trim()) { setError("Please enter your full name"); return false; }
    if (!email.trim()) { setError("Please enter your email address"); return false; }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) { setError("Please enter a valid email address"); return false; }
    if (!phoneNumber.trim()) { setError("Please enter your phone number"); return false; }
    const rawDigits = phoneNumber.replace(/\D/g, "");
    if (rawDigits.length < 10) { setError("Please enter a valid phone number (at least 10 digits)"); return false; }
    if (userRole === "patient") {
      if (!age.trim() || isNaN(Number(age.trim())) || Number(age.trim()) <= 0) {
        setError("Please enter a valid age");
        return false;
      }
      if (!sex) {
        setError("Please select your sex");
        return false;
      }
    } else {
      if (!specialty.trim()) {
        setError("Please enter your medical specialty");
        return false;
      }
    }
    if (!password) { setError("Please enter a password"); return false; }
    if (password.length < 6) { setError("Password must be at least 6 characters"); return false; }
    if (password !== confirmPassword) { setError("Passwords do not match"); return false; }
    if (!agreedToTerms) { setError("Please accept the terms and conditions"); return false; }
    setError("");
    return true;
  };

  const handleSignUp = async () => {
    if (!validateForm()) return;
    setIsLoading(true);
    setError("");
    try {
      const createdUser = await signUp(
        email.trim().toLowerCase(),
        password,
        fullName.trim(),
        userRole,
        "",
        phoneNumber.trim(),
        {
          specialty: userRole === "practitioner" ? specialty.trim() : undefined,
          age: userRole === "patient" ? age.trim() : undefined,
          sex: userRole === "patient" ? sex : undefined,
        }
      );
      let imageUrl = "";
      const auth = getAuthInstance();
      const currentUser = auth?.currentUser;
      if (profileImage && currentUser?.uid) {
        imageUrl = await uploadImageToFirebase(profileImage, currentUser.uid);
        await updateUserProfile(undefined, imageUrl);
      }
      const generatedId =
        userRole === "patient"
          ? createdUser?.patientCode
          : createdUser?.practitionerCode;
      const targetRoute =
        userRole === "patient" ? "/(patient)/PatientHome" : "/(tabs)/Home";

      if (Platform.OS === "web") {
        window.alert(
          `Your ${userRole} account has been created!\n${
            generatedId ? `Your unique ${userRole === "patient" ? "Patient ID" : "Practitioner ID"}: ${generatedId}` : ""
          }`
        );
        router.replace(targetRoute);
      } else {
        Alert.alert(
          "Account Created",
          `Your ${userRole} account has been created successfully!${
            generatedId ? `\n\nYour ${userRole === "patient" ? "Patient ID" : "Practitioner ID"}: ${generatedId}` : ""
          }`,
          [{ text: "Continue", onPress: () => router.replace(targetRoute) }]
        );
      }
    } catch (error: any) {
      setError(error.message || "Failed to create account");
    } finally {
      setIsLoading(false);
    }
  };

  const pickImage = async () => {
    try {
      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (!result.canceled) {
        setProfileImage(result.assets[0].uri);
        setImageFile(result.assets[0]);
      }
    } catch (err) {
      console.error("Error picking image:", err);
    }
  };

  const isPatient = userRole === "patient";

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <StatusBar translucent={false} backgroundColor={Colors.background} barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Back */}
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/login");
          }}
        >
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>SIGN UP</Text>
        </View>

        {/* Role Selection */}
        <View style={styles.roleSelectorBox}>
          <TouchableOpacity
            style={[
              styles.roleSelectorTab,
              userRole === "practitioner" && styles.roleSelectorTabActive,
            ]}
            onPress={() => setUserRole("practitioner")}
            activeOpacity={0.8}
          >
            <Ionicons
              name="medkit"
              size={18}
              color={userRole === "practitioner" ? Colors.white : Colors.primary}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.roleSelectorTabText,
                userRole === "practitioner" && styles.roleSelectorTabTextActive,
              ]}
            >
              Medical Practitioner
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.roleSelectorTab,
              userRole === "patient" && styles.roleSelectorTabActive,
            ]}
            onPress={() => setUserRole("patient")}
            activeOpacity={0.8}
          >
            <Ionicons
              name="heart"
              size={18}
              color={userRole === "patient" ? Colors.white : Colors.info}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.roleSelectorTabText,
                userRole === "patient" && styles.roleSelectorTabTextActive,
              ]}
            >
              Patient
            </Text>
          </TouchableOpacity>
        </View>

        {/* Avatar Picker */}
        <TouchableOpacity style={styles.avatarPicker} onPress={pickImage}>
          {profileImage ? (
            <Image source={{ uri: profileImage }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Ionicons name="camera" size={24} color={Colors.textMuted} />
              <Text style={styles.avatarText}>Photo</Text>
            </View>
          )}
          <View style={styles.avatarEditBadge}>
            <Ionicons name="add" size={16} color={Colors.white} />
          </View>
        </TouchableOpacity>

        {/* Error */}
        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={18} color={Colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* Form */}
        <View style={styles.form}>
          {/* Username */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Enter username</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="person-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Username"
                placeholderTextColor={Colors.textMuted}
                value={fullName}
                onChangeText={setFullName}
                editable={!isLoading}
              />
            </View>
          </View>

          {/* Email */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Enter your email</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="your@email.com"
                placeholderTextColor={Colors.textMuted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!isLoading}
              />
            </View>
          </View>

          {/* Phone Number */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Enter phone number</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="call-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="e.g. 9151112233 or +91..."
                placeholderTextColor={Colors.textMuted}
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                keyboardType="phone-pad"
                maxLength={16}
                editable={!isLoading}
              />
            </View>
          </View>

          {[
            { label: "Create password", value: password, setter: setPassword, placeholder: "Min 6 characters" },
            { label: "Confirm Password", value: confirmPassword, setter: setConfirmPassword, placeholder: "Re-enter password" },
          ].map((field, i) => (
            <View key={i} style={styles.inputGroup}>
              <Text style={styles.label}>{field.label}</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="key-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder={field.placeholder}
                  placeholderTextColor={Colors.textMuted}
                  value={field.value}
                  onChangeText={field.setter}
                  secureTextEntry={!showPassword}
                  editable={!isLoading}
                />
              </View>
            </View>
          ))}

          {isPatient ? (
            <>
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Age</Text>
                <View style={styles.inputWrap}>
                  <Ionicons name="calendar-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 34"
                    placeholderTextColor={Colors.textMuted}
                    value={age}
                    onChangeText={setAge}
                    keyboardType="numeric"
                    maxLength={3}
                    editable={!isLoading}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Sex</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(["Male", "Female", "Other"] as const).map((opt) => {
                    const selected = sex === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        onPress={() => setSex(opt)}
                        activeOpacity={0.8}
                        style={{
                          flex: 1,
                          paddingVertical: 12,
                          borderRadius: BorderRadius.lg,
                          borderWidth: 1,
                          borderColor: selected ? Colors.primary : Colors.border,
                          backgroundColor: selected ? "#ECFDF5" : Colors.white,
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontWeight: "600",
                            color: selected ? Colors.primaryDark : Colors.textSecondary,
                          }}
                        >
                          {opt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </>
          ) : (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Medical Specialty (Required)</Text>
              <View style={styles.inputWrap}>
                <Ionicons name="medkit-outline" size={18} color={Colors.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Neurologist / ENT / Vestibular Specialist"
                  placeholderTextColor={Colors.textMuted}
                  value={specialty}
                  onChangeText={setSpecialty}
                  editable={!isLoading}
                />
              </View>
            </View>
          )}
        </View>

        {/* Terms Checkbox */}
        <View style={styles.checkboxContainer}>
          <Checkbox
            status={agreedToTerms ? "checked" : "unchecked"}
            onPress={handleToggleTerms}
            color="#15803d"
          />
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", flex: 1, marginLeft: 8 }}>
            <TouchableOpacity onPress={handleToggleTerms} activeOpacity={0.7}>
              <Text style={styles.termsText}>Please accept the </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push("/Terms")}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            >
              <Text style={styles.termsLink}>terms and conditions</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* CTA */}
        {isLoading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.loadingLabel}>Creating your account...</Text>
          </View>
        ) : (
          <View style={styles.buttonWrap}>
            <Button text="Submit information" onPress={handleSignUp} disabled={isLoading} />
          </View>
        )}

        {/* Footer */}
        <Pressable
          onPress={() => router.push("/login")}
          disabled={isLoading}
          style={{ marginTop: 8, marginBottom: 30, alignItems: "center" }}
        >
          <Text style={styles.footerText}>
            Already have an account? <Text style={styles.footerLink}>Sign In</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: Spacing.xxl,
    paddingTop: 50,
    backgroundColor: Colors.background,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.white, alignItems: "center", justifyContent: "center",
    ...Shadows.sm, marginBottom: Spacing.xl,
  },
  header: { alignItems: "center", marginBottom: Spacing.xxl },
  title: { ...Typography.title1, color: Colors.textPrimary, marginBottom: Spacing.xs },
  subtitle: { ...Typography.body, color: Colors.textMuted, marginBottom: Spacing.md },
  roleBadge: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 5, borderRadius: BorderRadius.pill,
  },
  patientBadge: { backgroundColor: Colors.info },
  practitionerBadge: { backgroundColor: Colors.primary },
  roleBadgeText: { ...Typography.caption, color: Colors.white, fontWeight: "700", letterSpacing: 1, marginLeft: 4 },
  avatarPicker: { alignSelf: "center", marginBottom: Spacing.xxl, position: "relative" },
  avatarImage: { width: 100, height: 100, borderRadius: 50, borderWidth: 3, borderColor: Colors.primary },
  avatarPlaceholder: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: Colors.surfaceElevated, borderWidth: 2, borderColor: Colors.border,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { ...Typography.caption, color: Colors.textMuted, marginTop: 2 },
  avatarEditBadge: {
    position: "absolute", bottom: 2, right: 2,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: Colors.white,
  },
  errorBox: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#FEF2F2", borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.xl,
    borderWidth: 1, borderColor: "#FECACA",
  },
  errorText: { ...Typography.callout, color: Colors.danger, marginLeft: Spacing.sm, flex: 1 },
  form: { marginBottom: Spacing.xl },
  inputGroup: { marginBottom: Spacing.lg },
  label: { ...Typography.callout, color: Colors.textSecondary, marginBottom: 6, marginLeft: 4 },
  inputWrap: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.white, borderRadius: BorderRadius.md,
    borderWidth: 1.5, borderColor: Colors.border,
    paddingHorizontal: Spacing.lg, height: 52,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 16, color: Colors.textPrimary },
  footerText: { ...Typography.callout, color: Colors.textMuted, textAlign: "center", marginBottom: Spacing.xl },
  footerLink: { color: Colors.primary, fontWeight: "700" },
  loadingWrap: { alignItems: "center", marginVertical: Spacing.xxl },
  loadingLabel: { ...Typography.callout, color: Colors.textMuted, marginTop: Spacing.sm },
  buttonWrap: { paddingBottom: 40 },
  roleSelectorBox: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderRadius: BorderRadius.md,
    padding: 4,
    marginBottom: Spacing.xxl,
    marginHorizontal: Spacing.sm,
  },
  roleSelectorTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: BorderRadius.sm,
  },
  roleSelectorTabActive: {
    backgroundColor: Colors.primary,
  },
  roleSelectorTabText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  roleSelectorTabTextActive: {
    color: Colors.white,
    fontWeight: "700",
  },
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.lg,
    paddingHorizontal: Spacing.xs,
  },
  termsText: {
    ...Typography.callout,
    color: "#1F2937",
    marginLeft: Spacing.sm,
  },
  termsLink: {
    color: "#15803d",
    fontWeight: "700",
    fontStyle: "italic",
    textDecorationLine: "underline",
  },
});
