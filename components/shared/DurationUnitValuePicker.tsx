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

export interface DurationUnitOption {
  key: string;
  label: string;
  max: number;
}

interface DurationUnitValuePickerProps {
  units: DurationUnitOption[];
  selectedUnit: string;
  selectedValue: string;
  onChange: (unitKey: string, value: string) => void;
  testIDPrefix?: string;
}

/**
 * Dual-column Unit + Value scrollable dropdown matching the attached intake picker design:
 * Left: Unit (e.g. Seconds / Minutes / Hours or Days / Months / Years)
 * Right: Numeric Value (0..max) with alternating shaded bordered rows.
 */
export const DurationUnitValuePicker: React.FC<DurationUnitValuePickerProps> = ({
  units,
  selectedUnit,
  selectedValue,
  onChange,
  testIDPrefix = "duration",
}) => {
  const [openMenu, setOpenMenu] = useState<"unit" | "value" | null>(null);

  const activeUnit =
    units.find((u) => u.key === selectedUnit) || units[0];

  const numberOptions = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i <= activeUnit.max; i++) {
      arr.push(String(i));
    }
    return arr;
  }, [activeUnit.max]);

  const displayValue =
    selectedValue !== "" && selectedValue !== undefined ? selectedValue : "0";

  return (
    <View style={styles.container}>
      <View style={styles.columnsRow}>
        {/* Left Column: Unit Selector */}
        <View style={styles.column}>
          <TouchableOpacity
            style={[
              styles.triggerBox,
              openMenu === "unit" && styles.triggerBoxActive,
            ]}
            onPress={() => setOpenMenu(openMenu === "unit" ? null : "unit")}
            activeOpacity={0.75}
            testID={`${testIDPrefix}-unit-trigger`}
          >
            <Text style={styles.triggerText}>{activeUnit.label}</Text>
            <Text style={styles.triangleIcon}>▼</Text>
          </TouchableOpacity>
        </View>

        {/* Right Column: Value Selector */}
        <View style={styles.column}>
          <TouchableOpacity
            style={[
              styles.triggerBox,
              openMenu === "value" && styles.triggerBoxActive,
            ]}
            onPress={() => setOpenMenu(openMenu === "value" ? null : "value")}
            activeOpacity={0.75}
            testID={`${testIDPrefix}-value-trigger`}
          >
            <Text style={styles.triggerText}>{displayValue}</Text>
            <Text style={styles.triangleIcon}>▼</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Dropdown Modal with bordered alternating rows matching attached screenshot */}
      <Modal
        visible={openMenu !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenMenu(null)}
      >
        <TouchableWithoutFeedback onPress={() => setOpenMenu(null)}>
          <View style={styles.modalBackdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.dropdownBox}>
                <View style={styles.dropdownHeader}>
                  <Text style={styles.dropdownHeaderText}>
                    {openMenu === "unit"
                      ? "Select Unit"
                      : `Select ${activeUnit.label}`}
                  </Text>
                  <Text style={styles.triangleHeaderIcon}>▼</Text>
                </View>

                <ScrollView
                  style={styles.scrollList}
                  showsVerticalScrollIndicator
                  nestedScrollEnabled
                >
                  {openMenu === "unit"
                    ? units.map((u, idx) => {
                        const isSelected = u.key === activeUnit.key;
                        return (
                          <TouchableOpacity
                            key={u.key}
                            style={[
                              styles.row,
                              idx % 2 === 1 && styles.rowAlt,
                              isSelected && styles.rowSelected,
                            ]}
                            onPress={() => {
                              const clamped = Math.min(
                                parseInt(displayValue, 10) || 0,
                                u.max
                              );
                              onChange(u.key, String(clamped));
                              setOpenMenu(null);
                            }}
                            activeOpacity={0.75}
                          >
                            <Text
                              style={[
                                styles.rowText,
                                isSelected && styles.rowTextSelected,
                              ]}
                            >
                              {u.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })
                    : numberOptions.map((num, idx) => {
                        const isSelected = displayValue === num;
                        return (
                          <TouchableOpacity
                            key={num}
                            style={[
                              styles.row,
                              idx % 2 === 1 && styles.rowAlt,
                              isSelected && styles.rowSelected,
                            ]}
                            onPress={() => {
                              onChange(activeUnit.key, num);
                              setOpenMenu(null);
                            }}
                            activeOpacity={0.75}
                          >
                            <Text
                              style={[
                                styles.rowText,
                                isSelected && styles.rowTextSelected,
                              ]}
                            >
                              {num}
                            </Text>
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
  container: {
    marginBottom: 16,
  },
  columnsRow: {
    flexDirection: "row",
    gap: 12,
  },
  column: {
    flex: 1,
  },
  triggerBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1.5,
    borderColor: "#64748B",
    borderRadius: 6,
    backgroundColor: "#F8FAFC",
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  triggerBoxActive: {
    borderColor: "#00796B",
    backgroundColor: "#F0FDFA",
  },
  triggerText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
  },
  triangleIcon: {
    fontSize: 13,
    color: "#1E5B88",
    marginLeft: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dropdownBox: {
    width: "100%",
    maxWidth: 260,
    maxHeight: 380,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#475569",
    borderRadius: 6,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 10,
  },
  dropdownHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1.5,
    borderBottomColor: "#475569",
  },
  dropdownHeaderText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  triangleHeaderIcon: {
    fontSize: 14,
    color: "#1E5B88",
  },
  scrollList: {
    maxHeight: 320,
  },
  row: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#94A3B8",
  },
  rowAlt: {
    backgroundColor: "#CBD5E1",
  },
  rowSelected: {
    backgroundColor: "#E0F2F1",
  },
  rowText: {
    fontSize: 16,
    fontWeight: "500",
    color: "#0F172A",
  },
  rowTextSelected: {
    fontWeight: "800",
    color: "#00796B",
  },
});

export default DurationUnitValuePicker;
