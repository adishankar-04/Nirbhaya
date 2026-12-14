import React, { useState } from "react";
import {
  Alert,
  Linking,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafetyContext } from "../context/safetyContextProvider";

const RELATIONSHIP_PRESETS = [
  "Mother",
  "Father",
  "Brother",
  "Sister",
  "Partner",
  "Friend",
];

const EmergencyContactsCard = () => {
  const {
    contacts,
    addContact,
    removeContact,
    sendSMSToTrustedContacts,
    sendWhatsAppToTrustedContact,
    shareLocationOnWhatsApp,
  } = useSafetyContext();

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("Mother");
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!name.trim() || !phone.trim()) {
      Alert.alert("Missing Info", "Please enter both contact name and phone.");
      return;
    }
    try {
      setSaving(true);
      await addContact({ name, phone, relationship });
      setName("");
      setPhone("");
      setRelationship("Mother");
      setShowAddForm(false);
    } catch (error) {
      Alert.alert("Could Not Add", error?.message || "Failed to save contact.");
    } finally {
      setSaving(false);
    }
  };

  const handleSendSMS = async () => {
    const res = await sendSMSToTrustedContacts({
      emergencyType: "general",
      message: "Sharing my live emergency location via Nirbhaya",
    });
    if (!res.sent) {
      Alert.alert("SMS Fallback", res.reason || "Could not open SMS composer.");
    }
  };

  const handleWhatsAppContact = async (contact) => {
    const res = await sendWhatsAppToTrustedContact({
      contact,
      isEmergency: true,
      emergencyType: "general",
      message: "Please check my live location right now.",
    });
    if (!res.sent) {
      Alert.alert(
        "WhatsApp Unavailable",
        res.reason || "Could not open WhatsApp for this contact."
      );
    }
  };

  const handleWhatsAppGroup = async () => {
    const res = await shareLocationOnWhatsApp({
      isEmergency: true,
      emergencyType: "general",
      message: "Please check my live location right now.",
    });
    if (!res.sent) {
      Alert.alert(
        "WhatsApp Unavailable",
        res.reason || "Could not open WhatsApp."
      );
    }
  };

  return (
    <View className="bg-white rounded-2xl p-4 shadow-sm">
      <View className="flex-row items-center justify-between mb-3">
        <View className="flex-1 mr-2">
          <Text className="font-pbold text-gray-900 text-base">
            Trusted Emergency Contacts ({contacts.length}/5)
          </Text>
          <Text className="text-xs font-pmedium text-gray-500">
            Save Father, Mother, Brother & friends for 1-tap WhatsApp or SMS GPS
          </Text>
        </View>
        {contacts.length < 5 ? (
          <TouchableOpacity
            onPress={() => setShowAddForm((v) => !v)}
            className="bg-violet-100 px-3 py-1.5 rounded-full flex-row items-center"
          >
            <Ionicons
              name={showAddForm ? "close" : "add"}
              size={16}
              color="#6D28D9"
            />
            <Text className="text-violet-700 font-psemibold text-xs ml-1">
              {showAddForm ? "Cancel" : "Add"}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {showAddForm ? (
        <View className="bg-gray-50 p-3 rounded-xl mb-3 border border-gray-200">
          <Text className="text-xs font-psemibold text-gray-600 mb-2">
            Relationship
          </Text>
          <View className="flex-row flex-wrap gap-1.5 mb-2.5">
            {RELATIONSHIP_PRESETS.map((rel) => {
              const selected = relationship === rel;
              return (
                <TouchableOpacity
                  key={rel}
                  onPress={() => {
                    setRelationship(rel);
                    if (!name.trim() || RELATIONSHIP_PRESETS.includes(name)) {
                      setName(rel);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-full border ${
                    selected
                      ? "bg-violet-600 border-violet-600"
                      : "bg-white border-gray-200"
                  }`}
                >
                  <Text
                    className={`text-xs font-psemibold ${
                      selected ? "text-white" : "text-gray-700"
                    }`}
                  >
                    {rel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Contact name (e.g., Father, Mother, Brother)"
            placeholderTextColor="#9CA3AF"
            className="bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 font-pmedium mb-2"
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="WhatsApp / Phone (e.g., +91 9876543210)"
            placeholderTextColor="#9CA3AF"
            keyboardType="phone-pad"
            className="bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-gray-800 font-pmedium mb-3"
          />
          <TouchableOpacity
            disabled={saving}
            onPress={handleAdd}
            className="bg-violet-600 py-2.5 rounded-xl items-center"
          >
            <Text className="text-white font-pbold text-sm">
              {saving ? "Saving..." : "Save Trusted Contact"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {contacts.length === 0 ? (
        <Text className="text-xs font-pmedium text-gray-400 text-center py-3">
          No emergency contacts yet. Add Father, Mother, or Brother for 1-tap
          WhatsApp live location & SMS fallback.
        </Text>
      ) : (
        contacts.map((contact) => (
          <View
            key={contact.id}
            className="flex-row items-center justify-between py-2.5 border-t border-gray-100"
          >
            <View className="flex-1 mr-2">
              <View className="flex-row items-center">
                <Text className="font-psemibold text-gray-900 text-sm">
                  {contact.name}
                </Text>
                {contact.relationship ? (
                  <View className="bg-violet-50 px-2 py-0.5 rounded-full ml-2">
                    <Text className="text-violet-700 font-psemibold text-[10px]">
                      {contact.relationship}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text className="text-xs font-pmedium text-gray-500 mt-0.5">
                {contact.phone}
              </Text>
            </View>
            <View className="flex-row items-center gap-x-2">
              <TouchableOpacity
                onPress={() => handleWhatsAppContact(contact)}
                style={{ backgroundColor: "#DCFCE7" }}
                className="p-2 rounded-xl"
                accessibilityLabel={`Share WhatsApp location with ${contact.name}`}
              >
                <Ionicons name="logo-whatsapp" size={17} color="#16A34A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Linking.openURL(`tel:${contact.phone}`)}
                className="bg-violet-100 p-2 rounded-xl"
                accessibilityLabel={`Call ${contact.name}`}
              >
                <Ionicons name="call" size={16} color="#6D28D9" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  Alert.alert(
                    "Remove Contact?",
                    `Remove ${contact.name} from emergency contacts?`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Remove",
                        style: "destructive",
                        onPress: () => removeContact(contact.id),
                      },
                    ]
                  )
                }
                className="bg-red-50 p-2 rounded-xl"
                accessibilityLabel={`Remove ${contact.name}`}
              >
                <Ionicons name="trash-outline" size={16} color="#DC2626" />
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}

      {/* Bulk WhatsApp Family / Group & SMS Fallback Buttons */}
      <TouchableOpacity
        onPress={handleWhatsAppGroup}
        style={{ backgroundColor: "#16A34A" }}
        className="mt-3 py-3 rounded-xl flex-row items-center justify-center"
      >
        <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
        <Text className="text-white font-pbold text-xs ml-1.5">
          Share Live Location on WhatsApp (Family / Group)
        </Text>
      </TouchableOpacity>

      {contacts.length > 0 ? (
        <TouchableOpacity
          onPress={handleSendSMS}
          className="mt-2 bg-red-50 border border-red-200 py-3 rounded-xl flex-row items-center justify-center"
        >
          <Ionicons name="chatbox-ellipses" size={16} color="#DC2626" />
          <Text className="text-red-700 font-pbold text-xs ml-1.5">
            Send Emergency SMS + GPS Pin to All ({contacts.length})
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export default EmergencyContactsCard;
