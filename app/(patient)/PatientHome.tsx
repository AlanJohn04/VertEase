import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../api/AuthContext";
import { StatusBar } from "expo-status-bar";
import Button from "../../components/shared/Button";
import { useRouter, useFocusEffect } from "expo-router";
import { API_BASE_URL } from "@/api/config";
import { fetchPatientMLPrediction, MLPredictionResult } from "@/utils/mlPrediction";
import { Colors, Shadows, BorderRadius, Typography, Spacing } from "../../constants/theme";
import { NotificationsModal } from "@/components/shared/NotificationsModal";
import { AppointmentsModal, SyncedAppointment } from "@/components/shared/AppointmentsModal";

export default function PatientHome() {
  const { user, logout, refreshUser } = useAuth();
  const router = useRouter();

  const [patientData, setPatientData] = useState<any>(null);
  const [mlResult, setMlResult] = useState<MLPredictionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [pracSearch, setPracSearch] = useState("");
  const [pracResults, setPracResults] = useState<
    { uid: string; displayName: string; id: string; role: string }[]
  >([]);
  const [pracLookupErr, setPracLookupErr] = useState("");
  const [sendingReq, setSendingReq] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [appointments, setAppointments] = useState<SyncedAppointment[]>([]);
  const [showNotifsModal, setShowNotifsModal] = useState(false);
  const [showApptsModal, setShowApptsModal] = useState(false);

  const loadSyncData = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const [notifRes, apptRes] = await Promise.all([
        fetch(`${API_BASE_URL}/notifications/${encodeURIComponent(user.uid)}`),
        fetch(`${API_BASE_URL}/appointments?uid=${encodeURIComponent(user.uid)}&role=patient`),
      ]);
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setUnreadCount(nData.unreadCount || 0);
      }
      if (apptRes.ok) {
        const aData = await apptRes.json();
        setAppointments(Array.isArray(aData) ? aData : []);
      }
    } catch (err) {
      console.warn("Error loading patient sync data:", err);
    }
  }, [user?.uid]);

  useEffect(() => {
    loadPatientData();
    loadSyncData();
  }, [user?.uid]);

  useFocusEffect(
    React.useCallback(() => {
      loadPatientData();
      loadSyncData();
      refreshUser();
    }, [user?.uid])
  );

  const handleSearchPractitioner = async () => {
    const q = pracSearch.trim();
    if (!q) {
      setPracResults([]);
      setPracLookupErr("");
      return;
    }
    setPracResults([]);
    setPracLookupErr("");
    try {
      const res = await fetch(
        `${API_BASE_URL}/directory/search?q=${encodeURIComponent(q)}&role=practitioner`
      );
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          setPracResults(list);
        } else {
          setPracLookupErr(`No practitioner found matching "${q}".`);
        }
      } else {
        setPracLookupErr(`No practitioner found matching "${q}".`);
      }
    } catch (err) {
      setPracLookupErr("Failed to search practitioner.");
    }
  };

  const handleRequestPractitioner = async (practitionerCode: string) => {
    if (!user?.uid) return;
    setSendingReq(true);
    try {
      const res = await fetch(`${API_BASE_URL}/links/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromUid: user.uid,
          targetCode: practitionerCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Platform.OS === "web") window.alert(data.error || "Could not send request.");
        else Alert.alert("Notice", data.error || "Could not send request.");
      } else {
        if (Platform.OS === "web") {
          window.alert("Request sent to practitioner! You will be notified once approved.");
        } else {
          Alert.alert(
            "Request Sent",
            "Request sent to practitioner! You will be notified once approved."
          );
        }
        setPracResults([]);
        setPracSearch("");
      }
    } catch (err) {
      if (Platform.OS === "web") window.alert("Network error sending request.");
      else Alert.alert("Error", "Network error sending request.");
    } finally {
      setSendingReq(false);
    }
  };

  const loadPatientData = async () => {
    try {
      setLoading(true);
      const queryParams = new URLSearchParams();
      if (user?.uid) queryParams.append("uid", user.uid);
      if (user?.email) queryParams.append("email", user.email);
      if (user?.displayName) queryParams.append("name", user.displayName);

      const response = await fetch(`${API_BASE_URL}/patients-lookup/me?${queryParams.toString()}`);
      if (response.ok) {
        const data = await response.json();
        setPatientData(data);
        const prediction = await fetchPatientMLPrediction(data);
        setMlResult(prediction);
      }
    } catch (error) {
      console.error("Error loading patient data:", error);
    } finally {
      setLoading(false);
    }
  };

  const performLogout = async () => {
    try { 
      await logout(); 
    } catch (error) { 
      console.error("Logout error:", error); 
    } finally {
      router.replace("/SignIn");
    }
  };

  const handleLogout = () => {
    if (Platform.OS === "web") {
      performLogout();
    } else {
      Alert.alert("Log Out", "Are you sure you want to log out?", [
        { text: "Cancel", style: "cancel" },
        { text: "Log Out", style: "destructive", onPress: performLogout },
      ]);
    }
  };

  const conditionName = mlResult?.hasInsufficientData
    ? "No intake data entered yet"
    : mlResult?.finalDiagnosis || patientData?.cause || "Awaiting Intake Data";
  const episodeCount = Array.isArray(patientData?.episodes) ? patientData.episodes.length : 0;
  const progressPercent = Math.min(72 + episodeCount * 5, 95);

  const getSeverityLevel = (condition: string) => {
    if (condition.includes("BPPV")) return { label: "Moderate", color: Colors.warning, bg: "#FFFBEB" };
    if (condition.includes("Meniere")) return { label: "Attention Needed", color: Colors.danger, bg: "#FEF2F2" };
    return { label: "Stable", color: Colors.success, bg: "#ECFDF5" };
  };

  const severity = getSeverityLevel(conditionName);

  const myRecordId = patientData?.id || user?.patientCode || user?.uid || "";

  const quickActions = [
    {
      label: "Log Episode",
      icon: "journal",
      color: "#0EA5E9",
      bg: "#E0F2FE",
      route: `/AddPatient?isEditing=true&patientId=${encodeURIComponent(myRecordId)}&selfPatient=true`,
    },
    { label: "Exercises", icon: "fitness", color: "#22C55E", bg: "#DCFCE7", route: "/(patient)/Exercises" },
    { label: "Ask AI", icon: "star", color: "#A855F7", bg: "#F3E8FF", route: "/(tabs)/ChatBot" },
    { label: "Checkups", icon: "calendar", color: "#D97706", bg: "#FEF3C7", route: "/(patient)/Checkups" },
  ];

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.greeting}>Good morning,</Text>
            <Text style={styles.userName}>{user?.displayName?.split(" ")[0] || "Patient"}</Text>
            {user?.patientCode ? (
              <View style={styles.idPill}>
                <Text style={styles.idPillText}>ID: {user.patientCode}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.notifBtn}
              onPress={() => setShowNotifsModal(true)}
              accessibilityLabel="Notifications"
              testID="patient-notifications-button"
            >
              <Ionicons name="notifications-outline" size={20} color={Colors.primaryDark} />
              {unreadCount > 0 && (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.profileBtn}
              onPress={() => router.push("/(patient)/profile" as any)}
              accessibilityLabel="Profile"
            >
              <Ionicons name="person" size={20} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={handleLogout}
              accessibilityLabel="Log out"
              testID="patient-logout-button"
            >
              <Ionicons name="log-out-outline" size={20} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Condition Badge */}
        <View style={styles.conditionCard}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.conditionLabel}>CONDITION & ML DIAGNOSIS</Text>
            <Text style={styles.conditionValue} numberOfLines={1}>{conditionName}</Text>
          </View>
          <View style={[styles.severityPill, { backgroundColor: severity.bg }]}>
            <View style={[styles.severityDot, { backgroundColor: severity.color }]} />
            <Text style={[styles.severityText, { color: severity.color }]}>{severity.label}</Text>
          </View>
        </View>
      </View>

      <View style={styles.content}>
        {/* Matched Practitioner OR Practitioner Search */}
        {user?.matchedPractitioner ? (
          <View style={styles.matchedCard}>
            <View style={styles.matchedIcon}>
              <Ionicons name="medkit" size={20} color={Colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.matchedOverline}>ASSIGNED PRACTITIONER (SYNCED)</Text>
              <Text style={styles.matchedName}>
                {user.matchedPractitioner.displayName || "Practitioner"}
              </Text>
              <Text style={styles.matchedMeta}>
                ID: {user.matchedPractitioner.practitionerCode || "—"}
                {user.matchedPractitioner.specialty ? ` • ${user.matchedPractitioner.specialty}` : ""}
              </Text>
            </View>
            <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
          </View>
        ) : (
          <View style={styles.linkSearchCard}>
            <Text style={styles.linkSearchTitle}>Connect with a Practitioner</Text>
            <Text style={styles.linkSearchSub}>
              Search by practitioner name or ID (e.g. PRAC-123456) to connect.
            </Text>
            <View style={styles.pracSearchRow}>
              <TextInput
                style={styles.pracSearchInput}
                placeholder="Search name or Practitioner ID..."
                placeholderTextColor={Colors.textMuted}
                value={pracSearch}
                onChangeText={(txt) => {
                  setPracSearch(txt);
                  if (!txt.trim()) {
                    setPracResults([]);
                    setPracLookupErr("");
                  }
                }}
                onSubmitEditing={handleSearchPractitioner}
              />
              <TouchableOpacity style={styles.pracSearchBtn} onPress={handleSearchPractitioner}>
                <Text style={styles.pracSearchBtnText}>Find</Text>
              </TouchableOpacity>
            </View>
            {pracLookupErr ? <Text style={styles.lookupErr}>{pracLookupErr}</Text> : null}
            {pracResults.map((item) => (
              <View key={item.uid} style={styles.pracPreview}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pracPreviewName}>{item.displayName}</Text>
                  <Text style={styles.pracPreviewSub}>
                    ID: {item.id} • {item.role === "practitioner" ? "Practitioner" : "Patient"}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.pracReqBtn}
                  onPress={() => handleRequestPractitioner(item.id)}
                  disabled={sendingReq}
                >
                  <Text style={styles.pracReqBtnText}>
                    {sendingReq ? "Sending..." : "Request"}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Full Medical Details CTA Button */}
        {patientData && (
          <TouchableOpacity
            style={styles.fullRecordCard}
            onPress={() => router.push(`/PatientDetail/${patientData.id}`)}
          >
            <View style={styles.recordIconWrap}>
              <Ionicons name="medical" size={24} color={Colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.recordTitle}>My Medical Record & ML Analysis</Text>
              <Text style={styles.recordSub}>Tap to view full details, symptoms & AI diagnosis</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={Colors.white} />
          </TouchableOpacity>
        )}

        {/* Progress Card */}
        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.progressLabel}>RECOVERY PROGRESS</Text>
              <Text style={styles.progressValue}>{progressPercent}%</Text>
            </View>
            <View style={styles.progressBadge}>
              <Ionicons name="trending-up" size={16} color={Colors.white} />
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
          <Text style={styles.progressSubtext}>
            {episodeCount > 0 ? `${episodeCount} vertigo episode(s) logged` : 'Recovery plan active'}
          </Text>
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsGrid}>
          {quickActions.map((action, i) => (
            <TouchableOpacity
              key={i}
              style={styles.actionCard}
              onPress={() => router.push(action.route as any)}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: action.bg }]}>
                <Ionicons name={action.icon as any} size={24} color={action.color} />
              </View>
              <Text style={styles.actionLabel}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Next Checkup (Synced) */}
        {(() => {
          const nextAppt =
            appointments.find((a) => a.status === "approved") ||
            appointments.find((a) => a.status === "pending_patient" || a.status === "pending_practitioner");
          return (
            <TouchableOpacity
              style={styles.checkupBanner}
              onPress={() => setShowApptsModal(true)}
              activeOpacity={0.75}
            >
              <View style={styles.checkupIconWrap}>
                <Ionicons name="calendar" size={20} color={Colors.accent} />
              </View>
              <View style={styles.checkupTextWrap}>
                <Text style={styles.checkupLabel}>
                  {nextAppt
                    ? nextAppt.status === "approved"
                      ? "Confirmed Checkup"
                      : nextAppt.status === "pending_patient"
                      ? "Action Needed: Practitioner Proposed Time"
                      : "Pending Practitioner Approval"
                    : "Upcoming Checkups"}
                </Text>
                <Text style={styles.checkupDate}>
                  {nextAppt
                    ? `${nextAppt.scheduledDate} • ${nextAppt.scheduledTime}`
                    : "Tap to schedule or view checkups"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          );
        })()}

        {/* Sign Out */}
        <View style={styles.logoutWrap}>
          <Button text="Sign Out" onPress={handleLogout} variant="outlined" />
        </View>
      </View>

      {user?.uid && (
        <>
          <NotificationsModal
            visible={showNotifsModal}
            onClose={() => setShowNotifsModal(false)}
            userUid={user.uid}
            userRole="patient"
            onActionComplete={() => {
              refreshUser();
              loadPatientData();
              loadSyncData();
            }}
            onOpenAppointments={() => setShowApptsModal(true)}
          />
          <AppointmentsModal
            visible={showApptsModal}
            onClose={() => setShowApptsModal(false)}
            userUid={user.uid}
            userRole="patient"
            matchedPractitionerUid={user.matchedPractitionerUid}
            onUpdated={() => {
              loadSyncData();
              loadPatientData();
            }}
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.white,
    paddingTop: 56,
    paddingBottom: Spacing.xxl,
    paddingHorizontal: Spacing.xxl,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    ...Shadows.md,
  },
  headerContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.xl,
  },
  greeting: { ...Typography.callout, color: Colors.textMuted },
  userName: { ...Typography.title1, color: Colors.textPrimary },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  notifBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F0FDF9",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#CCFBF1",
    position: "relative",
  },
  notifBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  notifBadgeText: {
    color: Colors.white,
    fontSize: 10,
    fontWeight: "800",
  },
  idPill: {
    alignSelf: "flex-start",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: 4,
  },
  idPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: Colors.primaryDark,
  },
  matchedCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0FDF9",
    borderWidth: 1,
    borderColor: "#99F6E4",
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
    gap: 12,
  },
  matchedIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#CCFBF1",
    alignItems: "center",
    justifyContent: "center",
  },
  matchedOverline: {
    fontSize: 10,
    fontWeight: "800",
    color: Colors.primaryDark,
    letterSpacing: 0.6,
  },
  matchedName: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.textPrimary,
    marginTop: 2,
  },
  matchedMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  linkSearchCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
    ...Shadows.sm,
  },
  linkSearchTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  linkSearchSub: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
    marginBottom: 10,
  },
  pracSearchRow: {
    flexDirection: "row",
    gap: 8,
  },
  pracSearchInput: {
    flex: 1,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  pracSearchBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  pracSearchBtnText: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: 13,
  },
  lookupErr: {
    color: Colors.danger,
    fontSize: 12,
    marginTop: 6,
  },
  pracPreview: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0FDF9",
    borderRadius: BorderRadius.md,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#99F6E4",
    gap: 8,
  },
  pracPreviewName: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  pracPreviewSub: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  pracReqBtn: {
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
  },
  pracReqBtnText: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: 12,
  },
  logoutBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FEE2E2",
  },
  profileBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: "#ECFDF5", alignItems: "center", justifyContent: "center",
  },
  conditionCard: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: BorderRadius.lg, padding: Spacing.lg,
  },
  conditionLabel: { ...Typography.overline, color: Colors.textMuted, marginBottom: 2 },
  conditionValue: { ...Typography.headline, color: Colors.textPrimary },
  severityPill: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: BorderRadius.pill,
  },
  severityDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  severityText: { ...Typography.caption, fontWeight: "700" },
  content: { padding: Spacing.xxl },
  fullRecordCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.primaryDark, borderRadius: BorderRadius.xl,
    padding: Spacing.xl, marginBottom: Spacing.xl, ...Shadows.md,
  },
  recordIconWrap: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center",
    marginRight: Spacing.lg,
  },
  recordTitle: { ...Typography.headline, color: Colors.white },
  recordSub: { ...Typography.caption, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  progressCard: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.xxl,
    padding: Spacing.xxl,
    marginBottom: Spacing.xxl,
    ...Shadows.glow(Colors.primary),
  },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  progressLabel: { ...Typography.overline, color: "rgba(255,255,255,0.7)" },
  progressValue: { fontSize: 44, fontWeight: "900", color: Colors.white, marginTop: 4 },
  progressBadge: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center",
  },
  progressTrack: {
    height: 6, backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 3, marginTop: Spacing.lg, marginBottom: Spacing.md,
  },
  progressFill: { height: 6, backgroundColor: Colors.white, borderRadius: 3 },
  progressSubtext: { ...Typography.callout, color: "rgba(255,255,255,0.8)" },
  sectionTitle: { ...Typography.title3, color: Colors.textPrimary, marginBottom: Spacing.lg },
  actionsGrid: {
    flexDirection: "row", flexWrap: "wrap",
    justifyContent: "space-between", marginBottom: Spacing.xxl,
  },
  actionCard: {
    width: "47%", backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl, padding: Spacing.xl,
    alignItems: "center", marginBottom: Spacing.lg, ...Shadows.sm,
  },
  actionIcon: {
    width: 52, height: 52, borderRadius: BorderRadius.lg,
    alignItems: "center", justifyContent: "center", marginBottom: Spacing.md,
  },
  actionLabel: { ...Typography.headline, color: Colors.textSecondary },
  checkupBanner: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.white, borderRadius: BorderRadius.xl,
    padding: Spacing.xl, marginBottom: Spacing.xxl, ...Shadows.sm,
  },
  checkupIconWrap: {
    width: 40, height: 40, borderRadius: BorderRadius.md,
    backgroundColor: "#EEF2FF", alignItems: "center", justifyContent: "center", marginRight: Spacing.lg,
  },
  checkupTextWrap: { flex: 1 },
  checkupLabel: { ...Typography.caption, color: Colors.textMuted },
  checkupDate: { ...Typography.headline, color: Colors.textPrimary },
  logoutWrap: { marginBottom: 40 },
});