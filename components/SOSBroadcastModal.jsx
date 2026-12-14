import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SOS_EMERGENCY_TYPES } from "../lib/sosService";
import { useSafetyContext } from "../context/safetyContextProvider";

const RADIUS_OPTIONS = [1, 2, 5];

const SOSBroadcastModal = ({
  visible,
  onClose,
  onTriggerSOS,
  isBroadcasting = false,
}) => {
  const [emergencyType, setEmergencyType] = useState("general");
  const [radiusKm, setRadiusKm] = useState(5);
  const [message, setMessage] = useState("");
  const {
    contacts,
    autoRecordOnSOS,
    sendSMSToTrustedContacts,
    sendWhatsAppToTrustedContact,
    shareLocationOnWhatsApp,
    startSirenAndStrobe,
  } = useSafetyContext();

  const handleBroadcast = async ({
    alsoCallNumber = null,
    alsoSendSMS = false,
    alsoWhatsAppContact = null,
    alsoWhatsAppFamily = false,
  } = {}) => {
    try {
      const result = await onTriggerSOS({
        emergencyType,
        message,
        radiusKm,
      });

      const savedMessage = message;
      setMessage("");
      onClose();

      const coords = result?.alert
        ? {
            latitude: result.alert.latitude,
            longitude: result.alert.longitude,
          }
        : null;

      if (alsoWhatsAppContact) {
        await sendWhatsAppToTrustedContact({
          contact: alsoWhatsAppContact,
          emergencyType,
          message: savedMessage,
          isEmergency: true,
          coords,
        });
      } else if (alsoWhatsAppFamily) {
        await shareLocationOnWhatsApp({
          emergencyType,
          message: savedMessage,
          isEmergency: true,
          coords,
        });
      }

      if (alsoSendSMS && contacts.length > 0) {
        await sendSMSToTrustedContacts({
          emergencyType,
          message: savedMessage,
          coords,
        });
      }

      if (alsoCallNumber) {
        Linking.openURL(`tel:${alsoCallNumber}`);
      } else if (
        !alsoSendSMS &&
        !alsoWhatsAppContact &&
        !alsoWhatsAppFamily
      ) {
        const notified = result?.pushSummary?.notified;
        Alert.alert(
          "SOS Broadcast Active",
          notified > 0
            ? `Alert sent to ${notified} nearby Nirbhaya member(s) within ${radiusKm} km.${
                autoRecordOnSOS ? " Audio evidence recording started." : ""
              }`
            : `Your live SOS alert is active for Nirbhaya members within ${radiusKm} km.${
                autoRecordOnSOS ? " Audio evidence recording started." : ""
              } Tap "I'm Safe" once you are out of danger.`
        );
      }
    } catch (error) {
      Alert.alert(
        "Could Not Send SOS",
        error?.message ||
          "Failed to broadcast SOS alert. You can still call emergency helplines directly."
      );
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
          {/* Header */}
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center">
              <View className="bg-red-100 p-2 rounded-full mr-3">
                <Ionicons name="warning" size={24} color="#DC2626" />
              </View>
              <View>
                <Text className="text-xl font-pbold text-gray-900">
                  Emergency SOS
                </Text>
                <Text className="text-xs font-pmedium text-gray-500">
                  Instantly alert nearby verified Nirbhaya users
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="bg-gray-100 p-2 rounded-full"
              accessibilityLabel="Close SOS modal"
            >
              <Ionicons name="close" size={20} color="#4B5563" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Primary 1-tap instant SOS trigger */}
            <TouchableOpacity
              disabled={isBroadcasting}
              onPress={() => handleBroadcast()}
              className="bg-red-600 p-4 rounded-2xl flex-row items-center justify-center mb-3 shadow-sm"
              accessibilityRole="button"
              accessibilityLabel="Broadcast SOS to nearby users"
            >
              {isBroadcasting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="radio" size={22} color="#FFFFFF" />
                  <Text className="text-white font-pbold text-base ml-2">
                    ALERT NEARBY USERS NOW ({radiusKm} km)
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              disabled={isBroadcasting}
              onPress={() => handleBroadcast({ alsoCallNumber: "1091" })}
              className="bg-red-50 border border-red-200 p-3.5 rounded-2xl flex-row items-center justify-center mb-2.5"
              accessibilityRole="button"
            >
              <Ionicons name="call" size={18} color="#DC2626" />
              <Text className="text-red-700 font-psemibold text-sm ml-2">
                Alert Nearby + Call Women Helpline (1091)
              </Text>
            </TouchableOpacity>

            {/* WhatsApp Family Live Location Broadcast */}
            <TouchableOpacity
              disabled={isBroadcasting}
              onPress={() => handleBroadcast({ alsoWhatsAppFamily: true })}
              style={{ backgroundColor: "#16A34A" }}
              className="p-3.5 rounded-2xl flex-row items-center justify-center mb-2.5"
              accessibilityRole="button"
            >
              <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
              <Text className="text-white font-pbold text-sm ml-2">
                Alert Nearby + WhatsApp Live Location
              </Text>
            </TouchableOpacity>

            {/* Quick 1-Tap WhatsApp Chips for Saved Family Contacts (Father, Mother, Brother) */}
            {contacts.length > 0 ? (
              <View className="flex-row flex-wrap gap-2 mb-2.5">
                {contacts.map((contact) => (
                  <TouchableOpacity
                    key={contact.id}
                    disabled={isBroadcasting}
                    onPress={() =>
                      handleBroadcast({ alsoWhatsAppContact: contact })
                    }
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
                      SOS → {contact.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {contacts.length > 0 ? (
              <TouchableOpacity
                disabled={isBroadcasting}
                onPress={() => handleBroadcast({ alsoSendSMS: true })}
                className="bg-violet-50 border border-violet-200 p-3.5 rounded-2xl flex-row items-center justify-center mb-5"
                accessibilityRole="button"
              >
                <Ionicons name="chatbox-ellipses" size={18} color="#6D28D9" />
                <Text className="text-violet-700 font-psemibold text-sm ml-2">
                  Alert Nearby + SMS Trusted Contacts ({contacts.length})
                </Text>
              </TouchableOpacity>
            ) : (
              <View className="mb-2" />
            )}

            {/* Optional quick situation selector */}
            <Text className="text-sm font-psemibold text-gray-800 mb-2">
              Situation (optional)
            </Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {SOS_EMERGENCY_TYPES.map((item) => {
                const selected = emergencyType === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => setEmergencyType(item.id)}
                    className={`flex-row items-center px-3 py-2 rounded-xl border ${
                      selected
                        ? "bg-red-600 border-red-600"
                        : "bg-gray-50 border-gray-200"
                    }`}
                  >
                    <Ionicons
                      name={item.icon}
                      size={15}
                      color={selected ? "#FFFFFF" : "#4B5563"}
                    />
                    <Text
                      className={`ml-1.5 text-xs font-psemibold ${
                        selected ? "text-white" : "text-gray-700"
                      }`}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Alert Radius */}
            <Text className="text-sm font-psemibold text-gray-800 mb-2">
              Notify Nirbhaya Members Within
            </Text>
            <View className="flex-row gap-x-2 mb-4">
              {RADIUS_OPTIONS.map((km) => {
                const selected = radiusKm === km;
                return (
                  <TouchableOpacity
                    key={km}
                    onPress={() => setRadiusKm(km)}
                    className={`flex-1 py-2.5 rounded-xl items-center border ${
                      selected
                        ? "bg-violet-600 border-violet-600"
                        : "bg-gray-50 border-gray-200"
                    }`}
                  >
                    <Text
                      className={`font-psemibold text-sm ${
                        selected ? "text-white" : "text-gray-700"
                      }`}
                    >
                      {km} km
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Quick Landmark / Note */}
            <Text className="text-sm font-psemibold text-gray-800 mb-2">
              Quick Note / Landmark (optional)
            </Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="e.g., Outside metro gate 2, wearing blue jacket"
              placeholderTextColor="#9CA3AF"
              maxLength={140}
              className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-800 font-pmedium mb-4"
            />

            {/* Direct Emergency Dial & Siren Shortcuts */}
            <View className="flex-row gap-x-2 pt-3 border-t border-gray-100">
              <TouchableOpacity
                onPress={() => Linking.openURL("tel:112")}
                className="flex-1 bg-gray-100 py-3 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="shield-checkmark" size={16} color="#1F2937" />
                <Text className="text-gray-800 font-psemibold text-xs ml-1.5">
                  Police (112)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  startSirenAndStrobe();
                }}
                className="flex-1 bg-red-100 py-3 rounded-xl flex-row items-center justify-center"
              >
                <Ionicons name="megaphone" size={16} color="#DC2626" />
                <Text className="text-red-700 font-psemibold text-xs ml-1.5">
                  Siren & Strobe
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default SOSBroadcastModal;
