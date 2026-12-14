import React, { useState } from "react";
import {
  Alert,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafetyContext } from "../../context/safetyContextProvider";
import { useSOSContext } from "../../context/sosContextProvider";
import { getSignedEvidenceUrl } from "../../lib/safetyService";
import {
  playEvidenceAudio,
  stopEvidencePlayback,
} from "../../utils/evidenceRecorder";
import WalkWithMeBanner, {
  formatCountdown,
} from "../../components/WalkWithMeBanner";
import EmergencyContactsCard from "../../components/EmergencyContactsCard";
import SafeRideModal from "../../components/SafeRideModal";

const TIMER_PRESETS = [5, 10, 15, 30, 60];
const CALLER_PRESETS = ["Mom", "Dad", "Priya", "Office Cab"];

const SafetyHubScreen = () => {
  const router = useRouter();
  const { nearbyAlerts, myActiveAlert, deactivateSOS } = useSOSContext();
  const {
    shakeSOSEnabled,
    toggleShakeSOS,
    shakeSensitivity,
    setShakeSensitivity,
    shakeProgress,
    liveAccelG,
    triggerFakeCall,
    autoRecordOnSOS,
    toggleAutoRecordOnSOS,
    isRecordingEvidence,
    recordingSeconds,
    evidenceClips,
    startEvidenceCapture,
    stopAndSaveEvidence,
    activeCheckin,
    startWalkTimer,
    sirenActive,
    startSirenAndStrobe,
    stopSirenAndStrobe,
    safetyPin,
    duressPin,
    isDuressActive,
    updateSecurityPins,
    exitDuressMode,
    activeRide,
    endSafeRide,
    shareActiveRideOnWhatsApp,
    lowBatteryAlertEnabled,
    toggleLowBatteryAlert,
    batteryInfo,
    openStealthMode,
  } = useSafetyContext();

  // Walk-With-Me form state
  const [selectedMins, setSelectedMins] = useState(15);
  const [destination, setDestination] = useState("");
  const [walkPinInput, setWalkPinInput] = useState("");

  // Duress PIN setup form
  const [editSafetyPin, setEditSafetyPin] = useState(safetyPin || "1234");
  const [editDuressPin, setEditDuressPin] = useState(duressPin || "9999");
  const [exitPinInput, setExitPinInput] = useState("");
  const [safeRideModalVisible, setSafeRideModalVisible] = useState(false);

  // Fake call customizer
  const [callerName, setCallerName] = useState("Mom");

  // Audio playback state
  const [playingClipId, setPlayingClipId] = useState(null);

  const handleStartWalkTimer = async () => {
    try {
      await startWalkTimer({
        destination: destination || "Home / Destination",
        durationMinutes: selectedMins,
        pin: walkPinInput || safetyPin,
      });
      setDestination("");
      Alert.alert(
        "Walk With Me Started",
        `We'll check on you in ${selectedMins} minute(s). Check in with Safety PIN (${
          walkPinInput || safetyPin
        }), or enter Duress PIN (${duressPin}) to fake-cancel and silently alert help.`
      );
    } catch (error) {
      Alert.alert("Error", error?.message || "Could not start safety timer.");
    }
  };

  const handleSavePins = async () => {
    try {
      await updateSecurityPins({
        nextSafetyPin: editSafetyPin,
        nextDuressPin: editDuressPin,
      });
      Alert.alert(
        "PINs Updated",
        `Safety PIN (${editSafetyPin}) cancels normally. Duress PIN (${editDuressPin}) fakes cancellation while silently broadcasting SOS.`
      );
    } catch (err) {
      Alert.alert("Invalid PINs", err?.message || "Check PIN format.");
    }
  };

  const handleExitDuress = async () => {
    const res = exitDuressMode(exitPinInput);
    if (!res.ok) {
      Alert.alert("Incorrect PIN", res.error);
      return;
    }
    setExitPinInput("");
    if (myActiveAlert) {
      await deactivateSOS("resolved").catch(() => {});
    }
    Alert.alert("Duress Mode Ended", "Covert SOS has been safely turned off.");
  };

  const handleToggleManualRecording = async () => {
    if (isRecordingEvidence) {
      const saved = await stopAndSaveEvidence();
      if (saved) {
        Alert.alert(
          "Evidence Saved",
          saved.localOnly
            ? "Audio evidence saved locally on your device."
            : "Audio evidence encrypted & uploaded safely to Supabase."
        );
      }
    } else {
      const res = await startEvidenceCapture();
      if (!res.started) {
        Alert.alert("Recording Unavailable", res.reason || "Check mic access.");
      }
    }
  };

  const handlePlayClip = async (clip) => {
    if (playingClipId === clip.id) {
      await stopEvidencePlayback();
      setPlayingClipId(null);
      return;
    }

    try {
      let uri = clip.local_uri;
      if (!uri && clip.storage_path) {
        uri = await getSignedEvidenceUrl(clip.storage_path);
      }
      if (!uri) {
        Alert.alert("Unavailable", "Could not retrieve audio clip URL.");
        return;
      }

      setPlayingClipId(clip.id);
      const ok = await playEvidenceAudio(uri, () => setPlayingClipId(null));
      if (!ok) {
        setPlayingClipId(null);
        Alert.alert("Playback Error", "Unable to play audio clip on this device.");
      }
    } catch (err) {
      setPlayingClipId(null);
      Alert.alert("Playback Error", err?.message || "Failed to play clip.");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      {/* Header */}
      <View className="px-6 pt-2 pb-4 bg-white shadow-sm flex-row items-center justify-between">
        <View className="flex-row items-center">
          <TouchableOpacity
            onPress={() => router.back()}
            className="bg-gray-100 p-2 rounded-xl mr-3"
          >
            <Ionicons name="chevron-back" size={22} color="#4a3b6b" />
          </TouchableOpacity>
          <View>
            <Text className="text-xl font-pbold text-gray-900">
              Safety Toolkit
            </Text>
            <Text className="text-xs font-pmedium text-gray-500">
              Discreet triggers, check-ins, audio evidence & contacts
            </Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => router.push("/(tabs)/sos-alerts")}
          className={`px-3 py-1.5 rounded-full flex-row items-center ${
            nearbyAlerts.length > 0 || myActiveAlert
              ? "bg-red-100"
              : "bg-violet-100"
          }`}
        >
          <Ionicons
            name="radio"
            size={14}
            color={
              nearbyAlerts.length > 0 || myActiveAlert ? "#DC2626" : "#6D28D9"
            }
          />
          <Text
            className={`font-pbold text-xs ml-1 ${
              nearbyAlerts.length > 0 || myActiveAlert
                ? "text-red-700"
                : "text-violet-700"
            }`}
          >
            Radar ({nearbyAlerts.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        {/* Live Walk-With-Me Countdown if active */}
        <WalkWithMeBanner />

        <View className="px-6 py-5">
          {/* 1. Instant Emergency Deterrents Grid */}
          <Text className="text-lg font-pbold text-gray-900 mb-3">
            Instant Protection Tools
          </Text>
          <View className="flex-row gap-x-3 mb-3">
            {/* Feature 6: Loud Siren & Strobe */}
            <TouchableOpacity
              onPress={sirenActive ? stopSirenAndStrobe : startSirenAndStrobe}
              className={`flex-1 p-4 rounded-2xl shadow-sm ${
                sirenActive ? "bg-red-600" : "bg-white"
              }`}
            >
              <View
                className={`w-10 h-10 rounded-xl items-center justify-center mb-2.5 ${
                  sirenActive ? "bg-white/20" : "bg-red-100"
                }`}
              >
                <Ionicons
                  name="megaphone"
                  size={22}
                  color={sirenActive ? "#FFFFFF" : "#DC2626"}
                />
              </View>
              <Text
                className={`font-pbold text-sm ${
                  sirenActive ? "text-white" : "text-gray-900"
                }`}
              >
                {sirenActive ? "Stop Siren" : "Siren & Strobe"}
              </Text>
              <Text
                className={`text-xs font-pmedium mt-0.5 ${
                  sirenActive ? "text-red-100" : "text-gray-500"
                }`}
              >
                Loud alarm + strobe flash
              </Text>
            </TouchableOpacity>

            {/* Feature 5: Safe Zones & Street Safety Heatmap */}
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/safety-map")}
              className="flex-1 bg-white p-4 rounded-2xl shadow-sm"
            >
              <View className="w-10 h-10 rounded-xl bg-emerald-100 items-center justify-center mb-2.5">
                <Ionicons name="map" size={22} color="#059669" />
              </View>
              <Text className="font-pbold text-sm text-gray-900">
                Safety Heatmap
              </Text>
              <Text className="text-xs font-pmedium text-gray-500 mt-0.5">
                Safe zones & street pins
              </Text>
            </TouchableOpacity>
          </View>

          {/* 1b. Safe Ride Shield + Stealth Calculator Disguise */}
          <View className="flex-row gap-x-3 mb-5">
            <TouchableOpacity
              onPress={() => setSafeRideModalVisible(true)}
              className="flex-1 bg-white p-4 rounded-2xl shadow-sm"
            >
              <View className="w-10 h-10 rounded-xl bg-indigo-100 items-center justify-center mb-2.5">
                <Ionicons name="car-sport" size={22} color="#4F46E5" />
              </View>
              <Text className="font-pbold text-sm text-gray-900">
                {activeRide ? `Ride: ${activeRide.vehiclePlate}` : "Safe Ride Shield"}
              </Text>
              <Text className="text-xs font-pmedium text-gray-500 mt-0.5">
                {activeRide
                  ? "Plate active • Tap to update"
                  : "Log cab/auto plate + WhatsApp"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={openStealthMode}
              className="flex-1 bg-white p-4 rounded-2xl shadow-sm"
            >
              <View className="w-10 h-10 rounded-xl bg-gray-200 items-center justify-center mb-2.5">
                <Ionicons name="calculator" size={22} color="#111827" />
              </View>
              <Text className="font-pbold text-sm text-gray-900">
                Stealth Calculator
              </Text>
              <Text className="text-xs font-pmedium text-gray-500 mt-0.5">
                112 = silent SOS • {safetyPin} = exit
              </Text>
            </TouchableOpacity>
          </View>

          {activeRide ? (
            <View className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 mb-5">
              <Text className="font-pbold text-indigo-900 text-sm mb-1">
                Active Ride: {activeRide.rideType} ({activeRide.vehiclePlate})
              </Text>
              <Text className="text-xs font-pmedium text-indigo-700 mb-3">
                {activeRide.driverName ? `Driver: ${activeRide.driverName} • ` : ""}
                {activeRide.destination || "Vehicle plate auto-attaches if SOS fires"}
              </Text>
              <View className="flex-row gap-x-2">
                <TouchableOpacity
                  onPress={() => shareActiveRideOnWhatsApp()}
                  style={{ backgroundColor: "#16A34A" }}
                  className="flex-1 py-2.5 rounded-xl flex-row items-center justify-center"
                >
                  <Ionicons name="logo-whatsapp" size={15} color="#FFFFFF" />
                  <Text className="text-white font-pbold text-xs ml-1.5">
                    WhatsApp Ride
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    endSafeRide();
                    Alert.alert("Ride Ended", "Glad you arrived safely!");
                  }}
                  className="flex-1 bg-indigo-600 py-2.5 rounded-xl items-center"
                >
                  <Text className="text-white font-pbold text-xs">
                    Reached Safely
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* 2. Discreet Fake Incoming Call + Shake-to-SOS */}
          <View className="bg-white rounded-2xl p-4 shadow-sm mb-5">
            <View className="flex-row items-center mb-3">
              <View className="bg-violet-100 p-2 rounded-xl mr-3">
                <Ionicons name="call" size={20} color="#6D28D9" />
              </View>
              <View className="flex-1">
                <Text className="font-pbold text-gray-900 text-base">
                  Silent & Discreet Escape
                </Text>
                <Text className="text-xs font-pmedium text-gray-500">
                  Trigger a realistic Fake Call or silent Shake-to-SOS
                </Text>
              </View>
            </View>

            {/* Caller Chips */}
            <Text className="text-xs font-psemibold text-gray-600 mb-2">
              Fake Call Caller Name
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-3">
              {CALLER_PRESETS.map((preset) => {
                const active = callerName === preset;
                return (
                  <TouchableOpacity
                    key={preset}
                    onPress={() => setCallerName(preset)}
                    className={`px-3 py-1.5 rounded-full border ${
                      active
                        ? "bg-violet-600 border-violet-600"
                        : "bg-gray-50 border-gray-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-psemibold ${
                        active ? "text-white" : "text-gray-700"
                      }`}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View className="flex-row gap-x-2 mb-4">
              <TouchableOpacity
                onPress={() => triggerFakeCall({ callerName, delaySeconds: 0 })}
                className="flex-1 bg-violet-600 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="call-outline" size={16} color="#FFFFFF" />
                <Text className="text-white font-pbold text-xs ml-1.5">
                  Fake Call Now
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  triggerFakeCall({ callerName, delaySeconds: 5 });
                  Alert.alert(
                    "Fake Call Scheduled",
                    `"${callerName}" will call you in 5 seconds. Hold Keypad on the call screen for 1.2s to silently trigger SOS.`
                  );
                }}
                className="flex-1 bg-violet-100 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="time-outline" size={16} color="#6D28D9" />
                <Text className="text-violet-700 font-pbold text-xs ml-1.5">
                  Call in 5s
                </Text>
              </TouchableOpacity>
            </View>

            {/* Shake-to-SOS Toggle */}
            <View className="pt-3 border-t border-gray-100">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 mr-3">
                  <Text className="font-pbold text-gray-800 text-sm">
                    Silent Shake-to-SOS
                  </Text>
                  <Text className="text-xs font-pmedium text-gray-500">
                    Firmly shake your phone 3 times to broadcast SOS discreetly
                  </Text>
                </View>
                <Switch
                  value={shakeSOSEnabled}
                  onValueChange={toggleShakeSOS}
                  trackColor={{ false: "#D1D5DB", true: "#C4B5FD" }}
                  thumbColor={shakeSOSEnabled ? "#7C3AED" : "#9CA3AF"}
                />
              </View>

              {shakeSOSEnabled ? (
                <View className="mt-3 bg-violet-50 rounded-xl p-3">
                  <View className="flex-row items-center justify-between mb-2">
                    <Text className="text-xs font-psemibold text-violet-800">
                      {shakeProgress > 0
                        ? `Shake detected (${shakeProgress}/${
                            shakeSensitivity === "ultra" ? 2 : 3
                          })...`
                        : `Listening (${
                            liveAccelG != null
                              ? `${liveAccelG.toFixed(2)}g`
                              : "active"
                          }) — shake ${
                            shakeSensitivity === "ultra" ? "2x" : "3x"
                          }`}
                    </Text>
                    <View className="flex-row gap-x-1">
                      {(shakeSensitivity === "ultra" ? [1, 2] : [1, 2, 3]).map(
                        (dot) => (
                          <View
                            key={dot}
                            className={`w-2.5 h-2.5 rounded-full ${
                              shakeProgress >= dot
                                ? "bg-red-600"
                                : "bg-violet-200"
                            }`}
                          />
                        )
                      )}
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-pmedium text-gray-600">
                      Sensitivity:
                    </Text>
                    <View className="flex-row gap-x-1.5">
                      {["normal", "high", "ultra"].map((level) => {
                        const active = shakeSensitivity === level;
                        return (
                          <TouchableOpacity
                            key={level}
                            onPress={() => setShakeSensitivity(level)}
                            className={`px-3 py-1 rounded-full ${
                              active ? "bg-violet-600" : "bg-white"
                            }`}
                          >
                            <Text
                              className={`text-xs font-psemibold capitalize ${
                                active ? "text-white" : "text-gray-700"
                              }`}
                            >
                              {level}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </View>

          {/* 3. Walk-With-Me Safety Check-In Timer */}
          {!activeCheckin ? (
            <View className="bg-white rounded-2xl p-4 shadow-sm mb-5">
              <View className="flex-row items-center mb-3">
                <View className="bg-amber-100 p-2 rounded-xl mr-3">
                  <Ionicons name="timer-outline" size={20} color="#D97706" />
                </View>
                <View className="flex-1">
                  <Text className="font-pbold text-gray-900 text-base">
                    Walk With Me Check-In Timer
                  </Text>
                  <Text className="text-xs font-pmedium text-gray-500">
                    Auto-broadcasts SOS if you don't check in before time runs
                    out
                  </Text>
                </View>
              </View>

              <View className="flex-row gap-x-2 mb-3">
                {TIMER_PRESETS.map((mins) => {
                  const selected = selectedMins === mins;
                  return (
                    <TouchableOpacity
                      key={mins}
                      onPress={() => setSelectedMins(mins)}
                      className={`flex-1 py-2 rounded-xl items-center border ${
                        selected
                          ? "bg-amber-500 border-amber-500"
                          : "bg-gray-50 border-gray-200"
                      }`}
                    >
                      <Text
                        className={`font-pbold text-xs ${
                          selected ? "text-white" : "text-gray-700"
                        }`}
                      >
                        {mins}m
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                value={destination}
                onChangeText={setDestination}
                placeholder="Where are you heading? (e.g., Hostel Gate 3)"
                placeholderTextColor="#9CA3AF"
                className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-gray-800 font-pmedium mb-2.5"
              />

              <TextInput
                value={walkPinInput}
                onChangeText={setWalkPinInput}
                placeholder={`Check-in PIN (default: ${safetyPin})`}
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                secureTextEntry={true}
                maxLength={6}
                className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-gray-800 font-pmedium mb-3"
              />

              <TouchableOpacity
                onPress={handleStartWalkTimer}
                className="bg-violet-600 py-3 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
                <Text className="text-white font-pbold text-sm ml-1.5">
                  Start {selectedMins}-Min Safety Timer
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* 4. Auto-Evidence Audio Recording */}
          <View className="bg-white rounded-2xl p-4 shadow-sm mb-5">
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-row items-center flex-1 mr-3">
                <View className="bg-red-100 p-2 rounded-xl mr-3">
                  <Ionicons name="mic" size={20} color="#DC2626" />
                </View>
                <View className="flex-1">
                  <Text className="font-pbold text-gray-900 text-base">
                    Auto-Evidence Audio
                  </Text>
                  <Text className="text-xs font-pmedium text-gray-500">
                    Automatically records & uploads audio when SOS triggers
                  </Text>
                </View>
              </View>
              <Switch
                value={autoRecordOnSOS}
                onValueChange={toggleAutoRecordOnSOS}
                trackColor={{ false: "#D1D5DB", true: "#FCA5A5" }}
                thumbColor={autoRecordOnSOS ? "#DC2626" : "#9CA3AF"}
              />
            </View>

            <TouchableOpacity
              onPress={handleToggleManualRecording}
              className={`py-3 rounded-xl flex-row items-center justify-center mb-3 ${
                isRecordingEvidence ? "bg-red-600" : "bg-gray-100"
              }`}
            >
              <Ionicons
                name={isRecordingEvidence ? "stop-circle" : "radio-button-on"}
                size={18}
                color={isRecordingEvidence ? "#FFFFFF" : "#DC2626"}
              />
              <Text
                className={`font-pbold text-xs ml-1.5 ${
                  isRecordingEvidence ? "text-white" : "text-gray-800"
                }`}
              >
                {isRecordingEvidence
                  ? `Recording (${formatCountdown(
                      recordingSeconds
                    )}) — Tap to Save`
                  : "Record Evidence Clip Manually"}
              </Text>
            </TouchableOpacity>

            {evidenceClips.length > 0 ? (
              <View className="pt-2 border-t border-gray-100">
                <Text className="text-xs font-psemibold text-gray-600 mb-2">
                  Saved Evidence Clips ({evidenceClips.length})
                </Text>
                {evidenceClips.slice(0, 5).map((clip) => {
                  const playing = playingClipId === clip.id;
                  return (
                    <View
                      key={clip.id}
                      className="flex-row items-center justify-between py-2 border-t border-gray-50"
                    >
                      <View className="flex-1 mr-2">
                        <Text className="font-psemibold text-gray-800 text-xs">
                          SOS Clip • {clip.duration_seconds || 0}s
                        </Text>
                        <Text className="text-[11px] font-pmedium text-gray-400">
                          {new Date(clip.created_at).toLocaleString()}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => handlePlayClip(clip)}
                        className="bg-violet-100 px-3 py-1.5 rounded-full flex-row items-center"
                      >
                        <Ionicons
                          name={playing ? "stop" : "play"}
                          size={12}
                          color="#6D28D9"
                        />
                        <Text className="text-violet-700 font-psemibold text-xs ml-1">
                          {playing ? "Stop" : "Play"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* 4b. Duress PIN ("Fake Cancel" Mode) & Low-Battery Last-Gasp */}
          <View className="bg-white rounded-2xl p-4 shadow-sm mb-5">
            <View className="flex-row items-center mb-3">
              <View className="bg-rose-100 p-2 rounded-xl mr-3">
                <Ionicons name="key" size={20} color="#E11D48" />
              </View>
              <View className="flex-1">
                <Text className="font-pbold text-gray-900 text-base">
                  Duress PIN ("Fake Cancel")
                </Text>
                <Text className="text-xs font-pmedium text-gray-500">
                  If forced to cancel an alarm, enter Duress PIN to fake cancel
                  while silently alerting help
                </Text>
              </View>
            </View>

            <View className="flex-row gap-x-2 mb-3">
              <View className="flex-1">
                <Text className="text-[11px] font-psemibold text-gray-600 mb-1">
                  Normal Safety PIN
                </Text>
                <TextInput
                  value={editSafetyPin}
                  onChangeText={setEditSafetyPin}
                  keyboardType="number-pad"
                  maxLength={6}
                  className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-center font-pbold text-gray-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-[11px] font-psemibold text-rose-700 mb-1">
                  Secret Duress PIN
                </Text>
                <TextInput
                  value={editDuressPin}
                  onChangeText={setEditDuressPin}
                  keyboardType="number-pad"
                  maxLength={6}
                  className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-center font-pbold text-rose-900"
                />
              </View>
            </View>

            <TouchableOpacity
              onPress={handleSavePins}
              className="bg-violet-600 py-2.5 rounded-xl items-center mb-3"
            >
              <Text className="text-white font-pbold text-xs">
                Save Safety & Duress PINs
              </Text>
            </TouchableOpacity>

            {isDuressActive ? (
              <View className="bg-gray-50 border border-gray-200 rounded-xl p-3 mb-3">
                <Text className="text-xs font-psemibold text-gray-700 mb-2">
                  Covert Duress Mode Active — Enter Normal PIN to Stop
                </Text>
                <View className="flex-row gap-x-2">
                  <TextInput
                    value={exitPinInput}
                    onChangeText={setExitPinInput}
                    placeholder="Safety PIN"
                    keyboardType="number-pad"
                    secureTextEntry={true}
                    className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2 font-pbold text-gray-900"
                  />
                  <TouchableOpacity
                    onPress={handleExitDuress}
                    className="bg-emerald-600 px-4 py-2 rounded-xl justify-center"
                  >
                    <Text className="text-white font-pbold text-xs">Stop</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* Low-Battery Last-Gasp Auto-Alert Toggle */}
            <View className="flex-row items-center justify-between pt-3 border-t border-gray-100">
              <View className="flex-1 mr-3">
                <Text className="font-pbold text-gray-800 text-sm">
                  Low-Battery Last-Gasp Alert{" "}
                  {batteryInfo.percent !== null
                    ? `(${batteryInfo.percent}%)`
                    : ""}
                </Text>
                <Text className="text-xs font-pmedium text-gray-500">
                  Auto-pins final GPS at 8% battery during active rides or timers
                </Text>
              </View>
              <Switch
                value={lowBatteryAlertEnabled}
                onValueChange={toggleLowBatteryAlert}
                trackColor={{ false: "#D1D5DB", true: "#C4B5FD" }}
                thumbColor={lowBatteryAlertEnabled ? "#7C3AED" : "#9CA3AF"}
              />
            </View>
          </View>

          {/* 5. Trusted Emergency Contacts & Auto-SMS Fallback */}
          <EmergencyContactsCard />

          <View className="h-16" />
        </View>
      </ScrollView>

      <SafeRideModal
        visible={safeRideModalVisible}
        onClose={() => setSafeRideModalVisible(false)}
      />
    </SafeAreaView>
  );
};

export default SafetyHubScreen;
