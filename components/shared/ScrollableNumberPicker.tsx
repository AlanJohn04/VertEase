import React, { useMemo, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface ScrollableNumberPickerProps {
  label: string;
  placeholder?: string;
  value: string;
  min?: number;
  max: number;
  onChange: (value: string) => void;
  testID?: string;
}

/**
 * Compact scrollable number dropdown matching the sleek vertical scroll-list style
 * requested for duration fields (Days, Months, Years, Minutes, Hours).
 */
export const ScrollableNumberPicker: React.FC<ScrollableNumberPickerProps> = ({
  label,
  placeholder = "0",
  value,
  min = 0,
  max,
  onChange,
  testID,
}) => {
  const [open, setOpen] = useState(false);

  const options = useMemo(() => {
    const arr: string[] = [];
    for (let i = min; i <= max; i++) {
      arr.push(String(i));
    }
    return arr;
  }, [min, max]);

  const displayValue = value !== "" && value !== undefined ? value : placeholder;
  const isPlaceholder = value === "" || value === undefined;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={[styles.trigger, open && styles.triggerOpen]}
        onPress={() => setOpen(true)}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${displayValue}`}
        testID={testID}
      >
        <Text style={[styles.triggerText, isPlaceholder && styles.placeholderText]}>
          {displayValue}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color="#00796B"
        />
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View style={styles.modalBackdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.dropdownCard}>
                <View style={styles.dropdownHeader}>
                  <Text style={styles.dropdownTitle}>Select {label}</Text>
                  <TouchableOpacity
                    onPress={() => setOpen(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={20} color="#64748B" />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.scrollList}
                  showsVerticalScrollIndicator
                  nestedScrollEnabled
                >
                  {options.map((opt) => {
                    const selected = String(value || "0") === opt && value !== "";
                    return (
                      <TouchableOpacity
                        key={opt}
                        style={[styles.optionRow, selected && styles.optionRowSelected]}
                        onPress={() => {
                          onChange(opt);
                          setOpen(false);
                        }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.optionText,
                            selected && styles.optionTextSelected,
                          ]}
                        >
                          {opt}
                        </Text>
                        {selected && (
                          <Ionicons name="checkmark" size={18} color="#00796B" />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    minWidth: 88,
    marginRight: 10,
    marginBottom: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 6,
  },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    paddingVertical: 11,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  triggerOpen: {
    borderColor: "#00796B",
    backgroundColor: "#F0FDFA",
  },
  triggerText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111827",
  },
  placeholderText: {
    color: "#9CA3AF",
    fontWeight: "500",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dropdownCard: {
    width: "100%",
    maxWidth: 260,
    maxHeight: 340,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 10,
  },
  dropdownHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#F8FAFC",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  dropdownTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#00796B",
  },
  scrollList: {
    maxHeight: 270,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  optionRowSelected: {
    backgroundColor: "#ECFDF5",
  },
  optionText: {
    fontSize: 17,
    fontWeight: "500",
    color: "#1E293B",
  },
  optionTextSelected: {
    color: "#00796B",
    fontWeight: "700",
  },
});

export default ScrollableNumberPicker;
