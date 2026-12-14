import { Linking } from "react-native";
import { getEmergencyTypeLabel } from "../lib/sosService";

/**
 * Normalizes a phone number into digits-only international format for WhatsApp.
 * - Strips spaces, dashes, brackets, and leading "+".
 * - Automatically prefixes defaultCountryCode ("91" for India) for 10-digit local numbers
 *   or 11-digit numbers starting with "0".
 */
export const normalizeWhatsAppPhone = (rawPhone, defaultCountryCode = "91") => {
  if (!rawPhone) return "";
  const cleaned = String(rawPhone).trim();
  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");

  if (!digits) return "";
  if (hasPlus) return digits;

  // 10-digit Indian mobile number (e.g., 9876543210 -> 919876543210)
  if (digits.length === 10) {
    return `${defaultCountryCode}${digits}`;
  }

  // 11-digit local number with leading 0 (e.g., 09876543210 -> 919876543210)
  if (digits.length === 11 && digits.startsWith("0")) {
    return `${defaultCountryCode}${digits.slice(1)}`;
  }

  return digits;
};

/**
 * Builds a clear WhatsApp location message (both for active SOS emergencies
 * and everyday safe-travel location check-ins with Mother, Father, Brother, etc.).
 */
export const buildWhatsAppLocationMessage = ({
  userName = "Nirbhaya User",
  latitude,
  longitude,
  emergencyType = null,
  message = "",
  isEmergency = true,
  liveTrackUrl = null,
}) => {
  const hasCoords =
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  const mapsLink = hasCoords
    ? `https://maps.google.com/?q=${Number(latitude).toFixed(6)},${Number(
        longitude
      ).toFixed(6)}`
    : null;

  const lines = [];

  if (isEmergency) {
    const situation = emergencyType
      ? getEmergencyTypeLabel(emergencyType)
      : "Urgent Help Needed";
    lines.push(`🚨 *EMERGENCY SOS from ${userName}*`);
    lines.push(`Situation: *${situation}*`);
    lines.push("I need immediate help. Please check my live location!");
  } else {
    lines.push(`📍 *Live Location Shared by ${userName}*`);
    lines.push("Sharing my current location with you via Nirbhaya.");
  }

  if (message?.trim()) {
    lines.push(`Note: "${message.trim()}"`);
  }

  if (mapsLink) {
    lines.push(`Google Maps Pin: ${mapsLink}`);
  } else {
    lines.push("GPS location unavailable right now — please call me.");
  }

  if (liveTrackUrl) {
    lines.push(`Live Tracker: ${liveTrackUrl}`);
  }

  lines.push("— Sent via Nirbhaya Safety App");
  return lines.join("\n");
};

/**
 * Opens WhatsApp directly to a specific emergency contact (e.g., Mother, Father, Brother)
 * with the live GPS message pre-filled.
 */
export const sendWhatsAppLocationToContact = async ({
  contact,
  userName,
  latitude,
  longitude,
  emergencyType = null,
  message = "",
  isEmergency = true,
  liveTrackUrl = null,
}) => {
  const rawPhone = typeof contact === "string" ? contact : contact?.phone;
  const phone = normalizeWhatsAppPhone(rawPhone);

  if (!phone) {
    return { sent: false, reason: "Invalid phone number for WhatsApp" };
  }

  const text = buildWhatsAppLocationMessage({
    userName,
    latitude,
    longitude,
    emergencyType,
    message,
    isEmergency,
    liveTrackUrl,
  });

  const encoded = encodeURIComponent(text);
  const nativeUrl = `whatsapp://send?phone=${phone}&text=${encoded}`;
  const webFallbackUrl = `https://wa.me/${phone}?text=${encoded}`;

  try {
    const canOpenNative = await Linking.canOpenURL(nativeUrl);
    await Linking.openURL(canOpenNative ? nativeUrl : webFallbackUrl);
    return { sent: true, phone };
  } catch (error) {
    try {
      await Linking.openURL(webFallbackUrl);
      return { sent: true, phone, fallback: true };
    } catch (fallbackErr) {
      return {
        sent: false,
        reason:
          fallbackErr?.message ||
          "WhatsApp is not installed or could not be opened.",
      };
    }
  }
};

/**
 * Opens WhatsApp's contact/group picker with the live location message pre-filled
 * so the user can share to Father, Mother, Brother, or a Family Group in one tap.
 */
export const shareWhatsAppLocationToFamily = async ({
  userName,
  latitude,
  longitude,
  emergencyType = null,
  message = "",
  isEmergency = true,
  liveTrackUrl = null,
}) => {
  const text = buildWhatsAppLocationMessage({
    userName,
    latitude,
    longitude,
    emergencyType,
    message,
    isEmergency,
    liveTrackUrl,
  });

  const encoded = encodeURIComponent(text);
  const nativeUrl = `whatsapp://send?text=${encoded}`;
  const webFallbackUrl = `https://wa.me/?text=${encoded}`;

  try {
    const canOpenNative = await Linking.canOpenURL(nativeUrl);
    await Linking.openURL(canOpenNative ? nativeUrl : webFallbackUrl);
    return { sent: true };
  } catch (error) {
    try {
      await Linking.openURL(webFallbackUrl);
      return { sent: true, fallback: true };
    } catch (fallbackErr) {
      return {
        sent: false,
        reason:
          fallbackErr?.message ||
          "WhatsApp is not installed or could not be opened.",
      };
    }
  }
};
