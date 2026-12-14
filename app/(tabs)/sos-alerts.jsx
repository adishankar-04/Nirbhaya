import React, { useState } from "react";
import {
  Alert,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  Share,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSOSContext } from "../../context/sosContextProvider";
import { useSafetyContext } from "../../context/safetyContextProvider";
import { useUserContext } from "../../context/userContextProvider";
import { formatCountdown } from "../../components/WalkWithMeBanner";
import { getEmergencyTypeLabel } from "../../lib/sosService";
import {
  calculateDistanceKm,
  formatDistance,
  openDirectionsInMaps,
} from "../../utils/locationUtils";
import SOSBroadcastModal from "../../components/SOSBroadcastModal";

const RADIUS_CHOICES = [1, 2, 5, 10];

const formatTimeAgo = (isoString) => {
  if (!isoString) return "Just now";
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoString).getTime()) / 1000)
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
};

const SOSAlertsScreen = () => {
  const router = useRouter();
  const { user } = useUserContext();
  const {
    myActiveAlert,
    myResponders,
    nearbyAlerts,
    myResponses,
    isBroadcasting,
    alertsEnabled,
    alertRadiusKm,
    activateSOS,
    deactivateSOS,
    respondToAlert,
    refreshNearbyAlerts,
    updatePreferences,
  } = useSOSContext();
  const {
    isRecordingEvidence,
    recordingSeconds,
    contacts,
    sendSMSToTrustedContacts,
    sendWhatsAppToTrustedContact,
    shareLocationOnWhatsApp,
    startSirenAndStrobe,
  } = useSafetyContext();

  const [refreshing, setRefreshing] = useState(false);
  const [sosModalVisible, setSosModalVisible] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshNearbyAlerts();
    setRefreshing(false);
  };

  const handleMarkSafe = () => {
    Alert.alert(
      "End SOS Alert?",
      "This will notify nearby Nirbhaya responders that you are safe and stop live SOS broadcasting.",
      [
        { text: "Keep Active", style: "cancel" },
        {
          text: "Yes, I'm Safe",
          onPress: async () => {
            try {
              await deactivateSOS("resolved");
              Alert.alert("SOS Ended", "We're glad you're safe.");
            } catch (error) {
              Alert.alert("Error", error?.message || "Failed to end SOS alert.");
            }
          },
        },
      ]
    );
  };

  const handleShareActiveSOS = async () => {
    if (!myActiveAlert) return;
    const mapsLink = `https://www.google.com/maps/search/?api=1&query=${myActiveAlert.latitude},${myActiveAlert.longitude}`;
    try {
      await Share.share({
        message: `EMERGENCY SOS from ${user?.name || "Nirbhaya User"}! Track my live location here: ${mapsLink}`,
      });
    } catch (err) {
      console.log("Share failed:", err?.message);
    }
  };

  const handleResponderToggle = async (alert, nextStatus) => {
    try {
      await respondToAlert(alert.id, nextStatus);
      if (nextStatus === "en_route") {
        Alert.alert(
          "Help Status Sent",
          `${alert.seeker_name} has been notified that you're heading over.`,
          [
            { text: "Close", style: "cancel" },
            {
              text: "Open Directions",
              onPress: () =>
                openDirectionsInMaps(
                  alert.latitude,
                  alert.longitude,
                  `${alert.seeker_name} - SOS`
                ),
            },
          ]
        );
      }
    } catch (error) {
      Alert.alert("Error", error?.message || "Failed to update response.");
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
              Nearby SOS Radar
            </Text>
            <Text className="text-xs font-pmedium text-gray-500">
              Fast community help when every second counts
            </Text>
          </View>
        </View>

        {!myActiveAlert ? (
          <TouchableOpacity
            onPress={() => setSosModalVisible(true)}
            className="bg-red-600 px-3.5 py-2 rounded-xl flex-row items-center"
          >
            <Ionicons name="radio" size={16} color="#FFFFFF" />
            <Text className="text-white font-pbold text-xs ml-1">Send SOS</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView
        className="flex-1 px-6 pt-5"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#DC2626"
            colors={["#DC2626"]}
          />
        }
      >
        {/* Active SOS Panel (if current user triggered SOS) */}
        {myActiveAlert ? (
          <View className="bg-red-600 rounded-2xl p-5 mb-6 shadow-sm">
            <View className="flex-row items-center justify-between mb-2">
              <View className="flex-row items-center">
                <Ionicons name="radio" size={22} color="#FFFFFF" />
                <Text className="text-white font-pbold text-lg ml-2">
                  Your SOS is Live
                </Text>
              </View>
              <View className="bg-white/20 px-2.5 py-1 rounded-full">
                <Text className="text-white font-psemibold text-xs">
                  {formatTimeAgo(myActiveAlert.created_at)}
                </Text>
              </View>
            </View>

            <Text className="text-red-100 font-pmedium text-xs mb-3">
              {getEmergencyTypeLabel(myActiveAlert.emergency_type)} • Alerting
              verified Nirbhaya members within {myActiveAlert.radius_km || 5} km
            </Text>

            {isRecordingEvidence ? (
              <View className="bg-black/25 px-3 py-2 rounded-xl flex-row items-center justify-between mb-3">
                <View className="flex-row items-center">
                  <Ionicons name="mic" size={15} color="#FCA5A5" />
                  <Text className="text-white font-psemibold text-xs ml-1.5">
                    Auto-Recording Audio Evidence
                  </Text>
                </View>
                <Text className="text-red-200 font-pbold text-xs">
                  {formatCountdown(recordingSeconds)}
                </Text>
              </View>
            ) : null}

            {/* Responders coming to help */}
            <View className="bg-white/15 rounded-xl p-3.5 mb-4">
              <Text className="text-white font-pbold text-sm mb-2">
                Nearby Helpers Responding ({myResponders.length})
              </Text>
              {myResponders.length === 0 ? (
                <Text className="text-red-100 font-pmedium text-xs">
                  Waiting for nearby verified members to respond... Your live
                  GPS updates every 5 seconds.
                </Text>
              ) : (
                myResponders.map((responder) => {
                  const responderDist = calculateDistanceKm(
                    myActiveAlert.latitude,
                    myActiveAlert.longitude,
                    responder.latitude,
                    responder.longitude
                  );
                  return (
                    <View
                      key={responder.id}
                      className="flex-row items-center justify-between bg-white/15 rounded-xl p-2.5 mb-2"
                    >
                      <View className="flex-row items-center flex-1">
                        <View className="w-8 h-8 rounded-full bg-white items-center justify-center">
                          <Text className="text-red-600 font-pbold text-sm">
                            {responder.responder_name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View className="ml-2.5 flex-1">
                          <Text className="text-white font-psemibold text-sm">
                            {responder.responder_name}
                          </Text>
                          <Text className="text-red-100 text-xs font-pmedium">
                            {responder.status === "arrived"
                              ? "Arrived near you"
                              : "On the way"}
                            {responderDist !== null
                              ? ` • ${formatDistance(responderDist)}`
                              : ""}
                          </Text>
                        </View>
                      </View>
                      {responder.responder_phone ? (
                        <TouchableOpacity
                          onPress={() =>
                            Linking.openURL(`tel:${responder.responder_phone}`)
                          }
                          className="bg-white px-2.5 py-1.5 rounded-lg"
                        >
                          <Ionicons name="call" size={14} color="#DC2626" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>

            {/* Quick actions while SOS is active */}
            <View className="flex-row gap-x-2 mb-2">
              <TouchableOpacity
                onPress={() => Linking.openURL("tel:1091")}
                className="flex-1 bg-white/20 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="call" size={15} color="#FFFFFF" />
                <Text className="text-white font-psemibold text-xs ml-1">
                  Helpline 1091
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Linking.openURL("tel:112")}
                className="flex-1 bg-white/20 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="shield" size={15} color="#FFFFFF" />
                <Text className="text-white font-psemibold text-xs ml-1">
                  Police 112
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleShareActiveSOS}
                className="flex-1 bg-white/20 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="share-social" size={15} color="#FFFFFF" />
                <Text className="text-white font-psemibold text-xs ml-1">
                  Share GPS
                </Text>
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-x-2 mb-2">
              <TouchableOpacity
                onPress={startSirenAndStrobe}
                className="flex-1 bg-white/20 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="megaphone" size={15} color="#FFFFFF" />
                <Text className="text-white font-psemibold text-xs ml-1">
                  Siren
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  shareLocationOnWhatsApp({
                    emergencyType: myActiveAlert.emergency_type,
                    message: myActiveAlert.message || "",
                    isEmergency: true,
                    coords: {
                      latitude: myActiveAlert.latitude,
                      longitude: myActiveAlert.longitude,
                    },
                  })
                }
                style={{ backgroundColor: "#16A34A" }}
                className="flex-1 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="logo-whatsapp" size={15} color="#FFFFFF" />
                <Text className="text-white font-pbold text-xs ml-1">
                  WhatsApp
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  sendSMSToTrustedContacts({
                    emergencyType: myActiveAlert.emergency_type,
                    message: myActiveAlert.message || "",
                    coords: {
                      latitude: myActiveAlert.latitude,
                      longitude: myActiveAlert.longitude,
                    },
                  }).then((res) => {
                    if (!res.sent) {
                      Alert.alert(
                        "Trusted Contacts",
                        res.reason ||
                          "Add trusted contacts in Safety Toolkit first."
                      );
                    }
                  })
                }
                className="flex-1 bg-white/20 py-2.5 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="chatbox-ellipses" size={15} color="#FFFFFF" />
                <Text className="text-white font-psemibold text-xs ml-1">
                  SMS ({contacts.length})
                </Text>
              </TouchableOpacity>
            </View>

            {contacts.length > 0 ? (
              <View className="flex-row flex-wrap gap-1.5 mb-3">
                {contacts.map((contact) => (
                  <TouchableOpacity
                    key={contact.id}
                    onPress={() =>
                      sendWhatsAppToTrustedContact({
                        contact,
                        emergencyType: myActiveAlert.emergency_type,
                        message: myActiveAlert.message || "",
                        isEmergency: true,
                        coords: {
                          latitude: myActiveAlert.latitude,
                          longitude: myActiveAlert.longitude,
                        },
                      })
                    }
                    className="bg-white/20 px-2.5 py-1.5 rounded-full flex-row items-center"
                  >
                    <Ionicons name="logo-whatsapp" size={13} color="#BBF7D0" />
                    <Text className="text-white font-psemibold text-[11px] ml-1">
                      {contact.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <TouchableOpacity
              onPress={handleMarkSafe}
              className="bg-white py-3 rounded-xl items-center justify-center flex-row"
            >
              <Ionicons name="checkmark-circle" size={20} color="#059669" />
              <Text className="text-emerald-700 font-pbold text-base ml-1.5">
                I'm Safe — End SOS Alert
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Nearby Active SOS Alerts List */}
        <View className="mb-6">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-lg font-pbold text-gray-800">
              Active Alerts Near You ({nearbyAlerts.length})
            </Text>
            <TouchableOpacity
              onPress={onRefresh}
              className="flex-row items-center bg-violet-100 px-3 py-1 rounded-full"
            >
              <Ionicons name="refresh" size={14} color="#6D28D9" />
              <Text className="text-violet-700 font-pmedium text-xs ml-1">
                Refresh
              </Text>
            </TouchableOpacity>
          </View>

          {nearbyAlerts.length === 0 ? (
            <View className="bg-white p-6 rounded-2xl items-center shadow-sm">
              <View className="bg-emerald-100 p-3 rounded-full mb-3">
                <Ionicons name="shield-checkmark" size={28} color="#059669" />
              </View>
              <Text className="text-gray-800 font-pbold text-base">
                All Clear Nearby
              </Text>
              <Text className="text-gray-500 font-pmedium text-xs text-center mt-1">
                No active SOS alerts within {alertRadiusKm} km right now. You
                will be notified immediately if someone nearby needs help.
              </Text>
            </View>
          ) : (
            nearbyAlerts.map((alert) => {
              const myStatus = myResponses[alert.id];
              return (
                <View
                  key={alert.id}
                  className="bg-white rounded-2xl p-4 mb-3 border border-red-100 shadow-sm"
                >
                  <View className="flex-row items-center justify-between mb-3">
                    <View className="flex-row items-center flex-1">
                      {alert.seeker_avatar ? (
                        <Image
                          source={{ uri: alert.seeker_avatar }}
                          className="w-12 h-12 rounded-full bg-gray-200"
                        />
                      ) : (
                        <View className="w-12 h-12 rounded-full bg-red-100 items-center justify-center">
                          <Text className="text-red-600 font-pbold text-lg">
                            {(alert.seeker_name || "S").charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View className="ml-3 flex-1">
                        <Text className="font-pbold text-gray-900 text-base">
                          {alert.seeker_name || "Nirbhaya Member"}
                        </Text>
                        <Text className="text-xs font-pmedium text-gray-500">
                          {getEmergencyTypeLabel(alert.emergency_type)} •{" "}
                          {formatTimeAgo(alert.created_at)}
                        </Text>
                      </View>
                    </View>
                    <View className="bg-red-100 px-3 py-1 rounded-full">
                      <Text className="text-red-700 font-pbold text-xs">
                        {formatDistance(alert.distance_km)}
                      </Text>
                    </View>
                  </View>

                  {alert.message ? (
                    <View className="bg-red-50 rounded-xl p-3 mb-3">
                      <Text className="text-gray-800 font-pmedium text-sm">
                        "{alert.message}"
                      </Text>
                    </View>
                  ) : null}

                  <View className="flex-row items-center justify-between mb-3">
                    <View className="flex-row items-center">
                      <Ionicons name="people" size={14} color="#6B7280" />
                      <Text className="text-xs font-pmedium text-gray-500 ml-1">
                        {alert.responder_count || 0} helper(s) responding
                      </Text>
                    </View>
                    <Text className="text-xs font-pmedium text-gray-400">
                      {Number(alert.latitude).toFixed(4)},{" "}
                      {Number(alert.longitude).toFixed(4)}
                    </Text>
                  </View>

                  {/* Action Row */}
                  <View className="flex-row gap-x-2 mb-2">
                    <TouchableOpacity
                      onPress={() =>
                        handleResponderToggle(
                          alert,
                          myStatus === "en_route" ? "arrived" : "en_route"
                        )
                      }
                      className={`flex-1 py-2.5 rounded-xl flex-row items-center justify-center ${
                        myStatus === "arrived"
                          ? "bg-emerald-600"
                          : myStatus === "en_route"
                          ? "bg-amber-500"
                          : "bg-red-600"
                      }`}
                    >
                      <Ionicons
                        name={
                          myStatus === "arrived"
                            ? "checkmark-circle"
                            : "navigate"
                        }
                        size={16}
                        color="#FFFFFF"
                      />
                      <Text className="text-white font-pbold text-xs ml-1.5">
                        {myStatus === "arrived"
                          ? "Arrived"
                          : myStatus === "en_route"
                          ? "Mark Arrived"
                          : "I'm On My Way"}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() =>
                        openDirectionsInMaps(
                          alert.latitude,
                          alert.longitude,
                          `${alert.seeker_name} - SOS`
                        )
                      }
                      className="bg-violet-100 px-3.5 py-2.5 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons name="map" size={16} color="#6D28D9" />
                      <Text className="text-violet-700 font-psemibold text-xs ml-1">
                        Navigate
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View className="flex-row gap-x-2">
                    {alert.seeker_phone ? (
                      <TouchableOpacity
                        onPress={() =>
                          Linking.openURL(`tel:${alert.seeker_phone}`)
                        }
                        className="flex-1 bg-gray-100 py-2 rounded-xl flex-row items-center justify-center"
                      >
                        <Ionicons name="call-outline" size={14} color="#374151" />
                        <Text className="text-gray-700 font-psemibold text-xs ml-1">
                          Call Seeker
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() =>
                        router.push({
                          pathname: "/(tabs)/chat",
                          params: { id: alert.user_id, type: "friend" },
                        })
                      }
                      className="flex-1 bg-gray-100 py-2 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons
                        name="chatbubble-outline"
                        size={14}
                        color="#374151"
                      />
                      <Text className="text-gray-700 font-psemibold text-xs ml-1">
                        Message
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => Linking.openURL("tel:112")}
                      className="flex-1 bg-gray-100 py-2 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons
                        name="shield-outline"
                        size={14}
                        color="#DC2626"
                      />
                      <Text className="text-red-600 font-psemibold text-xs ml-1">
                        Call 112
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Responder Settings Card */}
        <View className="bg-white rounded-2xl p-4 mb-10 shadow-sm">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 mr-3">
              <Text className="font-pbold text-gray-800 text-base">
                Community Responder Alerts
              </Text>
              <Text className="text-xs font-pmedium text-gray-500">
                Receive instant alerts when verified members nearby trigger SOS
              </Text>
            </View>
            <Switch
              value={alertsEnabled}
              onValueChange={(val) =>
                updatePreferences({ enabled: val, radiusKm: alertRadiusKm })
              }
              trackColor={{ false: "#D1D5DB", true: "#C4B5FD" }}
              thumbColor={alertsEnabled ? "#7C3AED" : "#9CA3AF"}
            />
          </View>

          <Text className="text-xs font-psemibold text-gray-600 mb-2">
            Alert Notification Radius
          </Text>
          <View className="flex-row gap-x-2">
            {RADIUS_CHOICES.map((km) => {
              const selected = alertRadiusKm === km;
              return (
                <TouchableOpacity
                  key={km}
                  onPress={() =>
                    updatePreferences({ enabled: alertsEnabled, radiusKm: km })
                  }
                  className={`flex-1 py-2 rounded-xl items-center border ${
                    selected
                      ? "bg-violet-600 border-violet-600"
                      : "bg-gray-50 border-gray-200"
                  }`}
                >
                  <Text
                    className={`font-psemibold text-xs ${
                      selected ? "text-white" : "text-gray-700"
                    }`}
                  >
                    {km} km
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <SOSBroadcastModal
        visible={sosModalVisible}
        onClose={() => setSosModalVisible(false)}
        onTriggerSOS={activateSOS}
        isBroadcasting={isBroadcasting}
      />
    </SafeAreaView>
  );
};

export default SOSAlertsScreen;
