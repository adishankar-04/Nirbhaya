import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafetyContext } from "../context/safetyContextProvider";
import { startFakeRingtone, stopFakeRingtone } from "../utils/fakeRingtone";

const DEFAULT_NUMBERS = {
  Mom: "+91 98490 21456",
  Dad: "+91 98480 67213",
  Priya: "+91 99104 83219",
  "Office Cab": "+91 80471 92045",
};

const QUICK_REPLIES = [
  "Can't talk right now. What's up?",
  "I'm on my way, reaching in 5 mins.",
  "Call you back shortly.",
];

const DIALPAD_KEYS = [
  ["1", ""],
  ["2", "ABC"],
  ["3", "DEF"],
  ["4", "GHI"],
  ["5", "JKL"],
  ["6", "MNO"],
  ["7", "PQRS"],
  ["8", "TUV"],
  ["9", "WXYZ"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];

const formatCallDuration = (seconds) => {
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
};

const FakeCallModal = () => {
  const { fakeCallVisible, fakeCallConfig, closeFakeCall, triggerSilentSOS } =
    useSafetyContext();

  const [callState, setCallState] = useState("ringing"); // "ringing" | "connected"
  const [elapsed, setElapsed] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(false);
  const [isOnHold, setIsOnHold] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [dialedDigits, setDialedDigits] = useState("");
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [silentSOSSent, setSilentSOSSent] = useState(false);

  const pulseAnim = useRef(new Animated.Value(0)).current;
  const acceptBounce = useRef(new Animated.Value(0)).current;

  const callerName = fakeCallConfig?.callerName || "Mom";
  const callerNumber =
    fakeCallConfig?.callerNumber ||
    DEFAULT_NUMBERS[callerName] ||
    "+91 98765 43210";
  const callerLabel = fakeCallConfig?.callerLabel || "Mobile • India";

  // Ringing animation, ringtone, and vibration
  useEffect(() => {
    if (!fakeCallVisible) {
      setCallState("ringing");
      setElapsed(0);
      setIsMuted(false);
      setIsSpeaker(false);
      setIsOnHold(false);
      setShowKeypad(false);
      setDialedDigits("");
      setShowQuickReplies(false);
      setSilentSOSSent(false);
      Vibration.cancel();
      stopFakeRingtone();
      return;
    }

    if (callState === "ringing") {
      startFakeRingtone();

      const ringPulse = Animated.loop(
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        })
      );

      const acceptJump = Animated.loop(
        Animated.sequence([
          Animated.timing(acceptBounce, {
            toValue: -8,
            duration: 420,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(acceptBounce, {
            toValue: 0,
            duration: 420,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(550),
        ])
      );

      ringPulse.start();
      acceptJump.start();

      const vibrateLoop = setInterval(() => {
        Vibration.vibrate(Platform.OS === "android" ? [0, 600, 900] : 500);
      }, 2200);
      Vibration.vibrate(Platform.OS === "android" ? [0, 600, 900] : 500);

      return () => {
        ringPulse.stop();
        acceptJump.stop();
        pulseAnim.setValue(0);
        acceptBounce.setValue(0);
        clearInterval(vibrateLoop);
        Vibration.cancel();
        stopFakeRingtone();
      };
    } else {
      Vibration.cancel();
      stopFakeRingtone();
    }
  }, [fakeCallVisible, callState, pulseAnim, acceptBounce]);

  // Connected live call timer
  useEffect(() => {
    if (!fakeCallVisible || callState !== "connected") return;
    const timer = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [fakeCallVisible, callState]);

  if (!fakeCallVisible) return null;

  const handleAccept = () => {
    Vibration.cancel();
    stopFakeRingtone();
    setShowQuickReplies(false);
    setCallState("connected");
  };

  const handleEndCall = () => {
    Vibration.cancel();
    stopFakeRingtone();
    closeFakeCall();
  };

  const handleDiscreetSOS = async () => {
    if (silentSOSSent) return;
    try {
      setSilentSOSSent(true);
      await triggerSilentSOS("Discreet SOS triggered during Fake Call");
      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
    } catch (e) {
      setSilentSOSSent(false);
    }
  };

  const ringScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.75],
  });
  const ringOpacity = pulseAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.45, 0.15, 0],
  });

  const renderActionTile = ({
    icon,
    label,
    active = false,
    onPress,
    onLongPress,
  }) => (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={1200}
      activeOpacity={0.75}
      style={styles.actionTile}
    >
      <View style={[styles.actionCircle, active && styles.actionCircleActive]}>
        <Ionicons
          name={icon}
          size={26}
          color={active ? "#0F172A" : "#F8FAFC"}
        />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal
      visible={fakeCallVisible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent={true}
      onRequestClose={handleEndCall}
    >
      <StatusBar
        barStyle="light-content"
        backgroundColor="#0B1220"
        translucent={true}
      />
      <LinearGradient
        colors={["#0B1220", "#17253D", "#0E1626", "#070B14"]}
        locations={[0, 0.38, 0.72, 1]}
        style={styles.container}
      >
        {/* Top Native Carrier Status Bar */}
        <View style={styles.topMetaRow}>
          <View style={styles.simPill}>
            <View
              style={[
                styles.simDot,
                silentSOSSent ? styles.simDotArmed : styles.simDotNormal,
              ]}
            />
            <Text style={styles.simText}>
              {callState === "ringing"
                ? "Incoming call • SIM 1"
                : isOnHold
                ? "On Hold • SIM 1"
                : "HD Voice • SIM 1"}
            </Text>
          </View>
        </View>

        {/* Caller Info + Pulsing Avatar */}
        <View style={styles.callerSection}>
          {!showKeypad ? (
            <View style={styles.avatarWrapper}>
              {callState === "ringing" ? (
                <Animated.View
                  style={[
                    styles.pulseRing,
                    {
                      transform: [{ scale: ringScale }],
                      opacity: ringOpacity,
                    },
                  ]}
                />
              ) : null}
              <LinearGradient
                colors={["#4F46E5", "#7C3AED"]}
                style={styles.avatarCircle}
              >
                <Text style={styles.avatarInitial}>
                  {callerName.charAt(0).toUpperCase()}
                </Text>
              </LinearGradient>
            </View>
          ) : null}

          <Text style={styles.callerName} numberOfLines={1}>
            {showKeypad && dialedDigits ? dialedDigits : callerName}
          </Text>

          <Text style={styles.callerSubtext}>
            {callState === "ringing"
              ? `${callerLabel}  ${callerNumber}`
              : isOnHold
              ? "Call on hold"
              : `${formatCallDuration(elapsed)}  •  ${callerNumber}`}
          </Text>
        </View>

        {/* Middle / Bottom Section */}
        {callState === "ringing" ? (
          <View style={styles.incomingBottom}>
            {/* Quick-reply sheet when Message tapped */}
            {showQuickReplies ? (
              <View style={styles.quickReplyCard}>
                <Text style={styles.quickReplyTitle}>Decline with message</Text>
                {QUICK_REPLIES.map((msg) => (
                  <TouchableOpacity
                    key={msg}
                    onPress={handleEndCall}
                    style={styles.quickReplyItem}
                  >
                    <Text style={styles.quickReplyText}>{msg}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={styles.secondaryIncomingRow}>
                <TouchableOpacity
                  onPress={handleEndCall}
                  style={styles.secondaryIncomingBtn}
                >
                  <Ionicons name="alarm-outline" size={20} color="#E2E8F0" />
                  <Text style={styles.secondaryIncomingText}>Remind me</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowQuickReplies((v) => !v)}
                  style={styles.secondaryIncomingBtn}
                >
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={20}
                    color="#E2E8F0"
                  />
                  <Text style={styles.secondaryIncomingText}>Message</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Main Decline / Accept Buttons */}
            <View style={styles.ringingControlsRow}>
              <View style={styles.callButtonWrap}>
                <TouchableOpacity
                  onPress={handleEndCall}
                  activeOpacity={0.8}
                  style={[styles.bigCallBtn, styles.declineBtn]}
                  accessibilityLabel="Decline fake call"
                >
                  <Ionicons
                    name="call"
                    size={32}
                    color="#FFFFFF"
                    style={{ transform: [{ rotate: "135deg" }] }}
                  />
                </TouchableOpacity>
                <Text style={styles.callBtnLabel}>Decline</Text>
              </View>

              <View style={styles.callButtonWrap}>
                <Animated.View
                  style={{ transform: [{ translateY: acceptBounce }] }}
                >
                  <TouchableOpacity
                    onPress={handleAccept}
                    activeOpacity={0.8}
                    style={[styles.bigCallBtn, styles.acceptBtn]}
                    accessibilityLabel="Accept fake call"
                  >
                    <Ionicons name="call" size={32} color="#FFFFFF" />
                  </TouchableOpacity>
                </Animated.View>
                <Text style={styles.callBtnLabel}>Accept</Text>
              </View>
            </View>
          </View>
        ) : (
          /* Connected Active Call UI */
          <View style={styles.connectedBottom}>
            {showKeypad ? (
              <View style={styles.dialpadGrid}>
                {DIALPAD_KEYS.map(([digit, letters]) => (
                  <TouchableOpacity
                    key={digit}
                    onPress={() => setDialedDigits((d) => (d + digit).slice(-14))}
                    onLongPress={digit === "0" ? handleDiscreetSOS : undefined}
                    delayLongPress={1200}
                    activeOpacity={0.65}
                    style={styles.dialpadKey}
                  >
                    <Text style={styles.dialpadDigit}>{digit}</Text>
                    {letters ? (
                      <Text style={styles.dialpadLetters}>{letters}</Text>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={styles.actionGrid}>
                <View style={styles.actionRow}>
                  {renderActionTile({
                    icon: isMuted ? "mic-off" : "mic-outline",
                    label: "Mute",
                    active: isMuted,
                    onPress: () => setIsMuted((v) => !v),
                  })}
                  {renderActionTile({
                    icon: "keypad",
                    label: "Keypad",
                    active: showKeypad,
                    onPress: () => setShowKeypad(true),
                    onLongPress: handleDiscreetSOS,
                  })}
                  {renderActionTile({
                    icon: isSpeaker ? "volume-high" : "volume-high-outline",
                    label: "Speaker",
                    active: isSpeaker,
                    onPress: () => setIsSpeaker((v) => !v),
                  })}
                </View>

                <View style={styles.actionRow}>
                  {renderActionTile({
                    icon: "add",
                    label: "Add call",
                    onPress: () => {},
                  })}
                  {renderActionTile({
                    icon: isOnHold ? "play" : "pause",
                    label: isOnHold ? "Resume" : "Hold",
                    active: isOnHold,
                    onPress: () => setIsOnHold((v) => !v),
                  })}
                  {renderActionTile({
                    icon: "person-circle-outline",
                    label: "Contacts",
                    onPress: () => {},
                  })}
                </View>
              </View>
            )}

            <View style={styles.endCallRow}>
              {showKeypad ? (
                <TouchableOpacity
                  onPress={() => setShowKeypad(false)}
                  style={styles.hideKeypadBtn}
                >
                  <Text style={styles.hideKeypadText}>Hide</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.hideKeypadSpacer} />
              )}

              <TouchableOpacity
                onPress={handleEndCall}
                activeOpacity={0.8}
                style={[styles.bigCallBtn, styles.declineBtn]}
                accessibilityLabel="End fake call"
              >
                <Ionicons
                  name="call"
                  size={32}
                  color="#FFFFFF"
                  style={{ transform: [{ rotate: "135deg" }] }}
                />
              </TouchableOpacity>

              {showKeypad && dialedDigits.length > 0 ? (
                <TouchableOpacity
                  onPress={() => setDialedDigits((d) => d.slice(0, -1))}
                  style={styles.hideKeypadBtn}
                >
                  <Ionicons name="backspace-outline" size={24} color="#E2E8F0" />
                </TouchableOpacity>
              ) : (
                <View style={styles.hideKeypadSpacer} />
              )}
            </View>
          </View>
        )}
      </LinearGradient>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    paddingTop: Platform.OS === "android" ? 54 : 64,
    paddingBottom: 46,
    paddingHorizontal: 28,
  },
  topMetaRow: {
    alignItems: "center",
  },
  simPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.09)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  simDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 8,
  },
  simDotNormal: {
    backgroundColor: "#94A3B8",
  },
  simDotArmed: {
    backgroundColor: "#22C55E",
  },
  simText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontFamily: "Poppins-Medium",
  },
  callerSection: {
    alignItems: "center",
    marginTop: 12,
  },
  avatarWrapper: {
    width: 112,
    height: 112,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 22,
  },
  pulseRing: {
    position: "absolute",
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
    borderColor: "#818CF8",
    backgroundColor: "rgba(129, 140, 248, 0.18)",
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255, 255, 255, 0.25)",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontSize: 42,
    fontFamily: "Poppins-Bold",
  },
  callerName: {
    color: "#FFFFFF",
    fontSize: 34,
    fontFamily: "Poppins-SemiBold",
    textAlign: "center",
  },
  callerSubtext: {
    color: "#94A3B8",
    fontSize: 15,
    fontFamily: "Poppins-Regular",
    marginTop: 4,
    textAlign: "center",
  },
  incomingBottom: {
    width: "100%",
  },
  secondaryIncomingRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 38,
  },
  secondaryIncomingBtn: {
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  secondaryIncomingText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontFamily: "Poppins-Medium",
    marginTop: 6,
  },
  quickReplyCard: {
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    borderRadius: 20,
    padding: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  quickReplyTitle: {
    color: "#94A3B8",
    fontSize: 11,
    fontFamily: "Poppins-SemiBold",
    marginBottom: 8,
    textTransform: "uppercase",
  },
  quickReplyItem: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  quickReplyText: {
    color: "#F8FAFC",
    fontSize: 14,
    fontFamily: "Poppins-Medium",
  },
  ringingControlsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },
  callButtonWrap: {
    alignItems: "center",
  },
  bigCallBtn: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  declineBtn: {
    backgroundColor: "#EF4444",
  },
  acceptBtn: {
    backgroundColor: "#22C55E",
  },
  callBtnLabel: {
    color: "#E2E8F0",
    fontSize: 13,
    fontFamily: "Poppins-Medium",
    marginTop: 12,
  },
  connectedBottom: {
    width: "100%",
  },
  actionGrid: {
    marginBottom: 34,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 24,
  },
  actionTile: {
    alignItems: "center",
    width: "31%",
  },
  actionCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  actionCircleActive: {
    backgroundColor: "#F8FAFC",
  },
  actionLabel: {
    color: "#CBD5E1",
    fontSize: 12,
    fontFamily: "Poppins-Medium",
    marginTop: 8,
  },
  dialpadGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  dialpadKey: {
    width: "30%",
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  dialpadDigit: {
    color: "#FFFFFF",
    fontSize: 24,
    fontFamily: "Poppins-SemiBold",
    lineHeight: 28,
  },
  dialpadLetters: {
    color: "#94A3B8",
    fontSize: 9,
    fontFamily: "Poppins-Medium",
    letterSpacing: 1.2,
  },
  endCallRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  hideKeypadBtn: {
    width: 72,
    alignItems: "center",
    paddingVertical: 12,
  },
  hideKeypadText: {
    color: "#E2E8F0",
    fontSize: 15,
    fontFamily: "Poppins-Medium",
  },
  hideKeypadSpacer: {
    width: 72,
  },
});

export default FakeCallModal;
