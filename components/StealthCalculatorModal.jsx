import React, { useState } from "react";
import {
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useSafetyContext } from "../context/safetyContextProvider";

const BUTTON_ROWS = [
  [
    { label: "AC", type: "util" },
    { label: "+/-", type: "util" },
    { label: "%", type: "util" },
    { label: "÷", type: "op" },
  ],
  [
    { label: "7", type: "num" },
    { label: "8", type: "num" },
    { label: "9", type: "num" },
    { label: "×", type: "op" },
  ],
  [
    { label: "4", type: "num" },
    { label: "5", type: "num" },
    { label: "6", type: "num" },
    { label: "-", type: "op" },
  ],
  [
    { label: "1", type: "num" },
    { label: "2", type: "num" },
    { label: "3", type: "num" },
    { label: "+", type: "op" },
  ],
  [
    { label: "0", type: "num", wide: true },
    { label: ".", type: "num" },
    { label: "=", type: "op" },
  ],
];

const compute = (a, b, op) => {
  const x = parseFloat(a);
  const y = parseFloat(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return "0";
  switch (op) {
    case "+":
      return String(Number((x + y).toFixed(8)));
    case "-":
      return String(Number((x - y).toFixed(8)));
    case "×":
      return String(Number((x * y).toFixed(8)));
    case "÷":
      return y === 0 ? "Error" : String(Number((x / y).toFixed(8)));
    default:
      return String(y);
  }
};

const StealthCalculatorModal = () => {
  const {
    stealthModeVisible,
    closeStealthMode,
    safetyPin,
    duressPin,
    triggerDuressMode,
  } = useSafetyContext();

  const [display, setDisplay] = useState("0");
  const [prevValue, setPrevValue] = useState(null);
  const [operator, setOperator] = useState(null);
  const [resetNext, setResetNext] = useState(false);

  if (!stealthModeVisible) return null;

  const handlePress = async (btn) => {
    const { label, type } = btn;

    if (label === "AC") {
      setDisplay("0");
      setPrevValue(null);
      setOperator(null);
      setResetNext(false);
      return;
    }

    if (label === "+/-") {
      if (display !== "0" && display !== "Error") {
        setDisplay(display.startsWith("-") ? display.slice(1) : `-${display}`);
      }
      return;
    }

    if (label === "%") {
      const val = parseFloat(display);
      if (Number.isFinite(val)) {
        setDisplay(String(Number((val / 100).toFixed(8))));
      }
      return;
    }

    if (type === "num") {
      if (resetNext || display === "0" || display === "Error") {
        setDisplay(label === "." ? "0." : label);
        setResetNext(false);
      } else {
        if (label === "." && display.includes(".")) return;
        if (display.length < 12) {
          setDisplay(display + label);
        }
      }
      return;
    }

    if (label === "=") {
      // Secret Stealth Codes (only checked when no arithmetic operator is active)
      if (!operator) {
        if (display === "112" || (duressPin && display === duressPin)) {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          triggerDuressMode(
            "STEALTH CALCULATOR SOS — Secret distress code entered discreetly!"
          );
          setResetNext(true);
          return;
        }

        if (display === "0000" || (safetyPin && display === safetyPin)) {
          setDisplay("0");
          setPrevValue(null);
          setOperator(null);
          closeStealthMode();
          return;
        }
      }

      if (operator && prevValue !== null) {
        const result = compute(prevValue, display, operator);
        setDisplay(result);
        setPrevValue(null);
        setOperator(null);
        setResetNext(true);
      }
      return;
    }

    // Arithmetic operator (+, -, ×, ÷)
    if (operator && prevValue !== null && !resetNext) {
      const intermediate = compute(prevValue, display, operator);
      setDisplay(intermediate);
      setPrevValue(intermediate);
    } else {
      setPrevValue(display);
    }
    setOperator(label);
    setResetNext(true);
  };

  return (
    <Modal
      visible={stealthModeVisible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent={true}
      onRequestClose={() => {}}
    >
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.container}>
        {/* Display Area */}
        <View style={styles.displayArea}>
          {operator && prevValue !== null ? (
            <Text style={styles.expressionText}>
              {prevValue} {operator}
            </Text>
          ) : null}
          <Text
            style={styles.displayText}
            numberOfLines={1}
            adjustsFontSizeToFit={true}
          >
            {display}
          </Text>
        </View>

        {/* Calculator Keypad */}
        <View style={styles.keypad}>
          {BUTTON_ROWS.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((btn) => {
                const isOp = btn.type === "op";
                const isUtil = btn.type === "util";
                const isActiveOp = isOp && operator === btn.label && resetNext;
                return (
                  <TouchableOpacity
                    key={btn.label}
                    onPress={() => handlePress(btn)}
                    activeOpacity={0.7}
                    style={[
                      styles.key,
                      btn.wide && styles.keyWide,
                      isUtil && styles.keyUtil,
                      isOp && styles.keyOp,
                      isActiveOp && styles.keyOpActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.keyText,
                        isUtil && styles.keyTextDark,
                        isActiveOp && styles.keyTextOpActive,
                      ]}
                    >
                      {btn.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "flex-end",
    paddingHorizontal: 18,
    paddingBottom: Platform.OS === "android" ? 28 : 42,
  },
  displayArea: {
    alignItems: "flex-end",
    justifyContent: "flex-end",
    paddingHorizontal: 10,
    paddingBottom: 20,
    minHeight: 160,
  },
  expressionText: {
    color: "#71717A",
    fontSize: 22,
    marginBottom: 4,
  },
  displayText: {
    color: "#FFFFFF",
    fontSize: 72,
    fontWeight: "300",
  },
  keypad: {
    width: "100%",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  key: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#333333",
    alignItems: "center",
    justifyContent: "center",
  },
  keyWide: {
    width: 166,
    alignItems: "flex-start",
    paddingLeft: 30,
  },
  keyUtil: {
    backgroundColor: "#A5A5A5",
  },
  keyOp: {
    backgroundColor: "#FF9F0A",
  },
  keyOpActive: {
    backgroundColor: "#FFFFFF",
  },
  keyText: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "500",
  },
  keyTextDark: {
    color: "#000000",
  },
  keyTextOpActive: {
    color: "#FF9F0A",
  },
});

export default StealthCalculatorModal;
