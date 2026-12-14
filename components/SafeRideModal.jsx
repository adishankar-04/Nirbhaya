import React, { useState } from "react";
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useSafetyContext } from "../context/safetyContextProvider";
import { RIDE_TYPES } from "../utils/rideShield";

const SafeRideModal = ({ visible, onClose }) => {
  const { startSafeRide, shareActiveRideOnWhatsApp, contacts } =
    useSafetyContext();

  const [rideType, setRideType] = useState("Auto");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [driverName, setDriverName] = useState("");
  const [destination, setDestination] = useState("");
  const [photoUri, setPhotoUri] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleCapturePlatePhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== "granted") {
        Alert.alert(
          "Camera Permission Needed",
          "Allow camera access to snap a photo of the vehicle number plate."
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.6,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch (err) {
      Alert.alert("Camera Error", err?.message || "Could not open camera.");
    }
  };

  const handleStartRide = async ({ shareWhatsApp = false, contact = null } = {}) => {
    if (!vehiclePlate.trim()) {
      Alert.alert(
        "Vehicle Number Required",
        "Enter the auto/cab license plate number (e.g. TS 09 AB 1234)."
      );
      return;
    }

    try {
      setSaving(true);
      const createdRide = await startSafeRide({
        vehiclePlate,
        rideType,
        driverName,
        destination,
        photoUri,
      });

      setVehiclePlate("");
      setDriverName("");
      setDestination("");
      setPhotoUri(null);
      onClose();

      if (shareWhatsApp || contact) {
        await shareActiveRideOnWhatsApp(contact, createdRide);
      } else {
        Alert.alert(
          "Safe Ride Shield Active",
          `${createdRide.rideType} (${createdRide.vehiclePlate}) is now logged. If you trigger SOS, your vehicle details are automatically sent to nearby helpers.`
        );
      }
    } catch (err) {
      Alert.alert("Error", err?.message || "Could not start Safe Ride Shield.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-black/60 justify-end">
        <View className="bg-white rounded-t-3xl px-6 pt-5 pb-8 max-h-[90%]">
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center">
              <View className="bg-indigo-100 p-2 rounded-full mr-3">
                <Ionicons name="car-sport" size={22} color="#4F46E5" />
              </View>
              <View>
                <Text className="text-lg font-pbold text-gray-900">
                  Safe Ride Shield
                </Text>
                <Text className="text-xs font-pmedium text-gray-500">
                  Log vehicle plate & share boarding GPS with family
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="bg-gray-100 p-2 rounded-full"
            >
              <Ionicons name="close" size={18} color="#4B5563" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Ride Type Chips */}
            <Text className="text-xs font-psemibold text-gray-600 mb-2">
              Ride Type
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {RIDE_TYPES.map((type) => {
                const selected = rideType === type;
                return (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setRideType(type)}
                    className={`px-3.5 py-1.5 rounded-full border ${
                      selected
                        ? "bg-violet-600 border-violet-600"
                        : "bg-gray-50 border-gray-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-psemibold ${
                        selected ? "text-white" : "text-gray-700"
                      }`}
                    >
                      {type}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Vehicle Plate Input */}
            <Text className="text-xs font-psemibold text-gray-600 mb-1.5">
              Vehicle Registration Number *
            </Text>
            <TextInput
              value={vehiclePlate}
              onChangeText={setVehiclePlate}
              placeholder="e.g. TS 09 AB 1234"
              placeholderTextColor="#9CA3AF"
              autoCapitalize="characters"
              className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-900 font-pbold text-base mb-3"
            />

            {/* Optional Plate Photo */}
            <TouchableOpacity
              onPress={handleCapturePlatePhoto}
              className="bg-violet-50 border border-violet-200 rounded-xl p-3 flex-row items-center justify-center mb-3"
            >
              <Ionicons name="camera" size={18} color="#6D28D9" />
              <Text className="text-violet-700 font-psemibold text-xs ml-2">
                {photoUri
                  ? "Retake Number Plate Photo"
                  : "Snap Photo of Number Plate (optional)"}
              </Text>
            </TouchableOpacity>

            {photoUri ? (
              <Image
                source={{ uri: photoUri }}
                className="w-full h-32 rounded-xl mb-3 bg-gray-100"
                resizeMode="cover"
              />
            ) : null}

            {/* Driver & Destination */}
            <Text className="text-xs font-psemibold text-gray-600 mb-1.5">
              Driver Name (optional)
            </Text>
            <TextInput
              value={driverName}
              onChangeText={setDriverName}
              placeholder="e.g. Ramesh"
              placeholderTextColor="#9CA3AF"
              className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-gray-800 font-pmedium mb-3"
            />

            <Text className="text-xs font-psemibold text-gray-600 mb-1.5">
              Destination (optional)
            </Text>
            <TextInput
              value={destination}
              onChangeText={setDestination}
              placeholder="e.g. Madhapur Hostel"
              placeholderTextColor="#9CA3AF"
              className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-gray-800 font-pmedium mb-4"
            />

            {/* Primary CTA: Start + WhatsApp Family */}
            <TouchableOpacity
              disabled={saving}
              onPress={() => handleStartRide({ shareWhatsApp: true })}
              style={{ backgroundColor: "#16A34A" }}
              className="py-3.5 rounded-2xl flex-row items-center justify-center mb-2.5"
            >
              <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
              <Text className="text-white font-pbold text-sm ml-2">
                {saving
                  ? "Starting..."
                  : "Start Ride Shield & WhatsApp Family"}
              </Text>
            </TouchableOpacity>

            {contacts.length > 0 ? (
              <View className="flex-row flex-wrap gap-2 mb-2.5">
                {contacts.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    disabled={saving}
                    onPress={() => handleStartRide({ contact: c })}
                    style={{
                      backgroundColor: "#DCFCE7",
                      borderColor: "#86EFAC",
                    }}
                    className="border px-3 py-2 rounded-xl flex-row items-center"
                  >
                    <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                    <Text
                      style={{ color: "#15803D" }}
                      className="font-psemibold text-xs ml-1.5"
                    >
                      Send → {c.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <TouchableOpacity
              disabled={saving}
              onPress={() => handleStartRide({ shareWhatsApp: false })}
              className="bg-violet-600 py-3 rounded-2xl items-center"
            >
              <Text className="text-white font-pbold text-sm">
                Start Ride Shield Only
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default SafeRideModal;
