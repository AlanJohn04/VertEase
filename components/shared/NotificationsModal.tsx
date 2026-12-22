import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "@/api/config";
import { Colors, BorderRadius, Spacing, Typography, Shadows } from "@/constants/theme";

export interface NotificationItem {
  id: string;
  userUid: string;
  type: string;
  title: string;
  body: string;
  relatedId?: string | null;
  actorUid?: string | null;
  actorName?: string | null;
  actorCode?: string | null;
  metadata?: Record<string, any> | null;
  isRead: boolean;
  requestStatus?: "pending" | "approved" | "rejected";
  createdAt?: string;
}

interface NotificationsModalProps {
  visible: boolean;
  onClose: () => void;
  userUid: string;
  userRole: "patient" | "practitioner";
  onActionComplete: () => void;
  onOpenAppointments?: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  visible,
  onClose,
  userUid,
  onActionComplete,
  onOpenAppointments,
}) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadNotifications = async () => {
    if (!userUid) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/notifications/${encodeURIComponent(userUid)}`);
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.notifications) ? data.notifications : []);
      }
    } catch (err) {
      console.error("Failed to fetch notifications:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible && userUid) {
      loadNotifications();
    }
  }, [visible, userUid]);

  const showNotice = (title: string, msg: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}: ${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await fetch(`${API_BASE_URL}/notifications/read-all`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: userUid }),
      });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onActionComplete();
    } catch (err) {
      console.error("Error marking notifications read:", err);
    }
  };

  const handleRespondLink = async (notif: NotificationItem, action: "approve" | "reject") => {
    const requestId = notif.relatedId || notif.metadata?.requestId;
    if (!requestId) return;
    setBusyId(notif.id);
    try {
      const res = await fetch(`${API_BASE_URL}/links/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          responderUid: userUid,
          action,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice("Unable to Update", data.error || "Request failed");
      } else {
        showNotice(
          action === "approve" ? "Matched & Synced" : "Request Declined",
          action === "approve"
            ? "Connection approved! All patient data, checkups, and results are now synced."
            : "The link request has been declined."
        );
        await loadNotifications();
        onActionComplete();
      }
    } catch (err) {
      showNotice("Error", "Network error while responding to request.");
    } finally {
      setBusyId(null);
    }
  };

  const getIconForType = (type: string) => {
    switch (type) {
      case "link_request":
        return { name: "person-add" as const, color: Colors.primary, bg: "#ECFDF5" };
      case "link_approved":
        return { name: "checkmark-circle" as const, color: Colors.success, bg: "#DCFCE7" };
      case "link_rejected":
        return { name: "close-circle" as const, color: Colors.danger, bg: "#FEE2E2" };
      case "meeting_proposed":
      case "meeting_counter":
        return { name: "calendar" as const, color: Colors.info, bg: "#EFF6FF" };
      case "meeting_approved":
        return { name: "calendar-clear" as const, color: Colors.success, bg: "#DCFCE7" };
      default:
        return { name: "notifications" as const, color: Colors.primary, bg: "#ECFDF5" };
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="notifications" size={22} color={Colors.primary} />
              <Text style={styles.title}>Notifications</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              {items.some((i) => !i.isRead) && (
                <TouchableOpacity onPress={handleMarkAllRead}>
                  <Text style={styles.markReadText}>Mark all read</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={Colors.primary} />
              <Text style={styles.mutedText}>Loading notifications...</Text>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons name="notifications-off-outline" size={44} color={Colors.border} />
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.mutedText}>
                Link requests and appointment updates will appear here.
              </Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
              {items.map((item) => {
                const icon = getIconForType(item.type);
                const meta = item.metadata || {};
                const isPendingLink =
                  item.type === "link_request" && item.requestStatus === "pending";
                const isMeetingNotif =
                  item.type === "meeting_proposed" ||
                  item.type === "meeting_counter" ||
                  item.type === "meeting_approved";

                return (
                  <View
                    key={item.id}
                    style={[styles.card, !item.isRead && styles.cardUnread]}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
                        <Ionicons name={icon.name} size={20} color={icon.color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text style={styles.cardTitle}>{item.title}</Text>
                          {!item.isRead && <View style={styles.unreadDot} />}
                        </View>
                        <Text style={styles.cardBody}>{item.body}</Text>
                      </View>
                    </View>

                    {/* Detailed profile preview for link requests */}
                    {item.type === "link_request" && (
                      <View style={styles.metaBox}>
                        <Text style={styles.metaHeader}>
                          {meta.fromRole === "patient" ? "Patient Details" : "Practitioner Details"}
                        </Text>
                        <Text style={styles.metaLine}>
                          Name: {meta.displayName || item.actorName || "—"}
                        </Text>
                        {(meta.patientCode || meta.practitionerCode || item.actorCode) && (
                          <Text style={styles.metaLine}>
                            ID: {meta.patientCode || meta.practitionerCode || item.actorCode}
                          </Text>
                        )}
                        {meta.email && <Text style={styles.metaLine}>Email: {meta.email}</Text>}
                        {meta.phoneNumber && (
                          <Text style={styles.metaLine}>Phone: {meta.phoneNumber}</Text>
                        )}
                        {meta.fromRole === "patient" ? (
                          <>
                            {(meta.age || meta.sex) && (
                              <Text style={styles.metaLine}>
                                Age / Sex: {meta.age || "—"} / {meta.sex || "—"}
                              </Text>
                            )}
                            {meta.cause ? (
                              <Text style={styles.metaLine}>Condition: {meta.cause}</Text>
                            ) : null}
                          </>
                        ) : (
                          meta.specialty && (
                            <Text style={styles.metaLine}>Specialty: {meta.specialty}</Text>
                          )
                        )}
                      </View>
                    )}

                    {/* Action buttons for pending link request */}
                    {isPendingLink && (
                      <View style={styles.actionsRow}>
                        <TouchableOpacity
                          style={[styles.actionBtn, styles.approveBtn]}
                          onPress={() => handleRespondLink(item, "approve")}
                          disabled={busyId === item.id}
                        >
                          {busyId === item.id ? (
                            <ActivityIndicator size="small" color={Colors.white} />
                          ) : (
                            <>
                              <Ionicons name="checkmark" size={16} color={Colors.white} />
                              <Text style={styles.approveText}>Approve & Link</Text>
                            </>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.actionBtn, styles.rejectBtn]}
                          onPress={() => handleRespondLink(item, "reject")}
                          disabled={busyId === item.id}
                        >
                          <Ionicons name="close" size={16} color={Colors.danger} />
                          <Text style={styles.rejectText}>Decline</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {item.type === "link_request" && item.requestStatus !== "pending" && (
                      <View style={styles.statusPill}>
                        <Text style={styles.statusPillText}>
                          Status: {item.requestStatus === "approved" ? "Approved & Synced" : "Declined"}
                        </Text>
                      </View>
                    )}

                    {isMeetingNotif && onOpenAppointments && (
                      <TouchableOpacity
                        style={styles.meetingLinkBtn}
                        onPress={() => {
                          onClose();
                          onOpenAppointments();
                        }}
                      >
                        <Ionicons name="calendar-outline" size={15} color={Colors.info} />
                        <Text style={styles.meetingLinkText}>Open Upcoming Checkups</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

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
    maxHeight: "86%",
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
  markReadText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.primary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  centerBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    ...Typography.headline,
    color: Colors.textPrimary,
    marginTop: 8,
  },
  mutedText: {
    ...Typography.caption,
    color: Colors.textMuted,
    textAlign: "center",
  },
  card: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  cardUnread: {
    backgroundColor: "#F0FDF9",
    borderColor: "#A7F3D0",
  },
  cardTop: {
    flexDirection: "row",
    gap: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.textPrimary,
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    marginLeft: 8,
  },
  cardBody: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },
  metaBox: {
    marginTop: 10,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  metaHeader: {
    fontSize: 11,
    fontWeight: "700",
    color: Colors.primaryDark,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  metaLine: {
    fontSize: 13,
    color: Colors.textPrimary,
    marginBottom: 2,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: BorderRadius.lg,
    gap: 6,
  },
  approveBtn: {
    backgroundColor: Colors.primary,
  },
  approveText: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: 13,
  },
  rejectBtn: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  rejectText: {
    color: Colors.danger,
    fontWeight: "700",
    fontSize: 13,
  },
  statusPill: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: Colors.white,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  meetingLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: "#EFF6FF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.md,
  },
  meetingLinkText: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.info,
  },
});
