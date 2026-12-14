import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Share,
  Linking,
  RefreshControl,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useUserContext } from "../../context/userContextProvider";
import {
  getActiveTrips,
  startSharingMyLocation,
  startLocationSharing,
  updateLocationSharingStatus,
  getUserFromDb,
} from "../../lib/supabase";

import ActiveTripCard from "../../components/ActiveTripCard";
import QuickActionButton from "../../components/QuickActionButton";
import NearbySOSBanner from "../../components/NearbySOSBanner";
import WalkWithMeBanner from "../../components/WalkWithMeBanner";
import SOSBroadcastModal from "../../components/SOSBroadcastModal";
import SafeRideModal from "../../components/SafeRideModal";
import { useSOSContext } from "../../context/sosContextProvider";
import { useSafetyContext } from "../../context/safetyContextProvider";
import * as Location from "expo-location";

const Home = () => {
  const { user, isLoading, fetchUser } = useUserContext();
  const {
    myActiveAlert,
    myResponders,
    nearbyAlerts,
    isBroadcasting,
    activateSOS,
    deactivateSOS,
    refreshNearbyAlerts,
  } = useSOSContext();
  const {
    contacts,
    triggerFakeCall,
    startSirenAndStrobe,
    isRecordingEvidence,
    activeCheckin,
    activeRide,
    endSafeRide,
    shareActiveRideOnWhatsApp,
    isDuressActive,
    openStealthMode,
    sendWhatsAppToTrustedContact,
    shareLocationOnWhatsApp,
  } = useSafetyContext();
  const [activeTrips, setActiveTrips] = useState([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(true);
  const router = useRouter();
  const [isSharing, setIsSharing] = useState(false);
  const [locationInterval, setLocationInterval] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sosModalVisible, setSosModalVisible] = useState(false);
  const [safeRideModalVisible, setSafeRideModalVisible] = useState(false);

  useEffect(() => {
    // Check initial location sharing status and load trips
    const initializeScreen = async () => {
      try {
        // Get user data which includes sharing_location status
        const userData = await getUserFromDb();
        setIsSharing(userData.sharing_location || false);

        // If location was being shared, restart the sharing
        if (userData.sharing_location) {
          const stopSharingFn = await startSharingMyLocation();
          const subscription = startLocationSharing(
            userData.user_id,
            (location) => {
              console.log("Location updated:", location);
            }
          );

          setLocationInterval(() => {
            return async () => {
              subscription.unsubscribe();
              if (stopSharingFn) {
                await stopSharingFn();
              }
            };
          });
        }

        // Load trips
        await loadTrips();
      } catch (error) {
        console.log("Error initializing screen:", error);
        Alert.alert("Error", error.message || "Failed to initialize screen");
      }
    };

    initializeScreen();

    // Cleanup function
    return () => {
      if (locationInterval) {
        locationInterval();
      }
    };
  }, []);

  const loadTrips = async () => {
    try {
      setIsLoadingTrips(true);
      const tripsData = await getActiveTrips();

      if (!tripsData) {
        throw new Error("No trips data received");
      }

      setActiveTrips(tripsData);
    } catch (error) {
      console.log("Error loading trips:", error.message);
      Alert.alert("Error", error.message || "Failed to load trips data");
      setActiveTrips([]); // Set empty array as fallback
    } finally {
      setIsLoadingTrips(false);
    }
  };

  const handleLocationSharing = async () => {
    try {
      if (!user?.id) {
        throw new Error("You must be logged in to share location");
      }

      if (!isSharing) {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          throw new Error("Location permission denied");
        }

        const stopSharingFn = await startSharingMyLocation();
        const subscription = startLocationSharing(user.id, (location) => {
          console.log("Location updated:", location);
        });

        setLocationInterval(() => {
          return async () => {
            subscription.unsubscribe();
            if (stopSharingFn) {
              await stopSharingFn();
            }
          };
        });

        await updateLocationSharingStatus(true);
        setIsSharing(true);
        Alert.alert("Success", "Location sharing started");
      } else {
        if (locationInterval) {
          await locationInterval();
        }
        await updateLocationSharingStatus(false);
        setIsSharing(false);
        Alert.alert("Success", "Location sharing stopped");
      }
    } catch (error) {
      console.error("Location sharing error:", error);
      Alert.alert(
        "Error",
        error.message || "Failed to update location sharing"
      );
      setIsSharing(false);
    }
  };

  const handleShare = async () => {
    try {
      const shareUrl = `${process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN}/location?userId=${user?.id}`;
      await Share.share({
        message: `Track my location in real-time: ${shareUrl}`,
        url: shareUrl,
      });
    } catch (error) {
      console.log("Error sharing:", error);
      Alert.alert("Error", "Failed to share location link");
    }
  };

  const handleRequestSent = async (message) => {
    Alert.alert("Success", message);
    await loadTrips();
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchUser(), refreshNearbyAlerts()]);
    setRefreshing(false);
  }, [fetchUser, refreshNearbyAlerts]);

  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      {/* Header */}
      <View className="px-6 pt-2 pb-4 bg-white shadow-sm">
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-2xl font-pbold text-gray-800">
              Hello, {user?.name || "Guest"} 👋
            </Text>
            <Text className="text-gray-600 font-pmedium">
              Ready for your next adventure?
            </Text>
          </View>
          <View className="flex-row items-center gap-x-2">
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/sos-alerts")}
              className={`p-2 rounded-full relative ${
                nearbyAlerts.length > 0 || myActiveAlert
                  ? "bg-red-100"
                  : "bg-gray-100"
              }`}
              accessibilityLabel="Nearby SOS Alerts"
            >
              <Ionicons
                name={
                  nearbyAlerts.length > 0 || myActiveAlert
                    ? "notifications"
                    : "notifications-outline"
                }
                size={24}
                color={
                  nearbyAlerts.length > 0 || myActiveAlert
                    ? "#DC2626"
                    : "#4B5563"
                }
              />
              {nearbyAlerts.length > 0 ? (
                <View className="absolute -top-1 -right-1 bg-red-600 rounded-full min-w-[18px] h-[18px] items-center justify-center px-1">
                  <Text className="text-white text-[10px] font-pbold">
                    {nearbyAlerts.length}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleLocationSharing}
              className={`p-2 rounded-full ${
                isSharing ? "bg-violet-100" : "bg-gray-100"
              }`}
            >
              <Ionicons
                name={isSharing ? "location" : "location-outline"}
                size={24}
                color={isSharing ? "#6D28D9" : "#4B5563"}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#7C3AED"
            colors={["#7C3AED"]}
          />
        }
      >
        {/* Live Nearby / Active SOS Banner */}
        <NearbySOSBanner />

        {/* Live Walk-With-Me Countdown Banner */}
        <WalkWithMeBanner />

        {/* Active Safe Ride Shield Banner */}
        {activeRide ? (
          <View className="px-6 pt-3">
            <View className="bg-indigo-50 border border-indigo-200 p-4 rounded-2xl">
              <View className="flex-row items-center justify-between mb-2">
                <View className="flex-row items-center flex-1 mr-2">
                  <View className="bg-indigo-100 p-2 rounded-full">
                    <Ionicons name="car-sport" size={20} color="#4F46E5" />
                  </View>
                  <View className="ml-3 flex-1">
                    <Text className="font-pbold text-indigo-900 text-sm">
                      Safe Ride: {activeRide.rideType} ({activeRide.vehiclePlate})
                    </Text>
                    <Text className="text-indigo-700 font-pmedium text-xs" numberOfLines={1}>
                      {activeRide.destination
                        ? `To: ${activeRide.destination}`
                        : "Plate auto-attaches if SOS triggers"}
                    </Text>
                  </View>
                </View>
              </View>
              <View className="flex-row gap-x-2">
                <TouchableOpacity
                  onPress={() => shareActiveRideOnWhatsApp()}
                  style={{ backgroundColor: "#16A34A" }}
                  className="flex-1 py-2 rounded-xl flex-row items-center justify-center"
                >
                  <Ionicons name="logo-whatsapp" size={14} color="#FFFFFF" />
                  <Text className="text-white font-pbold text-xs ml-1">
                    WhatsApp Ride
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    endSafeRide();
                    Alert.alert("Ride Ended", "Glad you reached safely!");
                  }}
                  className="flex-1 bg-indigo-600 py-2 rounded-xl items-center"
                >
                  <Text className="text-white font-pbold text-xs">
                    Reached Safely
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}

        {/* Active Trips */}
        <View className="px-6 py-6">
          <View className="flex-row justify-between items-center mb-4">
            <Text className="text-xl font-pbold text-gray-800">
              Active Trips
            </Text>
            <TouchableOpacity
              className="flex-row items-center bg-violet-100 px-3 py-1.5 rounded-full"
              onPress={() => router.push("/trips")}
            >
              <Text className="text-violet-700 font-pmedium mr-1">
                View All
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#6D28D9" />
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mb-6 -mx-6 px-6 py-1"
          >
            {isLoadingTrips ? (
              <Text className="text-gray-500">Loading trips...</Text>
            ) : activeTrips.length > 0 ? (
              activeTrips
                .filter((trip) => trip.created_by !== user?.id)
                .slice(0, 5)
                .map((trip) => (
                  <View key={trip.id} className="mb-4">
                    <ActiveTripCard
                      id={trip.id}
                      name={trip.name}
                      posterName={trip.users.name}
                      posterAvatar={trip.users.avatar}
                      posterInterests={trip.desired_interests}
                      start_time={trip.start_time}
                      end_time={trip.end_time}
                      distance={trip.distance}
                      companions={trip.max_companions}
                      image={trip.image}
                      location={trip.location}
                      userLocation={user?.location}
                      age={trip.users.age}
                      createdBy={trip.created_by}
                      isFriend={user?.friends?.includes(trip.created_by)}
                      onRequestSent={handleRequestSent}
                    />
                  </View>
                ))
            ) : (
              <Text className="text-gray-500">No active trips found</Text>
            )}
          </ScrollView>

          {/* Quick Actions */}
          <View className="mb-6">
            <Text className="text-xl font-pbold text-gray-800 mb-4">
              Quick Actions
            </Text>
            <View className="flex-row justify-between w-full gap-x-3">
              <View className="flex-1">
                <QuickActionButton
                  icon="add-circle"
                  label="Create Trip"
                  onPress={() => router.push("/new-trip")}
                />
              </View>
              <View className="flex-1">
                <QuickActionButton
                  icon="search"
                  label="Find Trips"
                  onPress={() => router.push("/trips")}
                />
              </View>
              <View className="flex-1">
                <QuickActionButton
                  icon="map"
                  label="My Trips"
                  onPress={() => router.push("/my-trips")}
                />
              </View>
            </View>
          </View>

          {/* Safety Toolkit Shortcuts */}
          <View className="mb-6">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-xl font-pbold text-gray-800">
                Safety Toolkit
              </Text>
              <TouchableOpacity
                className="flex-row items-center bg-violet-100 px-3 py-1.5 rounded-full"
                onPress={() => router.push("/(tabs)/safety-hub")}
              >
                <Text className="text-violet-700 font-pmedium text-xs mr-1">
                  Open All
                </Text>
                <Ionicons name="chevron-forward" size={14} color="#6D28D9" />
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-x-2.5">
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/safety-hub")}
                className="flex-1 bg-white p-3 rounded-2xl items-center shadow-sm"
              >
                <View className="bg-amber-100 p-2.5 rounded-xl mb-1.5">
                  <Ionicons name="timer" size={20} color="#D97706" />
                </View>
                <Text className="font-psemibold text-gray-800 text-[11px] text-center">
                  {activeCheckin ? "Timer On" : "Walk Timer"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => triggerFakeCall({ callerName: "Mom", delaySeconds: 0 })}
                className="flex-1 bg-white p-3 rounded-2xl items-center shadow-sm"
              >
                <View className="bg-violet-100 p-2.5 rounded-xl mb-1.5">
                  <Ionicons name="call" size={20} color="#6D28D9" />
                </View>
                <Text className="font-psemibold text-gray-800 text-[11px] text-center">
                  Fake Call
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={startSirenAndStrobe}
                className="flex-1 bg-white p-3 rounded-2xl items-center shadow-sm"
              >
                <View className="bg-red-100 p-2.5 rounded-xl mb-1.5">
                  <Ionicons name="megaphone" size={20} color="#DC2626" />
                </View>
                <Text className="font-psemibold text-gray-800 text-[11px] text-center">
                  Siren
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push("/(tabs)/safety-map")}
                className="flex-1 bg-white p-3 rounded-2xl items-center shadow-sm"
              >
                <View className="bg-emerald-100 p-2.5 rounded-xl mb-1.5">
                  <Ionicons name="shield-checkmark" size={20} color="#059669" />
                </View>
                <Text className="font-psemibold text-gray-800 text-[11px] text-center">
                  Safe Map
                </Text>
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-x-2.5 mt-2.5">
              <TouchableOpacity
                onPress={() => setSafeRideModalVisible(true)}
                className="flex-1 bg-white p-3 rounded-2xl flex-row items-center justify-center shadow-sm"
              >
                <View className="bg-indigo-100 p-2 rounded-xl mr-2">
                  <Ionicons name="car-sport" size={18} color="#4F46E5" />
                </View>
                <View>
                  <Text className="font-pbold text-gray-800 text-xs">
                    Safe Ride
                  </Text>
                  <Text className="font-pmedium text-gray-500 text-[10px]">
                    Cab / Auto Plate
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={openStealthMode}
                className="flex-1 bg-white p-3 rounded-2xl flex-row items-center justify-center shadow-sm"
              >
                <View className="bg-gray-200 p-2 rounded-xl mr-2">
                  <Ionicons name="calculator" size={18} color="#1F2937" />
                </View>
                <View>
                  <Text className="font-pbold text-gray-800 text-xs">
                    Stealth Calc
                  </Text>
                  <Text className="font-pmedium text-gray-500 text-[10px]">
                    Disguise App
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Location Sharing Status */}
          <View className="mb-6">
            <Text className="text-xl font-pbold text-gray-800 mb-4">
              Location Sharing
            </Text>
            <View className="bg-white p-4 rounded-xl shadow-sm">
              <View className="flex-col">
                {/* Top Row with Icon and Toggle */}
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center flex-1 mr-3">
                    <View
                      className={`p-2 rounded-full ${
                        isSharing ? "bg-violet-100" : "bg-gray-100"
                      }`}
                    >
                      <Ionicons
                        name={isSharing ? "location" : "location-outline"}
                        size={24}
                        color={isSharing ? "#6D28D9" : "#4B5563"}
                      />
                    </View>
                    <View className="ml-3 flex-1">
                      <Text className="font-pbold text-gray-800">
                        {isSharing
                          ? "Currently Sharing"
                          : "Location Sharing Off"}
                      </Text>
                      <Text className="text-sm text-gray-500">
                        {isSharing
                          ? "Your location is visible to trip companions"
                          : "Enable to share your location"}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={handleLocationSharing}
                      className={`px-4 py-2 rounded-full ${
                        isSharing ? "bg-violet-100" : "bg-gray-100"
                      }`}
                    >
                      <Text
                        className={`font-pmedium ${
                          isSharing ? "text-violet-700" : "text-gray-600"
                        }`}
                      >
                        {isSharing ? "Stop" : "Start"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Sharable URL Section */}
                {isSharing && (
                  <View className="mt-2 pt-3 border-t border-gray-100">
                    <View className="flex-row items-center justify-between mb-1">
                      <Text className="text-sm text-gray-500 flex-1 mr-3">
                        Share this link to let others track your location:
                      </Text>
                      <TouchableOpacity
                        onPress={handleShare}
                        className="bg-violet-100 px-3 py-1.5 rounded-full flex-row items-center"
                      >
                        <Ionicons
                          name="share-outline"
                          size={16}
                          color="#6D28D9"
                        />
                        <Text className="text-violet-700 font-pmedium ml-1">
                          Share
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View className="bg-gray-50 p-3 rounded-lg mt-2">
                      <Text
                        className="text-sm text-violet-600 font-pmedium"
                        numberOfLines={1}
                      >
                        {`${process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN}/location?userId=${user?.id}`}
                      </Text>
                    </View>
                  </View>
                )}

                {/* Quick WhatsApp Location Sharing to Family (Father, Mother, Brother) */}
                <View className="mt-2 pt-3 border-t border-gray-100">
                  <View className="flex-row items-center justify-between mb-2">
                    <Text className="text-xs font-psemibold text-gray-700">
                      WhatsApp Live Location to Family
                    </Text>
                    <TouchableOpacity
                      onPress={() => router.push("/(tabs)/safety-hub")}
                    >
                      <Text className="text-xs font-psemibold text-violet-600">
                        Manage Contacts
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {contacts.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      className="mb-1"
                    >
                      <View className="flex-row gap-x-2">
                        {contacts.map((contact) => (
                          <TouchableOpacity
                            key={contact.id}
                            onPress={() =>
                              sendWhatsAppToTrustedContact({
                                contact,
                                isEmergency: false,
                              })
                            }
                            style={{
                              backgroundColor: "#DCFCE7",
                              borderColor: "#86EFAC",
                            }}
                            className="border px-3 py-2 rounded-xl flex-row items-center"
                          >
                            <Ionicons
                              name="logo-whatsapp"
                              size={15}
                              color="#15803D"
                            />
                            <Text
                              style={{ color: "#15803D" }}
                              className="font-psemibold text-xs ml-1.5"
                            >
                              {contact.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                        <TouchableOpacity
                          onPress={() =>
                            shareLocationOnWhatsApp({ isEmergency: false })
                          }
                          style={{ backgroundColor: "#16A34A" }}
                          className="px-3 py-2 rounded-xl flex-row items-center"
                        >
                          <Ionicons
                            name="logo-whatsapp"
                            size={15}
                            color="#FFFFFF"
                          />
                          <Text className="text-white font-pbold text-xs ml-1.5">
                            Group / More
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </ScrollView>
                  ) : (
                    <TouchableOpacity
                      onPress={() =>
                        shareLocationOnWhatsApp({ isEmergency: false })
                      }
                      style={{ backgroundColor: "#16A34A" }}
                      className="py-2.5 px-4 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
                      <Text className="text-white font-pbold text-xs ml-1.5">
                        Share My Live Location on WhatsApp
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* SOS Button Section */}
                <View className="mt-3 pt-3 border-t border-gray-100">
                  {myActiveAlert && !isDuressActive ? (
                    <View className="bg-red-50 border border-red-200 p-4 rounded-xl">
                      <View className="flex-row items-center justify-between mb-2">
                        <View className="flex-row items-center">
                          <Ionicons name="radio" size={20} color="#DC2626" />
                          <Text className="text-red-700 font-pbold ml-2 text-base">
                            SOS Alert Active
                          </Text>
                        </View>
                        <Text className="text-red-600 font-psemibold text-xs">
                          {myResponders.length} responding
                        </Text>
                      </View>
                      <Text className="text-xs text-red-600 font-pmedium mb-3">
                        Nearby verified Nirbhaya members can see your live
                        location and rush to help.
                        {isRecordingEvidence
                          ? " Auto audio evidence is recording."
                          : ""}
                      </Text>
                      <View className="flex-row gap-x-2">
                        <TouchableOpacity
                          onPress={() => router.push("/(tabs)/sos-alerts")}
                          className="flex-1 bg-red-600 py-2.5 rounded-xl items-center"
                        >
                          <Text className="text-white font-pbold text-xs">
                            View Responders
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() =>
                            Alert.alert(
                              "Mark Yourself Safe?",
                              "This ends your live SOS broadcast.",
                              [
                                { text: "Cancel", style: "cancel" },
                                {
                                  text: "I'm Safe",
                                  onPress: () => deactivateSOS("resolved"),
                                },
                              ]
                            )
                          }
                          className="flex-1 bg-emerald-600 py-2.5 rounded-xl items-center"
                        >
                          <Text className="text-white font-pbold text-xs">
                            I'm Safe
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <>
                      <TouchableOpacity
                        onPress={() => setSosModalVisible(true)}
                        className="bg-red-600 p-4 rounded-xl flex-row items-center justify-center"
                        accessibilityLabel="Emergency SOS button to alert nearby Nirbhaya users and call helpline"
                        accessibilityRole="button"
                      >
                        <Ionicons
                          name="alert-circle"
                          size={24}
                          color="#FFFFFF"
                        />
                        <Text className="text-white font-pbold ml-2 text-base">
                          SOS — Alert Nearby Users
                        </Text>
                      </TouchableOpacity>
                      <Text className="text-xs text-gray-500 text-center mt-2">
                        Broadcasts your live GPS to nearby Nirbhaya members for
                        immediate help
                      </Text>
                    </>
                  )}

                  {/* Quick Helpline & Nearby Radar Row */}
                  <View className="flex-row gap-x-2 mt-3">
                    <TouchableOpacity
                      onPress={() => {
                        Linking.openURL("tel:1091");
                      }}
                      className="flex-1 bg-red-50 py-2.5 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons name="call" size={14} color="#DC2626" />
                      <Text className="text-red-700 font-psemibold text-xs ml-1">
                        Helpline 1091
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        Linking.openURL("tel:112");
                      }}
                      className="flex-1 bg-gray-100 py-2.5 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons name="shield" size={14} color="#374151" />
                      <Text className="text-gray-700 font-psemibold text-xs ml-1">
                        Police 112
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => router.push("/(tabs)/sos-alerts")}
                      className="flex-1 bg-violet-100 py-2.5 rounded-xl flex-row items-center justify-center"
                    >
                      <Ionicons name="radio-outline" size={14} color="#6D28D9" />
                      <Text className="text-violet-700 font-psemibold text-xs ml-1">
                        Radar ({nearbyAlerts.length})
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>
          </View>

          <View className="h-20" />
        </View>
      </ScrollView>

      <SOSBroadcastModal
        visible={sosModalVisible}
        onClose={() => setSosModalVisible(false)}
        onTriggerSOS={activateSOS}
        isBroadcasting={isBroadcasting}
      />

      <SafeRideModal
        visible={safeRideModalVisible}
        onClose={() => setSafeRideModalVisible(false)}
      />
    </SafeAreaView>
  );
};

export default Home;
