import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import { useSOSContext } from "../../context/sosContextProvider";
import { useUserContext } from "../../context/userContextProvider";
import {
  SAFETY_PIN_CATEGORIES,
  createSafetyPin,
  findNearestSafeZone,
  getPinCategoryMeta,
  getSafetyPins,
  subscribeToSafetyPins,
  toggleSafetyPinUpvote,
} from "../../lib/safetyService";
import {
  calculateDistanceKm,
  formatDistance,
  openDirectionsInMaps,
} from "../../utils/locationUtils";

const DEFAULT_COORDS = { latitude: 28.6139, longitude: 77.209 };

const buildHeatmapHtml = ({ center, pins, sosAlerts }) => {
  const safeData = JSON.stringify({ center, pins, sosAlerts });
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: -apple-system, sans-serif; }
    .popup-title { font-weight: 700; font-size: 13px; color: #111827; margin-bottom: 2px; }
    .popup-sub { font-size: 11px; color: #4B5563; }
    .badge-safe { display: inline-block; background: #D1FAE5; color: #065F46; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; margin-bottom: 4px; }
    .badge-caution { display: inline-block; background: #FEE2E2; color: #991B1B; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; margin-bottom: 4px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const payload = ${safeData};
    const map = L.map('map', { zoomControl: true }).setView([payload.center.latitude, payload.center.longitude], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    // User's live GPS dot
    L.circleMarker([payload.center.latitude, payload.center.longitude], {
      radius: 8,
      fillColor: '#7C3AED',
      color: '#FFFFFF',
      weight: 3,
      fillOpacity: 1
    }).addTo(map).bindPopup('<div class="popup-title">You are here</div>');

    // Crowdsourced street safety heatmap rings + pins
    payload.pins.forEach((pin) => {
      const isSafe = pin.safety_type === 'safe';
      const heatColor = isSafe ? '#10B981' : '#EF4444';
      const heatRadius = 110 + Math.min(240, (pin.upvotes || 1) * 28);

      // Soft translucent heatmap halo
      L.circle([pin.latitude, pin.longitude], {
        radius: heatRadius,
        color: heatColor,
        weight: 1,
        opacity: 0.45,
        fillColor: heatColor,
        fillOpacity: isSafe ? 0.2 : 0.25
      }).addTo(map);

      // Crisp pin marker
      L.circleMarker([pin.latitude, pin.longitude], {
        radius: 7,
        fillColor: heatColor,
        color: '#FFFFFF',
        weight: 2,
        fillOpacity: 0.95
      }).addTo(map).bindPopup(
        '<span class="' + (isSafe ? 'badge-safe' : 'badge-caution') + '">' +
        (isSafe ? 'SAFE ZONE' : 'CAUTION') + '</span>' +
        '<div class="popup-title">' + (pin.title || '') + '</div>' +
        '<div class="popup-sub">' + (pin.description || '') + '</div>' +
        '<div class="popup-sub" style="margin-top:4px;">Confirmed by ' + (pin.upvotes || 1) + ' member(s)</div>'
      );
    });

    // Active nearby SOS rings
    payload.sosAlerts.forEach((sos) => {
      L.circle([sos.latitude, sos.longitude], {
        radius: 180,
        color: '#DC2626',
        weight: 2,
        fillColor: '#DC2626',
        fillOpacity: 0.35
      }).addTo(map).bindPopup(
        '<span class="badge-caution">ACTIVE SOS</span>' +
        '<div class="popup-title">' + (sos.seeker_name || 'Nirbhaya Member') + '</div>' +
        '<div class="popup-sub">' + (sos.message || 'Needs urgent help!') + '</div>'
      );
    });
  </script>
</body>
</html>`;
};

const SafetyMapScreen = () => {
  const router = useRouter();
  const { user } = useUserContext();
  const { nearbyAlerts, currentCoords } = useSOSContext();

  const [coords, setCoords] = useState(
    currentCoords || user?.location || DEFAULT_COORDS
  );
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all"); // "all" | "safe" | "caution"

  // Add Pin modal state
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [pinCategory, setPinCategory] = useState("safe_zone");
  const [pinTitle, setPinTitle] = useState("");
  const [pinDescription, setPinDescription] = useState("");
  const [submittingPin, setSubmittingPin] = useState(false);

  const loadPins = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getSafetyPins();
      setPins(data);
    } catch (error) {
      console.log("Safety pins load skipped:", error?.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const fetchLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const pos = await Location.getCurrentPositionAsync({});
          setCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
        }
      } catch (e) {
        // keep default/cached coordinates
      }
    };

    fetchLocation();
    loadPins();

    const sub = subscribeToSafetyPins(() => {
      loadPins();
    });
    return () => {
      sub?.unsubscribe?.();
    };
  }, [loadPins]);

  const enrichedPins = useMemo(() => {
    return pins
      .filter((p) => (filter === "all" ? true : p.safety_type === filter))
      .map((pin) => ({
        ...pin,
        distance_km: calculateDistanceKm(
          coords.latitude,
          coords.longitude,
          pin.latitude,
          pin.longitude
        ),
      }))
      .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
  }, [pins, filter, coords]);

  const nearestSafeZone = useMemo(
    () => findNearestSafeZone(coords, pins),
    [coords, pins]
  );

  const mapHtml = useMemo(
    () =>
      buildHeatmapHtml({
        center: coords,
        pins: enrichedPins,
        sosAlerts: nearbyAlerts,
      }),
    [coords, enrichedPins, nearbyAlerts]
  );

  const handleCreatePin = async () => {
    if (!pinTitle.trim()) {
      Alert.alert("Add a Title", "Please describe this location briefly.");
      return;
    }
    try {
      setSubmittingPin(true);
      await createSafetyPin({
        title: pinTitle,
        description: pinDescription,
        category: pinCategory,
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      setPinTitle("");
      setPinDescription("");
      setAddModalVisible(false);
      await loadPins();
      Alert.alert(
        "Pin Added",
        "Thank you for helping keep the Nirbhaya community informed!"
      );
    } catch (error) {
      Alert.alert(
        "Could Not Save Pin",
        error?.message || "Ensure the 002_safety_suite.sql migration is applied."
      );
    } finally {
      setSubmittingPin(false);
    }
  };

  const handleUpvote = async (pinId) => {
    try {
      const updated = await toggleSafetyPinUpvote(pinId);
      if (updated) {
        setPins((prev) =>
          prev.map((p) =>
            p.id === pinId ? { ...p, upvotes: updated.upvotes } : p
          )
        );
      }
    } catch (err) {
      Alert.alert("Error", err?.message || "Could not update confirmation.");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-gray-50">
      {/* Header */}
      <View className="px-6 pt-2 pb-3 bg-white shadow-sm flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 mr-2">
          <TouchableOpacity
            onPress={() => router.back()}
            className="bg-gray-100 p-2 rounded-xl mr-3"
          >
            <Ionicons name="chevron-back" size={22} color="#4a3b6b" />
          </TouchableOpacity>
          <View className="flex-1">
            <Text className="text-lg font-pbold text-gray-900">
              Street Safety Heatmap
            </Text>
            <Text className="text-xs font-pmedium text-gray-500">
              Crowdsourced safe zones & caution areas
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => setAddModalVisible(true)}
          className="bg-violet-600 px-3 py-2 rounded-xl flex-row items-center"
        >
          <Ionicons name="add-circle" size={16} color="#FFFFFF" />
          <Text className="text-white font-pbold text-xs ml-1">Drop Pin</Text>
        </TouchableOpacity>
      </View>

      {/* Filter Bar + Nearest Safe Zone CTA */}
      <View className="px-6 py-3 bg-white border-b border-gray-100">
        <View className="flex-row items-center justify-between">
          <View className="flex-row gap-x-2">
            {[
              { id: "all", label: "All" },
              { id: "safe", label: "Safe Zones" },
              { id: "caution", label: "Caution" },
            ].map((tab) => {
              const active = filter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-full ${
                    active ? "bg-violet-600" : "bg-gray-100"
                  }`}
                >
                  <Text
                    className={`text-xs font-psemibold ${
                      active ? "text-white" : "text-gray-700"
                    }`}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {nearestSafeZone ? (
            <TouchableOpacity
              onPress={() =>
                openDirectionsInMaps(
                  nearestSafeZone.latitude,
                  nearestSafeZone.longitude,
                  nearestSafeZone.title
                )
              }
              className="bg-emerald-100 px-3 py-1.5 rounded-full flex-row items-center"
            >
              <Ionicons name="navigate" size={13} color="#059669" />
              <Text className="text-emerald-700 font-pbold text-xs ml-1">
                Safe Spot ({formatDistance(nearestSafeZone.distance_km)})
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Interactive Leaflet Heatmap */}
      <View className="h-72 w-full bg-gray-200">
        <WebView
          originWhitelist={["*"]}
          source={{ html: mapHtml }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          style={{ flex: 1 }}
        />
      </View>

      {/* Nearby Crowdsourced Safety Pins List */}
      <ScrollView
        className="flex-1 px-6 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-base font-pbold text-gray-800">
            Community Safety Reports ({enrichedPins.length})
          </Text>
          <TouchableOpacity onPress={loadPins}>
            <Text className="text-violet-600 font-psemibold text-xs">
              Refresh
            </Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color="#7C3AED" className="my-6" />
        ) : enrichedPins.length === 0 ? (
          <View className="bg-white rounded-2xl p-6 items-center shadow-sm mb-8">
            <Ionicons name="location-outline" size={32} color="#9CA3AF" />
            <Text className="text-gray-800 font-pbold text-sm mt-2">
              No Pins Here Yet
            </Text>
            <Text className="text-gray-500 font-pmedium text-xs text-center mt-1">
              Tap "Drop Pin" to mark a 24/7 safe spot, police booth, or poorly
              lit street to help other women nearby.
            </Text>
          </View>
        ) : (
          enrichedPins.map((pin) => {
            const meta = getPinCategoryMeta(pin.category);
            const isSafe = pin.safety_type === "safe";
            return (
              <View
                key={pin.id}
                className="bg-white rounded-2xl p-4 mb-3 shadow-sm border border-gray-100"
              >
                <View className="flex-row items-start justify-between mb-2">
                  <View className="flex-row items-center flex-1 mr-2">
                    <View
                      className="w-10 h-10 rounded-xl items-center justify-center mr-3"
                      style={{
                        backgroundColor: isSafe ? "#D1FAE5" : "#FEE2E2",
                      }}
                    >
                      <Ionicons name={meta.icon} size={20} color={meta.color} />
                    </View>
                    <View className="flex-1">
                      <Text className="font-pbold text-gray-900 text-sm">
                        {pin.title}
                      </Text>
                      <Text className="text-xs font-pmedium text-gray-500">
                        {meta.label} • {formatDistance(pin.distance_km)}
                      </Text>
                    </View>
                  </View>

                  <View
                    className={`px-2.5 py-0.5 rounded-full ${
                      isSafe ? "bg-emerald-100" : "bg-red-100"
                    }`}
                  >
                    <Text
                      className={`text-[10px] font-pbold ${
                        isSafe ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {isSafe ? "SAFE" : "CAUTION"}
                    </Text>
                  </View>
                </View>

                {pin.description ? (
                  <Text className="text-xs font-pmedium text-gray-600 mb-3">
                    {pin.description}
                  </Text>
                ) : null}

                <View className="flex-row items-center justify-between pt-2 border-t border-gray-100">
                  <TouchableOpacity
                    onPress={() => handleUpvote(pin.id)}
                    className="flex-row items-center bg-gray-100 px-3 py-1.5 rounded-full"
                  >
                    <Ionicons
                      name="thumbs-up-outline"
                      size={13}
                      color="#4B5563"
                    />
                    <Text className="text-gray-700 font-psemibold text-xs ml-1.5">
                      Confirm ({pin.upvotes || 1})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() =>
                      openDirectionsInMaps(
                        pin.latitude,
                        pin.longitude,
                        pin.title
                      )
                    }
                    className="flex-row items-center bg-violet-100 px-3 py-1.5 rounded-full"
                  >
                    <Ionicons name="navigate" size={13} color="#6D28D9" />
                    <Text className="text-violet-700 font-psemibold text-xs ml-1">
                      Directions
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        <View className="h-12" />
      </ScrollView>

      {/* Drop New Safety Pin Modal */}
      <Modal
        visible={addModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setAddModalVisible(false)}
      >
        <View className="flex-1 bg-black/60 justify-end">
          <View className="bg-white rounded-t-3xl px-6 pt-5 pb-8 max-h-[85%]">
            <View className="flex-row items-center justify-between mb-4">
              <Text className="text-lg font-pbold text-gray-900">
                Pin Current Location
              </Text>
              <TouchableOpacity
                onPress={() => setAddModalVisible(false)}
                className="bg-gray-100 p-2 rounded-full"
              >
                <Ionicons name="close" size={18} color="#4B5563" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text className="text-xs font-psemibold text-gray-600 mb-2">
                Select Category
              </Text>
              <View className="flex-row flex-wrap gap-2 mb-4">
                {SAFETY_PIN_CATEGORIES.map((cat) => {
                  const selected = pinCategory === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      onPress={() => setPinCategory(cat.id)}
                      className={`flex-row items-center px-3 py-2 rounded-xl border ${
                        selected
                          ? cat.safetyType === "safe"
                            ? "bg-emerald-600 border-emerald-600"
                            : "bg-red-600 border-red-600"
                          : "bg-gray-50 border-gray-200"
                      }`}
                    >
                      <Ionicons
                        name={cat.icon}
                        size={14}
                        color={selected ? "#FFFFFF" : cat.color}
                      />
                      <Text
                        className={`text-xs font-psemibold ml-1.5 ${
                          selected ? "text-white" : "text-gray-700"
                        }`}
                      >
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text className="text-xs font-psemibold text-gray-600 mb-1.5">
                Location Name
              </Text>
              <TextInput
                value={pinTitle}
                onChangeText={setPinTitle}
                placeholder="e.g., 24/7 Apollo Pharmacy or Dark Alley near Bus Stop"
                placeholderTextColor="#9CA3AF"
                className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-800 font-pmedium mb-3"
              />

              <Text className="text-xs font-psemibold text-gray-600 mb-1.5">
                Helpful Details (optional)
              </Text>
              <TextInput
                value={pinDescription}
                onChangeText={setPinDescription}
                placeholder="e.g., Security guard on duty all night / streetlights broken"
                placeholderTextColor="#9CA3AF"
                multiline={true}
                numberOfLines={3}
                className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-800 font-pmedium mb-4"
              />

              <TouchableOpacity
                disabled={submittingPin}
                onPress={handleCreatePin}
                className="bg-violet-600 py-3.5 rounded-2xl items-center"
              >
                <Text className="text-white font-pbold text-sm">
                  {submittingPin
                    ? "Saving Pin..."
                    : "Publish Pin to Safety Heatmap"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default SafetyMapScreen;
