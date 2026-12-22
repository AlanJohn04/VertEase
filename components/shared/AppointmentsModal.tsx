import React, { useEffect, useState, useMemo } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "@/api/config";
import { Colors, BorderRadius, Spacing, Typography, Shadows } from "@/constants/theme";

export interface SyncedAppointment {
  id: string;
  patientUid: string;
  practitionerUid: string;
  patientName?: string | null;
  practitionerName?: string | null;
  proposedBy: "patient" | "practitioner";
  scheduledDate: string;
  scheduledTime: string;
  type?: string | null;
  notes?: string | null;
  status: "pending_practitioner" | "pending_patient" | "approved" | "cancelled" | "completed";
}

interface AppointmentsModalProps {
  visible: boolean;
  onClose: () => void;
  userUid: string;
  userRole: "patient" | "practitioner";
  matchedPractitionerUid?: string | null;
  patientsList?: { id: string; patientUid?: string | null; name: string }[];
  onUpdated: () => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const TIME_SLOTS = [
  "09:00 AM", "09:30 AM", "10:00 AM", "10:30 AM", "11:00 AM",
  "11:30 AM", "02:00 PM", "02:30 PM", "03:00 PM", "04:00 PM", "05:00 PM",
];

function formatDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseYMD(str: string): Date {
  const parts = str.split("-").map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date();
}

const CalendarDatePicker: React.FC<{
  selectedDate: string;
  onSelectDate: (ymd: string) => void;
}> = ({ selectedDate, onSelectDate }) => {
  const today = useMemo(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }, []);

  const initial = useMemo(() => parseYMD(selectedDate), [selectedDate]);
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const daysGrid = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <View style={calStyles.container}>
      <View style={calStyles.headerRow}>
        <TouchableOpacity onPress={goPrevMonth} style={calStyles.navBtn}>
          <Ionicons name="chevron-back" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={calStyles.monthTitle}>
          {MONTHS[viewMonth]} {viewYear}
        </Text>
        <TouchableOpacity onPress={goNextMonth} style={calStyles.navBtn}>
          <Ionicons name="chevron-forward" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={calStyles.weekRow}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={calStyles.weekLabel}>
            {w}
          </Text>
        ))}
      </View>

      <View style={calStyles.grid}>
        {daysGrid.map((day, idx) => {
          if (day === null) {
            return <View key={`empty-${idx}`} style={calStyles.cell} />;
          }
          const cellDate = new Date(viewYear, viewMonth, day);
          cellDate.setHours(0, 0, 0, 0);
          const ymd = formatDateYMD(cellDate);
          const isSelected = ymd === selectedDate;
          const isToday = cellDate.getTime() === today.getTime();
          const isPast = cellDate.getTime() < today.getTime();

          return (
            <TouchableOpacity
              key={ymd}
              style={[
                calStyles.cell,
                isToday && !isSelected && calStyles.cellToday,
                isSelected && calStyles.cellSelected,
                isPast && calStyles.cellPast,
              ]}
              disabled={isPast}
              onPress={() => onSelectDate(ymd)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  calStyles.dayText,
                  isToday && !isSelected && calStyles.dayTextToday,
                  isSelected && calStyles.dayTextSelected,
                  isPast && calStyles.dayTextPast,
                ]}
              >
                {day}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export const AppointmentsModal: React.FC<AppointmentsModalProps> = ({
  visible,
  onClose,
  userUid,
  userRole,
  matchedPractitionerUid,
  patientsList = [],
  onUpdated,
}) => {
  const [appointments, setAppointments] = useState<SyncedAppointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);

  // New appointment form state
  const defaultDate = formatDateYMD(new Date(Date.now() + 86400000));
  const [selectedPatientUid, setSelectedPatientUid] = useState("");
  const [showPatientPicker, setShowPatientPicker] = useState(false);
  const [dateInput, setDateInput] = useState(defaultDate);
  const [showCalendar, setShowCalendar] = useState(false);
  const [timeInput, setTimeInput] = useState("10:30 AM");
  const [typeInput, setTypeInput] = useState("Follow-up Checkup");
  const [notesInput, setNotesInput] = useState("");

  // Counter-propose state
  const [counterId, setCounterId] = useState<string | null>(null);
  const [counterDate, setCounterDate] = useState(defaultDate);
  const [showCounterCalendar, setShowCounterCalendar] = useState(true);
  const [counterTime, setCounterTime] = useState("11:00 AM");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAppointments = async () => {
    if (!userUid) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/appointments?uid=${encodeURIComponent(userUid)}&role=${userRole}`
      );
      if (res.ok) {
        const rows = await res.json();
        setAppointments(Array.isArray(rows) ? rows : []);
      }
    } catch (err) {
      console.error("Error loading appointments:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible && userUid) {
      loadAppointments();
      if (userRole === "practitioner" && patientsList.length > 0 && !selectedPatientUid) {
        const first = patientsList[0];
        setSelectedPatientUid(first.patientUid || first.id);
      }
    }
  }, [visible, userUid, patientsList]);

  const showNotice = (title: string, msg: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}: ${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const selectedPatientObj = patientsList.find(
    (p) => (p.patientUid || p.id) === selectedPatientUid
  );

  const handleCreateAppointment = async () => {
    if (!dateInput.trim() || !timeInput.trim()) {
      showNotice("Missing Fields", "Please pick a date and time.");
      return;
    }
    if (userRole === "practitioner" && !selectedPatientUid) {
      showNotice("Select Patient", "Please choose a patient first.");
      return;
    }
    if (userRole === "patient" && !matchedPractitionerUid) {
      showNotice(
        "No Practitioner Linked",
        "Please connect with a practitioner first before scheduling a meeting."
      );
      return;
    }

    setBusyId("new");
    try {
      const res = await fetch(`${API_BASE_URL}/appointments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientUid: userRole === "patient" ? userUid : selectedPatientUid,
          practitionerUid: userRole === "practitioner" ? userUid : matchedPractitionerUid,
          proposedBy: userRole,
          scheduledDate: dateInput.trim(),
          scheduledTime: timeInput.trim(),
          type: typeInput.trim() || "Follow-up Checkup",
          notes: notesInput.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("Error", data.error || "Could not schedule meeting.");
      } else {
        showNotice(
          userRole === "practitioner" ? "Meeting Fixed" : "Request Sent",
          userRole === "practitioner"
            ? `Checkup fixed for ${dateInput} at ${timeInput} and synced with patient.`
            : `Meeting request for ${dateInput} at ${timeInput} sent to your practitioner.`
        );
        setShowNewForm(false);
        setShowCalendar(false);
        setNotesInput("");
        await loadAppointments();
        onUpdated();
      }
    } catch (err) {
      showNotice("Error", "Network error while scheduling meeting.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAppointmentAction = async (
    apptId: string,
    action: "approve" | "counter" | "cancel",
    newDate?: string,
    newTime?: string
  ) => {
    setBusyId(apptId);
    try {
      const res = await fetch(`${API_BASE_URL}/appointments/${encodeURIComponent(apptId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          actorUid: userUid,
          actorRole: userRole,
          scheduledDate: newDate,
          scheduledTime: newTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("Error", data.error || "Failed to update meeting.");
      } else {
        setCounterId(null);
        await loadAppointments();
        onUpdated();
      }
    } catch (err) {
      showNotice("Error", "Network error while updating meeting.");
    } finally {
      setBusyId(null);
    }
  };

  const getStatusBadge = (status: SyncedAppointment["status"]) => {
    switch (status) {
      case "approved":
        return { label: "Fixed / Confirmed", color: Colors.success, bg: "#DCFCE7" };
      case "pending_practitioner":
        return { label: "Awaiting Practitioner", color: Colors.warning, bg: "#FEF3C7" };
      case "pending_patient":
        return { label: "Awaiting Patient", color: Colors.info, bg: "#DBEAFE" };
      case "cancelled":
        return { label: "Cancelled", color: Colors.danger, bg: "#FEE2E2" };
      default:
        return { label: "Completed", color: Colors.textSecondary, bg: "#F1F5F9" };
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="calendar" size={22} color={Colors.info} />
              <Text style={styles.title}>Upcoming Checkups</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <TouchableOpacity
                style={styles.newBtn}
                onPress={() => setShowNewForm(!showNewForm)}
              >
                <Ionicons name={showNewForm ? "close" : "add"} size={16} color={Colors.white} />
                <Text style={styles.newBtnText}>
                  {showNewForm ? "Cancel" : userRole === "practitioner" ? "Set Meeting" : "Request"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
            {showNewForm && (
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>
                  {userRole === "practitioner"
                    ? "Initiate & Fix Checkup Time"
                    : "Request Checkup Date & Time"}
                </Text>

                {/* Multi-patient dropdown selector for practitioners */}
                {userRole === "practitioner" && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.fieldLabel}>Select Patient ({patientsList.length} available)</Text>
                    {patientsList.length === 0 ? (
                      <Text style={styles.mutedText}>No linked patients available yet.</Text>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={styles.selectorBtn}
                          onPress={() => setShowPatientPicker(!showPatientPicker)}
                          activeOpacity={0.8}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                            <Ionicons name="person-circle-outline" size={20} color={Colors.primary} />
                            <Text style={styles.selectorBtnText} numberOfLines={1}>
                              {selectedPatientObj
                                ? `${selectedPatientObj.name} (${selectedPatientObj.id})`
                                : "Choose a patient..."}
                            </Text>
                          </View>
                          <Ionicons
                            name={showPatientPicker ? "chevron-up" : "chevron-down"}
                            size={18}
                            color={Colors.textMuted}
                          />
                        </TouchableOpacity>

                        {showPatientPicker && (
                          <View style={styles.dropdownList}>
                            {patientsList.map((p) => {
                              const targetId = p.patientUid || p.id;
                              const active = selectedPatientUid === targetId;
                              return (
                                <TouchableOpacity
                                  key={p.id}
                                  style={[styles.dropdownItem, active && styles.dropdownItemActive]}
                                  onPress={() => {
                                    setSelectedPatientUid(targetId);
                                    setShowPatientPicker(false);
                                  }}
                                >
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.dropdownName, active && { color: Colors.primaryDark }]}>
                                      {p.name}
                                    </Text>
                                    <Text style={styles.dropdownId}>ID: {p.id}</Text>
                                  </View>
                                  {active && (
                                    <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />
                                  )}
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}
                      </>
                    )}
                  </View>
                )}

                {/* Calendar Date Picker Trigger */}
                <Text style={styles.fieldLabel}>Select Date</Text>
                <TouchableOpacity
                  style={styles.selectorBtn}
                  onPress={() => setShowCalendar(!showCalendar)}
                  activeOpacity={0.8}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Ionicons name="calendar-outline" size={18} color={Colors.primaryDark} />
                    <Text style={styles.selectorBtnText}>{dateInput}</Text>
                  </View>
                  <Text style={styles.pickLink}>{showCalendar ? "Hide Calendar" : "Pick on Calendar"}</Text>
                </TouchableOpacity>

                {showCalendar && (
                  <CalendarDatePicker
                    selectedDate={dateInput}
                    onSelectDate={(ymd) => {
                      setDateInput(ymd);
                      setShowCalendar(false);
                    }}
                  />
                )}

                {/* Time Slots + Custom Time */}
                <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Select Time</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {TIME_SLOTS.map((slot) => {
                      const active = timeInput === slot;
                      return (
                        <TouchableOpacity
                          key={slot}
                          style={[styles.slotChip, active && styles.slotChipActive]}
                          onPress={() => setTimeInput(slot)}
                        >
                          <Text style={[styles.slotChipText, active && styles.slotChipTextActive]}>
                            {slot}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
                <TextInput
                  style={[styles.input, { marginBottom: 10 }]}
                  value={timeInput}
                  onChangeText={setTimeInput}
                  placeholder="Or type custom time (e.g. 10:30 AM)"
                />

                <Text style={styles.fieldLabel}>Visit Type</Text>
                <TextInput
                  style={[styles.input, { marginBottom: 10 }]}
                  value={typeInput}
                  onChangeText={setTypeInput}
                  placeholder="Follow-up Checkup"
                />

                <Text style={styles.fieldLabel}>Notes (Optional)</Text>
                <TextInput
                  style={[styles.input, { marginBottom: 12 }]}
                  value={notesInput}
                  onChangeText={setNotesInput}
                  placeholder="Any instructions or symptoms to discuss"
                />

                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={handleCreateAppointment}
                  disabled={busyId === "new"}
                >
                  {busyId === "new" ? (
                    <ActivityIndicator size="small" color={Colors.white} />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {userRole === "practitioner" ? "Fix Meeting Time" : "Send Request"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={Colors.primary} />
              </View>
            ) : appointments.length === 0 ? (
              <View style={styles.centerBox}>
                <Ionicons name="calendar-outline" size={44} color={Colors.border} />
                <Text style={styles.emptyTitle}>No upcoming checkups</Text>
                <Text style={styles.mutedText}>
                  {userRole === "practitioner"
                    ? "Tap 'Set Meeting' to pick a date on the calendar and schedule a checkup."
                    : "Tap 'Request' to pick a date and send a checkup request to your practitioner."}
                </Text>
              </View>
            ) : (
              appointments.map((appt) => {
                const badge = getStatusBadge(appt.status);
                const canApprove =
                  (userRole === "practitioner" && appt.status === "pending_practitioner") ||
                  (userRole === "patient" && appt.status === "pending_patient");
                const isCounterOpen = counterId === appt.id;

                return (
                  <View key={appt.id} style={styles.apptCard}>
                    <View style={styles.apptTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.apptTitle}>{appt.type || "Follow-up Checkup"}</Text>
                        <Text style={styles.apptPartner}>
                          {userRole === "practitioner"
                            ? `Patient: ${appt.patientName || "Patient"}`
                            : `Practitioner: ${appt.practitionerName || "Practitioner"}`}
                        </Text>
                      </View>
                      <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
                      </View>
                    </View>

                    <View style={styles.timeRow}>
                      <Ionicons name="calendar-outline" size={15} color={Colors.primaryDark} />
                      <Text style={styles.timeText}>{appt.scheduledDate}</Text>
                      <Ionicons name="time-outline" size={15} color={Colors.primaryDark} style={{ marginLeft: 10 }} />
                      <Text style={styles.timeText}>{appt.scheduledTime}</Text>
                    </View>

                    {appt.notes ? <Text style={styles.notesText}>{appt.notes}</Text> : null}

                    {appt.status !== "cancelled" && appt.status !== "completed" && (
                      <View style={styles.apptActions}>
                        {canApprove && (
                          <TouchableOpacity
                            style={[styles.smallBtn, { backgroundColor: Colors.primary }]}
                            onPress={() => handleAppointmentAction(appt.id, "approve")}
                            disabled={busyId === appt.id}
                          >
                            <Ionicons name="checkmark" size={14} color={Colors.white} />
                            <Text style={styles.smallBtnWhiteText}>Accept Timing</Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: "#EFF6FF" }]}
                          onPress={() => {
                            if (isCounterOpen) {
                              setCounterId(null);
                            } else {
                              setCounterId(appt.id);
                              setCounterDate(appt.scheduledDate);
                              setCounterTime(appt.scheduledTime);
                              setShowCounterCalendar(true);
                            }
                          }}
                        >
                          <Ionicons name="swap-horizontal" size={14} color={Colors.info} />
                          <Text style={[styles.smallBtnText, { color: Colors.info }]}>
                            {isCounterOpen ? "Close" : "Propose Another Timing"}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: "#FEF2F2" }]}
                          onPress={() => handleAppointmentAction(appt.id, "cancel")}
                          disabled={busyId === appt.id}
                        >
                          <Text style={[styles.smallBtnText, { color: Colors.danger }]}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {isCounterOpen && (
                      <View style={styles.counterBox}>
                        <Text style={styles.fieldLabel}>Pick New Date on Calendar</Text>
                        <TouchableOpacity
                          style={[styles.selectorBtn, { marginBottom: 6 }]}
                          onPress={() => setShowCounterCalendar(!showCounterCalendar)}
                        >
                          <Text style={styles.selectorBtnText}>{counterDate}</Text>
                          <Text style={styles.pickLink}>
                            {showCounterCalendar ? "Hide" : "Calendar"}
                          </Text>
                        </TouchableOpacity>

                        {showCounterCalendar && (
                          <CalendarDatePicker
                            selectedDate={counterDate}
                            onSelectDate={(ymd) => setCounterDate(ymd)}
                          />
                        )}

                        <Text style={[styles.fieldLabel, { marginTop: 10 }]}>New Time</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            {TIME_SLOTS.map((slot) => {
                              const active = counterTime === slot;
                              return (
                                <TouchableOpacity
                                  key={slot}
                                  style={[styles.slotChip, active && styles.slotChipActive]}
                                  onPress={() => setCounterTime(slot)}
                                >
                                  <Text style={[styles.slotChipText, active && styles.slotChipTextActive]}>
                                    {slot}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </ScrollView>
                        <TextInput
                          style={[styles.input, { marginBottom: 10 }]}
                          value={counterTime}
                          onChangeText={setCounterTime}
                          placeholder="11:00 AM"
                        />

                        <TouchableOpacity
                          style={styles.submitBtn}
                          onPress={() =>
                            handleAppointmentAction(appt.id, "counter", counterDate, counterTime)
                          }
                          disabled={busyId === appt.id}
                        >
                          <Text style={styles.submitBtnText}>Send New Timing Proposal</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const calStyles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
    marginTop: 6,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  navBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  weekRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  weekLabel: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 11,
    fontWeight: "700",
    color: Colors.textMuted,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    width: "14.28%",
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  cellToday: {
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  cellSelected: {
    backgroundColor: Colors.primary,
  },
  cellPast: {
    opacity: 0.35,
  },
  dayText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textPrimary,
  },
  dayTextToday: {
    color: Colors.primaryDark,
    fontWeight: "800",
  },
  dayTextSelected: {
    color: Colors.white,
    fontWeight: "800",
  },
  dayTextPast: {
    color: Colors.textMuted,
  },
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "90%",
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.lg,
    ...Shadows.lg,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.title3,
    color: Colors.textPrimary,
  },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  newBtnText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: "700",
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  formCard: {
    backgroundColor: "#F8FAFC",
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
  },
  formTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.textPrimary,
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  selectorBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectorBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.textPrimary,
  },
  pickLink: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.primaryDark,
  },
  dropdownList: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    marginTop: 4,
    overflow: "hidden",
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  dropdownItemActive: {
    backgroundColor: "#F0FDF9",
  },
  dropdownName: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  dropdownId: {
    fontSize: 11,
    color: Colors.textMuted,
  },
  slotChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  slotChipActive: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primaryDark,
  },
  slotChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  slotChipTextActive: {
    color: Colors.white,
  },
  input: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  submitBtn: {
    backgroundColor: Colors.primaryDark,
    borderRadius: BorderRadius.lg,
    paddingVertical: 11,
    alignItems: "center",
  },
  submitBtnText: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: 14,
  },
  centerBox: {
    alignItems: "center",
    paddingVertical: 40,
    gap: 8,
  },
  emptyTitle: {
    ...Typography.headline,
    color: Colors.textPrimary,
  },
  mutedText: {
    ...Typography.caption,
    color: Colors.textMuted,
    textAlign: "center",
  },
  apptCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  apptTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  apptTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  apptPartner: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
  },
  timeText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textPrimary,
    marginLeft: 5,
  },
  notesText: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 6,
  },
  apptActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
  },
  smallBtnWhiteText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: "700",
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  counterBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
});
