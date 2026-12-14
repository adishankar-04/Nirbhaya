import { Linking, Platform } from "react-native";
import { getEmergencyTypeLabel } from "../lib/sosService";

let SMS = null;
try {
  SMS = require("expo-sms");
} catch (error) {
  SMS = null;
}

/**
 * Formats an emergency SMS payload with a clickable Google Maps pin
 * that works even on weak cellular connections.
 */
export const buildEmergencySMSBody = ({
  userName = "A Nirbhaya user",
  latitude,
  longitude,
  emergencyType = "general",
  message = "",
}) => {
  const situation = getEmergencyTypeLabel(emergencyType);
  const hasCoords =
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  const locationLine = hasCoords
    ? `Live Location: https://maps.google.com/?q=${Number(latitude).toFixed(
        6
      )},${Number(longitude).toFixed(6)}`
    : "Location unavailable — please call me immediately.";

  const noteLine = message?.trim() ? `\nNote: "${message.trim()}"` : "";

  return `EMERGENCY SOS from ${userName} (${situation})!\nI need urgent help.${noteLine}\n${locationLine}\nSent via Nirbhaya`;
};

/**
 * Opens the native SMS composer pre-addressed to all saved emergency contacts
 * with the live GPS link. Falls back to `sms:` deep link if `expo-sms` is absent.
 */
export const sendEmergencySMSToContacts = async ({
  contacts = [],
  userName,
  latitude,
  longitude,
  emergencyType = "general",
  message = "",
}) => {
  const recipients = (contacts || [])
    .map((c) => (typeof c === "string" ? c : c?.phone))
    .map((p) => (p ? String(p).replace(/[^\d+]/g, "") : ""))
    .filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, reason: "No trusted emergency contacts configured" };
  }

  const body = buildEmergencySMSBody({
    userName,
    latitude,
    longitude,
    emergencyType,
    message,
  });

  try {
    if (SMS?.isAvailableAsync) {
      const available = await SMS.isAvailableAsync();
      if (available) {
        const result = await SMS.sendSMSAsync(recipients, body);
        return {
          sent: result.result === "sent" || result.result === "unknown",
          result: result.result,
          recipientCount: recipients.length,
        };
      }
    }
  } catch (error) {
    console.log("expo-sms fallback to Linking:", error?.message);
  }

  // Universal fallback via `sms:` URI scheme
  const separator = Platform.OS === "ios" ? "&" : "?";
  const recipientStr = recipients.join(",");
  const smsUrl = `sms:${recipientStr}${separator}body=${encodeURIComponent(
    body
  )}`;

  try {
    await Linking.openURL(smsUrl);
    return { sent: true, fallback: true, recipientCount: recipients.length };
  } catch (error) {
    return { sent: false, reason: error?.message || "Could not open SMS app" };
  }
};
