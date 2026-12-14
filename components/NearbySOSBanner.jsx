import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSOSContext } from "../context/sosContextProvider";
import { useSafetyContext } from "../context/safetyContextProvider";
import { formatDistance } from "../utils/locationUtils";

const NearbySOSBanner = () => {
  const router = useRouter();
  const { myActiveAlert, myResponders, nearbyAlerts } = useSOSContext();
  const { isDuressActive } = useSafetyContext();

  // In covert Duress Mode, hide the user's own active SOS banner so an onlooker
  // sees a completely normal app while SOS stays silently active in the background.
  const showOwnSOSBanner = Boolean(myActiveAlert) && !isDuressActive;

  if (!showOwnSOSBanner && nearbyAlerts.length === 0) {
    return null;
  }

  return (
    <View className="px-6 pt-4">
      {showOwnSOSBanner ? (
        <TouchableOpacity
          onPress={() => router.push("/(tabs)/sos-alerts")}
          className="bg-red-600 p-4 rounded-2xl flex-row items-center justify-between mb-2 shadow-sm"
          accessibilityRole="button"
        >
          <View className="flex-row items-center flex-1 mr-3">
            <View className="bg-white/20 p-2 rounded-full">
              <Ionicons name="radio" size={20} color="#FFFFFF" />
            </View>
            <View className="ml-3 flex-1">
              <Text className="text-white font-pbold text-sm">
                YOUR SOS IS ACTIVE
              </Text>
              <Text className="text-red-100 font-pmedium text-xs">
                {myResponders.length > 0
                  ? `${myResponders.length} nearby helper(s) on the way • Tap to manage`
                  : "Broadcasting live location to nearby Nirbhaya members"}
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}

      {nearbyAlerts.length > 0 ? (
        <TouchableOpacity
          onPress={() => router.push("/(tabs)/sos-alerts")}
          className="bg-red-50 border border-red-200 p-4 rounded-2xl flex-row items-center justify-between"
          accessibilityRole="button"
        >
          <View className="flex-row items-center flex-1 mr-3">
            <View className="bg-red-100 p-2 rounded-full">
              <Ionicons name="alert-circle" size={22} color="#DC2626" />
            </View>
            <View className="ml-3 flex-1">
              <Text className="text-red-700 font-pbold text-sm">
                {nearbyAlerts.length === 1
                  ? `SOS Alert ${formatDistance(nearbyAlerts[0].distance_km)} away`
                  : `${nearbyAlerts.length} Nearby SOS Alerts`}
              </Text>
              <Text className="text-red-600 font-pmedium text-xs" numberOfLines={1}>
                {nearbyAlerts[0].seeker_name} needs help — Tap to view location
              </Text>
            </View>
          </View>
          <View className="bg-red-600 px-3 py-1.5 rounded-full">
            <Text className="text-white font-pbold text-xs">Help</Text>
          </View>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export default NearbySOSBanner;
