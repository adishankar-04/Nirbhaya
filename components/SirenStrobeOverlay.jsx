import React, { useEffect, useState } from "react";
import { Modal, Text, TouchableOpacity, Vibration, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafetyContext } from "../context/safetyContextProvider";
import { useSOSContext } from "../context/sosContextProvider";

const STROBE_COLORS = ["#DC2626", "#FFFFFF", "#2563EB", "#FFFFFF"];

const SirenStrobeOverlay = () => {
  const { sirenActive, stopSirenAndStrobe } = useSafetyContext();
  const { myActiveAlert, activateSOS } = useSOSContext();
  const [colorIndex, setColorIndex] = useState(0);

  useEffect(() => {
    if (!sirenActive) {
      Vibration.cancel();
      return;
    }

    const strobeInterval = setInterval(() => {
      setColorIndex((prev) => (prev + 1) % STROBE_COLORS.length);
    }, 180);

    const vibeInterval = setInterval(() => {
      Vibration.vibrate(250);
    }, 600);

    return () => {
      clearInterval(strobeInterval);
      clearInterval(vibeInterval);
      Vibration.cancel();
    };
  }, [sirenActive]);

  if (!sirenActive) return null;

  const bgColor = STROBE_COLORS[colorIndex];
  const isLight = bgColor === "#FFFFFF";

  return (
    <Modal
      visible={sirenActive}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={stopSirenAndStrobe}
    >
      <View
        className="flex-1 items-center justify-center px-8"
        style={{ backgroundColor: bgColor }}
      >
        <View className="bg-black/80 rounded-3xl p-7 w-full items-center">
          <View className="bg-red-600 p-4 rounded-full mb-4">
            <Ionicons name="megaphone" size={38} color="#FFFFFF" />
          </View>

          <Text className="text-white font-pbold text-2xl text-center">
            EMERGENCY SIREN ACTIVE
          </Text>
          <Text className="text-gray-300 font-pmedium text-xs text-center mt-1 mb-6">
            Loud alarm + visual strobe running to attract immediate attention
          </Text>

          <TouchableOpacity
            onPress={stopSirenAndStrobe}
            className="bg-white w-full py-4 rounded-2xl items-center justify-center flex-row mb-3"
          >
            <Ionicons name="stop-circle" size={22} color="#DC2626" />
            <Text className="text-red-600 font-pbold text-base ml-2">
              STOP SIREN & STROBE
            </Text>
          </TouchableOpacity>

          {!myActiveAlert ? (
            <TouchableOpacity
              onPress={() =>
                activateSOS({
                  emergencyType: "general",
                  message: "Emergency siren activated — need immediate help!",
                  radiusKm: 5,
                }).catch(() => {})
              }
              className="bg-red-600 w-full py-3.5 rounded-2xl items-center justify-center flex-row"
            >
              <Ionicons name="radio" size={18} color="#FFFFFF" />
              <Text className="text-white font-pbold text-sm ml-2">
                ALSO ALERT NEARBY USERS
              </Text>
            </TouchableOpacity>
          ) : (
            <Text
              className={`font-psemibold text-xs mt-1 ${
                isLight ? "text-emerald-300" : "text-emerald-300"
              }`}
            >
              Nearby SOS broadcast is also active
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default SirenStrobeOverlay;
