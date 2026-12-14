import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSOSContext } from "../context/sosContextProvider";
import { getEmergencyTypeLabel } from "../lib/sosService";
import { formatDistance, openDirectionsInMaps } from "../utils/locationUtils";

const IncomingSOSModal = () => {
  const router = useRouter();
  const {
    incomingAlert,
    myResponses,
    respondToAlert,
    dismissIncomingAlert,
  } = useSOSContext();
  const [submitting, setSubmitting] = useState(false);

  if (!incomingAlert) return null;

  const myStatus = myResponses[incomingAlert.id];
  const distanceLabel = formatDistance(incomingAlert.distance_km);
  const emergencyLabel = getEmergencyTypeLabel(incomingAlert.emergency_type);

  const handleRespond = async () => {
    try {
      setSubmitting(true);
      await respondToAlert(incomingAlert.id, "en_route");
      Alert.alert(
        "Responder Confirmed",
        `${incomingAlert.seeker_name} has been notified that you are on your way. Opening directions now.`
      );
      await openDirectionsInMaps(
        incomingAlert.latitude,
        incomingAlert.longitude,
        `${incomingAlert.seeker_name} - SOS`
      );
    } catch (error) {
      Alert.alert("Error", error?.message || "Could not send response status.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirections = async () => {
    await openDirectionsInMaps(
      incomingAlert.latitude,
      incomingAlert.longitude,
      `${incomingAlert.seeker_name} - SOS`
    );
  };

  const handleChat = () => {
    dismissIncomingAlert();
    router.push({
      pathname: "/(tabs)/chat",
      params: { id: incomingAlert.user_id, type: "friend" },
    });
  };

  return (
    <Modal
      visible={!!incomingAlert}
      animationType="fade"
      transparent={true}
      onRequestClose={dismissIncomingAlert}
    >
      <View className="flex-1 bg-black/75 justify-center px-5">
        <View className="bg-white rounded-3xl overflow-hidden shadow-xl">
          {/* Urgent Red Header */}
          <View className="bg-red-600 px-5 py-4">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Ionicons name="alert-circle" size={24} color="#FFFFFF" />
                <Text className="text-white font-pbold text-lg ml-2">
                  NEARBY SOS ALERT
                </Text>
              </View>
              <View className="bg-white/20 px-3 py-1 rounded-full">
                <Text className="text-white font-pbold text-xs">
                  {distanceLabel} away
                </Text>
              </View>
            </View>
            <Text className="text-red-100 font-pmedium text-xs mt-1">
              A verified Nirbhaya member nearby needs urgent help
            </Text>
          </View>

          {/* Body */}
          <View className="p-5">
            <View className="flex-row items-center mb-4">
              {incomingAlert.seeker_avatar ? (
                <Image
                  source={{ uri: incomingAlert.seeker_avatar }}
                  className="w-14 h-14 rounded-full bg-gray-200"
                />
              ) : (
                <View className="w-14 h-14 rounded-full bg-red-100 items-center justify-center">
                  <Text className="text-xl font-pbold text-red-600">
                    {(incomingAlert.seeker_name || "S").charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View className="ml-3 flex-1">
                <Text className="text-lg font-pbold text-gray-900">
                  {incomingAlert.seeker_name || "Nirbhaya Member"}
                </Text>
                <View className="flex-row items-center mt-1">
                  <View className="bg-red-100 px-2.5 py-0.5 rounded-full">
                    <Text className="text-red-700 font-psemibold text-xs">
                      {emergencyLabel}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {incomingAlert.message ? (
              <View className="bg-red-50 border border-red-100 rounded-xl p-3 mb-4">
                <Text className="text-gray-800 font-pmedium text-sm">
                  "{incomingAlert.message}"
                </Text>
              </View>
            ) : null}

            <View className="bg-gray-50 rounded-xl p-3 mb-4 flex-row items-center">
              <Ionicons name="location" size={18} color="#DC2626" />
              <Text className="text-gray-600 font-pmedium text-xs ml-2 flex-1">
                Live GPS: {Number(incomingAlert.latitude).toFixed(5)},{" "}
                {Number(incomingAlert.longitude).toFixed(5)}
              </Text>
            </View>

            {/* Primary Responder Actions */}
            <TouchableOpacity
              disabled={submitting}
              onPress={handleRespond}
              className={`py-3.5 rounded-xl flex-row items-center justify-center mb-2.5 ${
                myStatus === "en_route" ? "bg-emerald-600" : "bg-red-600"
              }`}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="navigate" size={18} color="#FFFFFF" />
                  <Text className="text-white font-pbold text-base ml-2">
                    {myStatus === "en_route"
                      ? "On My Way — Open Directions"
                      : "I'm On My Way & Navigate"}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <View className="flex-row gap-x-2 mb-3">
              <TouchableOpacity
                onPress={handleDirections}
                className="flex-1 bg-violet-100 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="map-outline" size={16} color="#6D28D9" />
                <Text className="text-violet-700 font-psemibold text-xs ml-1">
                  Map
                </Text>
              </TouchableOpacity>

              {incomingAlert.seeker_phone ? (
                <TouchableOpacity
                  onPress={() =>
                    Linking.openURL(`tel:${incomingAlert.seeker_phone}`)
                  }
                  className="flex-1 bg-violet-100 py-2.5 rounded-xl flex-row items-center justify-center"
                >
                  <Ionicons name="call-outline" size={16} color="#6D28D9" />
                  <Text className="text-violet-700 font-psemibold text-xs ml-1">
                    Call
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={handleChat}
                className="flex-1 bg-violet-100 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="chatbubble-outline" size={16} color="#6D28D9" />
                <Text className="text-violet-700 font-psemibold text-xs ml-1">
                  Chat
                </Text>
              </TouchableOpacity>
            </View>

            <View className="flex-row justify-between items-center pt-2 border-t border-gray-100">
              <TouchableOpacity
                onPress={() => Linking.openURL("tel:112")}
                className="flex-row items-center py-1.5"
              >
                <Ionicons name="shield-outline" size={16} color="#DC2626" />
                <Text className="text-red-600 font-psemibold text-xs ml-1">
                  Call Police (112)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={dismissIncomingAlert}
                className="py-1.5 px-3"
              >
                <Text className="text-gray-500 font-psemibold text-xs">
                  View Later
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default IncomingSOSModal;
