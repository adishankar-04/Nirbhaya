import React, { useState } from "react";
import {
  Alert,
  Modal,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafetyContext } from "../context/safetyContextProvider";

export const formatCountdown = (totalSeconds) => {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(
      2,
      "0"
    )}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const WalkWithMeBanner = () => {
  const {
    activeCheckin,
    remainingSeconds,
    extendWalkTimer,
    completeWalkTimer,
  } = useSafetyContext();

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [enteredPin, setEnteredPin] = useState("");

  if (!activeCheckin) return null;

  const isUrgent = remainingSeconds <= 120;

  const handleCheckInPress = async () => {
    if (activeCheckin.pin) {
      setEnteredPin("");
      setPinModalVisible(true);
      return;
    }
    await completeWalkTimer("");
    Alert.alert("Checked In", "Glad you arrived safely!");
  };

  const handleVerifyPin = async () => {
    const res = await completeWalkTimer(enteredPin);
    if (!res.ok) {
      Alert.alert("Wrong PIN", res.error);
      return;
    }
    setPinModalVisible(false);
    setEnteredPin("");
    // Intentionally displays the exact same calm message for both normal & Duress PIN
    // so an attacker watching the screen sees the timer stop cleanly.
    Alert.alert("Checked In Safely", "Walk-With-Me timer stopped.");
  };

  return (
    <View className="px-6 pt-3">
      <View
        className={`p-4 rounded-2xl border ${
          isUrgent
            ? "bg-amber-50 border-amber-300"
            : "bg-violet-50 border-violet-200"
        }`}
      >
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-row items-center flex-1 mr-2">
            <View
              className={`p-2 rounded-full ${
                isUrgent ? "bg-amber-200" : "bg-violet-200"
              }`}
            >
              <Ionicons
                name="timer"
                size={20}
                color={isUrgent ? "#B45309" : "#6D28D9"}
              />
            </View>
            <View className="ml-3 flex-1">
              <Text
                className={`font-pbold text-sm ${
                  isUrgent ? "text-amber-900" : "text-violet-900"
                }`}
              >
                Walk With Me Active
              </Text>
              <Text
                className={`font-pmedium text-xs ${
                  isUrgent ? "text-amber-700" : "text-violet-700"
                }`}
                numberOfLines={1}
              >
                To: {activeCheckin.destination}
              </Text>
            </View>
          </View>

          <View
            className={`px-3 py-1.5 rounded-xl ${
              isUrgent ? "bg-red-600" : "bg-violet-600"
            }`}
          >
            <Text className="text-white font-pbold text-sm">
              {formatCountdown(remainingSeconds)}
            </Text>
          </View>
        </View>

        <View className="flex-row gap-x-2 mt-1">
          <TouchableOpacity
            onPress={() => extendWalkTimer(5)}
            className="flex-1 bg-white py-2 rounded-xl items-center border border-gray-200"
          >
            <Text className="text-gray-700 font-psemibold text-xs">
              +5 Min
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleCheckInPress}
            className="flex-1 bg-emerald-600 py-2 rounded-xl items-center"
          >
            <Text className="text-white font-pbold text-xs">
              I'm Safe (Check In)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Safety PIN verification modal */}
      <Modal
        visible={pinModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <View className="flex-1 bg-black/60 justify-center px-6">
          <View className="bg-white rounded-3xl p-6">
            <Text className="text-lg font-pbold text-gray-900 mb-1">
              Enter Safety PIN
            </Text>
            <Text className="text-xs font-pmedium text-gray-500 mb-4">
              Confirm your PIN to turn off the Walk-With-Me auto-SOS timer.
            </Text>
            <TextInput
              value={enteredPin}
              onChangeText={setEnteredPin}
              placeholder="4-digit PIN"
              keyboardType="number-pad"
              secureTextEntry={true}
              maxLength={6}
              className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-center text-lg font-pbold text-gray-900 mb-4"
            />
            <View className="flex-row gap-x-2">
              <TouchableOpacity
                onPress={() => setPinModalVisible(false)}
                className="flex-1 bg-gray-100 py-3 rounded-xl items-center"
              >
                <Text className="text-gray-700 font-psemibold text-sm">
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleVerifyPin}
                className="flex-1 bg-emerald-600 py-3 rounded-xl items-center"
              >
                <Text className="text-white font-pbold text-sm">Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export default WalkWithMeBanner;
