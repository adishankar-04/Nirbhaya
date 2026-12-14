jest.mock(
  "@react-native-async-storage/async-storage",
  () => require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("../lib/supabase", () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
    rpc: jest.fn(),
    channel: jest.fn(),
    storage: { from: jest.fn() },
    functions: { invoke: jest.fn() },
  },
}));

import { generateSirenWavBase64 } from "../utils/emergencySiren";
import { generateRingtoneWavBase64 } from "../utils/fakeRingtone";
import {
  SHAKE_SENSITIVITY_PRESETS,
  createShakeTracker,
} from "../utils/shakeDetector";
import { buildEmergencySMSBody } from "../utils/smsFallback";
import {
  buildWhatsAppLocationMessage,
  normalizeWhatsAppPhone,
} from "../utils/whatsappShare";
import { shouldTriggerLowBatteryAlert } from "../utils/batteryMonitor";
import {
  buildRideSOSNote,
  buildSafeRideWhatsAppMessage,
  normalizeVehiclePlate,
} from "../utils/rideShield";
import { findNearestSafeZone } from "../lib/safetyService";
import { formatCountdown } from "../components/WalkWithMeBanner";

describe("Nirbhaya 6-Feature Safety Suite", () => {
  test("generates a valid RIFF/WAVE base64 siren payload", () => {
    const b64 = generateSirenWavBase64({ sampleRate: 8000, durationSec: 0.2 });
    const bytes = Buffer.from(b64, "base64");
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
    expect(bytes.toString("ascii", 12, 16)).toBe("fmt ");
    expect(bytes.toString("ascii", 36, 40)).toBe("data");
    expect(bytes.length).toBeGreaterThan(44);
  });

  test("generates a valid RIFF/WAVE base64 fake ringtone payload", () => {
    const b64 = generateRingtoneWavBase64({ sampleRate: 8000, durationSec: 0.4 });
    const bytes = Buffer.from(b64, "base64");
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.toString("ascii", 8, 12)).toBe("WAVE");
    expect(bytes.length).toBeGreaterThan(44);
  });

  test("shake detector triggers reliably on realistic Android shakes and respects cooldown", () => {
    const progressCalls = [];
    const tracker = createShakeTracker({
      thresholdG: 1.75,
      deltaThresholdG: 0.75,
      jerkThresholdG: 1.15,
      requiredShakes: 3,
      minGapMs: 140,
      windowMs: 2500,
      cooldownMs: 8000,
      onProgress: (count) => progressCalls.push(count),
    });

    // Normal resting phone (~1.0g gravity) must not trigger
    expect(tracker.pushSample({ x: 0.05, y: 0.98, z: 0.1 }, 1000)).toBe(false);
    expect(tracker.pushSample({ x: 0.1, y: 1.02, z: 0.05 }, 1200)).toBe(false);

    // 3 realistic firm hand shakes (~1.8g spikes spaced 200ms apart)
    expect(tracker.pushSample({ x: 1.5, y: 1.1, z: 0.4 }, 2000)).toBe(false);
    // Bounce within 140ms ignored
    expect(tracker.pushSample({ x: 1.6, y: 1.1, z: 0.4 }, 2060)).toBe(false);
    expect(tracker.pushSample({ x: -1.4, y: 1.2, z: 0.3 }, 2250)).toBe(false);
    expect(tracker.pushSample({ x: 1.6, y: 1.1, z: 0.2 }, 2500)).toBe(true);
    expect(progressCalls).toEqual([1, 2, 3]);

    // Cooldown prevents duplicate SOS alerts
    expect(tracker.pushSample({ x: 2.5, y: 0, z: 0 }, 3000)).toBe(false);
    expect(tracker.pushSample({ x: -2.5, y: 0, z: 0 }, 3300)).toBe(false);
    expect(tracker.pushSample({ x: 2.5, y: 0, z: 0 }, 3600)).toBe(false);
  });

  test("ultra shake sensitivity triggers after just 2 light wrist flicks", () => {
    const ultra = createShakeTracker(SHAKE_SENSITIVITY_PRESETS.ultra);
    expect(ultra.pushSample({ x: 0.05, y: 1.0, z: 0.02 }, 1000)).toBe(false);
    expect(ultra.pushSample({ x: 0.75, y: 1.0, z: 0.1 }, 1200)).toBe(false);
    expect(ultra.pushSample({ x: -0.75, y: 1.0, z: 0.1 }, 1400)).toBe(true);
  });

  test("builds an emergency SMS with clickable Google Maps link", () => {
    const sms = buildEmergencySMSBody({
      userName: "Ananya",
      latitude: 28.6315,
      longitude: 77.2167,
      emergencyType: "followed",
      message: "Near Metro Gate 2",
    });

    expect(sms).toContain("EMERGENCY SOS from Ananya");
    expect(sms).toContain("Being Followed");
    expect(sms).toContain("Near Metro Gate 2");
    expect(sms).toContain("https://maps.google.com/?q=28.631500,77.216700");
  });

  test("finds the nearest verified safe zone and ignores caution pins", () => {
    const userCoords = { latitude: 28.6315, longitude: 77.2167 };
    const pins = [
      {
        id: "caution-1",
        title: "Dark Alley",
        safety_type: "caution",
        latitude: 28.6316,
        longitude: 77.2168,
      },
      {
        id: "safe-far",
        title: "Far Police Booth",
        safety_type: "safe",
        latitude: 28.6129,
        longitude: 77.2295,
      },
      {
        id: "safe-near",
        title: "24/7 Pharmacy",
        safety_type: "safe",
        latitude: 28.633,
        longitude: 77.2175,
      },
    ];

    const nearest = findNearestSafeZone(userCoords, pins);
    expect(nearest?.id).toBe("safe-near");
    expect(nearest?.distance_km).toBeLessThan(0.5);
  });

  test("formats Walk-With-Me countdown timer strings properly", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(3661)).toBe("1:01:01");
  });

  test("normalizes Indian and international phone numbers for WhatsApp", () => {
    expect(normalizeWhatsAppPhone("9876543210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("09876543210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("+91 98765-43210")).toBe("919876543210");
    expect(normalizeWhatsAppPhone("+1 (415) 555-0199")).toBe("14155550199");
    expect(normalizeWhatsAppPhone("")).toBe("");
  });

  test("builds WhatsApp emergency and safe-travel location messages with Maps pin", () => {
    const sosMsg = buildWhatsAppLocationMessage({
      userName: "Lakshmi",
      latitude: 17.385,
      longitude: 78.4867,
      emergencyType: "unsafe_transport",
      message: "Auto rickshaw near metro",
      isEmergency: true,
    });
    expect(sosMsg).toContain("EMERGENCY SOS from Lakshmi");
    expect(sosMsg).toContain("Unsafe Ride");
    expect(sosMsg).toContain("Auto rickshaw near metro");
    expect(sosMsg).toContain("https://maps.google.com/?q=17.385000,78.486700");

    const normalMsg = buildWhatsAppLocationMessage({
      userName: "Lakshmi",
      latitude: 17.385,
      longitude: 78.4867,
      isEmergency: false,
    });
    expect(normalMsg).toContain("Live Location Shared by Lakshmi");
    expect(normalMsg).toContain("https://maps.google.com/?q=17.385000,78.486700");
  });

  test("triggers low-battery last-gasp alert only at <= 8% when unplugged", () => {
    expect(
      shouldTriggerLowBatteryAlert({ level: 0.07, isCharging: false })
    ).toBe(true);
    expect(
      shouldTriggerLowBatteryAlert({ level: 0.08, isCharging: false })
    ).toBe(true);
    expect(
      shouldTriggerLowBatteryAlert({ level: 0.07, isCharging: true })
    ).toBe(false);
    expect(
      shouldTriggerLowBatteryAlert({
        level: 0.06,
        isCharging: false,
        alreadyTriggered: true,
      })
    ).toBe(false);
    expect(
      shouldTriggerLowBatteryAlert({ level: 0.25, isCharging: false })
    ).toBe(false);
  });

  test("formats Safe Ride Shield vehicle plates, SOS notes, and WhatsApp cards", () => {
    expect(normalizeVehiclePlate("  ts 09   ab 1234 ")).toBe("TS 09 AB 1234");

    const note = buildRideSOSNote({
      rideType: "Auto",
      vehiclePlate: "TS 09 AB 1234",
      driverName: "Ramesh",
      destination: "Madhapur",
    });
    expect(note).toBe("Auto [TS 09 AB 1234] • Driver: Ramesh • To: Madhapur");

    const wa = buildSafeRideWhatsAppMessage({
      userName: "Lakshmi",
      vehiclePlate: "ts 09 ab 1234",
      rideType: "Uber",
      driverName: "Kiran",
      destination: "Hostel Gate",
      latitude: 17.44,
      longitude: 78.38,
    });
    expect(wa).toContain("Safe Ride Shield — Lakshmi");
    expect(wa).toContain("Uber (TS 09 AB 1234)");
    expect(wa).toContain("https://maps.google.com/?q=17.440000,78.380000");
  });
});
