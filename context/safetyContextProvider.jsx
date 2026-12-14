import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Alert, Vibration } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { useUserContext } from "./userContextProvider";
import { useSOSContext } from "./sosContextProvider";
import {
  addEmergencyContact,
  completeSafeRide,
  completeSafetyCheckin,
  createSafeRide,
  createSafetyCheckin,
  deleteEmergencyContact,
  getEmergencyContacts,
  getEvidenceClips,
  uploadEvidenceClip,
} from "../lib/safetyService";
import {
  startEvidenceRecording,
  stopEvidenceRecording,
} from "../utils/evidenceRecorder";
import {
  startEmergencySiren,
  stopEmergencySiren,
} from "../utils/emergencySiren";
import { sendEmergencySMSToContacts } from "../utils/smsFallback";
import {
  sendWhatsAppLocationToContact,
  shareWhatsAppLocationToFamily,
} from "../utils/whatsappShare";
import { startBatteryWatcher } from "../utils/batteryMonitor";
import {
  buildRideSOSNote,
  buildSafeRideWhatsAppMessage,
  normalizeVehiclePlate,
} from "../utils/rideShield";
import { Linking } from "react-native";
import {
  isShakeSensorAvailableAsync,
  startShakeListener,
} from "../utils/shakeDetector";

const SAFETY_PREFS_KEY = "nirbhaya_safety_prefs_v1";

const SafetyContext = createContext(undefined);

export const useSafetyContext = () => {
  const ctx = useContext(SafetyContext);
  if (ctx === undefined) {
    throw new Error("useSafetyContext must be used within a SafetyProvider");
  }
  return ctx;
};

export const SafetyProvider = ({ children }) => {
  const { user } = useUserContext();
  const { myActiveAlert, currentCoords, activateSOS } = useSOSContext();

  // Feature 1: Discreet SOS (Shake-to-SOS + Fake Incoming Call)
  const [shakeSOSEnabled, setShakeSOSEnabled] = useState(false);
  const [shakeSensitivity, setShakeSensitivityState] = useState("high");
  const [shakeProgress, setShakeProgress] = useState(0);
  const [liveAccelG, setLiveAccelG] = useState(null);
  const [shakeSensorAvailable, setShakeSensorAvailable] = useState(true);
  const [fakeCallVisible, setFakeCallVisible] = useState(false);
  const [fakeCallConfig, setFakeCallConfig] = useState({
    callerName: "Mom",
    callerNumber: "+91 98490 21456",
    callerLabel: "Mobile • India",
  });
  const fakeCallTimeoutRef = useRef(null);
  const shakeResetTimeoutRef = useRef(null);

  // Feature 2: Auto-Evidence Audio Recording
  const [autoRecordOnSOS, setAutoRecordOnSOS] = useState(true);
  const [isRecordingEvidence, setIsRecordingEvidence] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [evidenceClips, setEvidenceClips] = useState([]);
  const recordingTimerRef = useRef(null);
  const prevSOSIdRef = useRef(null);

  // Feature 3: Trusted Emergency Contacts & SMS Fallback
  const [contacts, setContacts] = useState([]);

  // Feature 4: Walk-With-Me Safety Check-In Timer
  const [activeCheckin, setActiveCheckin] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const checkinWarnedRef = useRef(false);
  const checkinEscalatingRef = useRef(false);

  // Feature 6: Loud Emergency Siren & Flashlight Strobe
  const [sirenActive, setSirenActive] = useState(false);

  // Unique Feature A: Duress PIN ("Fake Cancel" Covert SOS Mode)
  const [safetyPin, setSafetyPinState] = useState("1234");
  const [duressPin, setDuressPinState] = useState("9999");
  const [isDuressActive, setIsDuressActive] = useState(false);

  // Unique Feature B: Safe Ride Shield (Cab / Auto Plate Capture)
  const [activeRide, setActiveRide] = useState(null);

  // Unique Feature C: Low-Battery Last-Gasp Auto-Alert
  const [lowBatteryAlertEnabled, setLowBatteryAlertEnabled] = useState(true);
  const [batteryInfo, setBatteryInfo] = useState({
    percent: null,
    isCharging: false,
  });

  // Unique Feature D: Stealth Calculator Disguise Mode
  const [stealthModeVisible, setStealthModeVisible] = useState(false);

  // Persist safety toggles
  const savePrefs = useCallback(async (patch) => {
    try {
      const existingRaw = await AsyncStorage.getItem(SAFETY_PREFS_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      await AsyncStorage.setItem(
        SAFETY_PREFS_KEY,
        JSON.stringify({ ...existing, ...patch })
      );
    } catch (e) {
      // ignore storage failure
    }
  }, []);

  // Load saved preferences, trusted contacts, and evidence clips on login
  useEffect(() => {
    if (!user?.id) {
      setContacts([]);
      setEvidenceClips([]);
      return;
    }

    let mounted = true;
    const bootstrap = async () => {
      try {
        const raw = await AsyncStorage.getItem(SAFETY_PREFS_KEY);
        if (raw && mounted) {
          const prefs = JSON.parse(raw);
          if (typeof prefs.shakeSOSEnabled === "boolean") {
            setShakeSOSEnabled(prefs.shakeSOSEnabled);
          }
          if (
            prefs.shakeSensitivity === "normal" ||
            prefs.shakeSensitivity === "high" ||
            prefs.shakeSensitivity === "ultra"
          ) {
            setShakeSensitivityState(prefs.shakeSensitivity);
          }
          if (typeof prefs.autoRecordOnSOS === "boolean") {
            setAutoRecordOnSOS(prefs.autoRecordOnSOS);
          }
          if (typeof prefs.safetyPin === "string" && prefs.safetyPin.length >= 4) {
            setSafetyPinState(prefs.safetyPin);
          }
          if (typeof prefs.duressPin === "string" && prefs.duressPin.length >= 4) {
            setDuressPinState(prefs.duressPin);
          }
          if (typeof prefs.lowBatteryAlertEnabled === "boolean") {
            setLowBatteryAlertEnabled(prefs.lowBatteryAlertEnabled);
          }
        }
      } catch (e) {
        // ignore
      }

      const [loadedContacts, loadedClips] = await Promise.all([
        getEmergencyContacts(),
        getEvidenceClips(),
      ]);
      if (mounted) {
        setContacts(loadedContacts);
        setEvidenceClips(loadedClips);
      }
    };

    bootstrap();
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  // ============================================================================
  // Feature 2: Audio Evidence Capture Lifecycle
  // ============================================================================
  const stopRecordingTimer = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  const startEvidenceCapture = useCallback(async () => {
    if (isRecordingEvidence) return { started: true };
    const result = await startEvidenceRecording();
    if (result.started) {
      setIsRecordingEvidence(true);
      setRecordingSeconds(0);
      stopRecordingTimer();
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((sec) => sec + 1);
      }, 1000);
    }
    return result;
  }, [isRecordingEvidence, stopRecordingTimer]);

  const stopAndSaveEvidence = useCallback(
    async (alertId = myActiveAlert?.id || null) => {
      stopRecordingTimer();
      const recorded = await stopEvidenceRecording();
      setIsRecordingEvidence(false);
      setRecordingSeconds(0);

      if (!recorded?.uri) return null;

      try {
        const clip = await uploadEvidenceClip({
          uri: recorded.uri,
          alertId,
          durationSeconds: recorded.durationSeconds,
          latitude: currentCoords?.latitude ?? null,
          longitude: currentCoords?.longitude ?? null,
        });
        setEvidenceClips((prev) => [clip, ...prev]);
        return clip;
      } catch (err) {
        console.log("Evidence clip save failed:", err?.message);
        return null;
      }
    },
    [myActiveAlert?.id, currentCoords, stopRecordingTimer]
  );

  // Automatically record audio evidence when SOS starts, and save when SOS ends
  useEffect(() => {
    const activeId = myActiveAlert?.id || null;
    const previousId = prevSOSIdRef.current;

    if (activeId && !previousId) {
      prevSOSIdRef.current = activeId;
      if (autoRecordOnSOS) {
        startEvidenceCapture();
      }
    } else if (!activeId && previousId) {
      prevSOSIdRef.current = null;
      if (isRecordingEvidence) {
        stopAndSaveEvidence(previousId);
      }
    }
  }, [
    myActiveAlert?.id,
    autoRecordOnSOS,
    isRecordingEvidence,
    startEvidenceCapture,
    stopAndSaveEvidence,
  ]);

  useEffect(() => stopRecordingTimer, [stopRecordingTimer]);

  // ============================================================================
  // Feature 3: Trusted Emergency Contacts & SMS Fallback
  // ============================================================================
  const addContact = useCallback(
    async (contactData) => {
      if (contacts.length >= 5) {
        throw new Error("You can save up to 5 trusted emergency contacts.");
      }
      const created = await addEmergencyContact(contactData);
      setContacts((prev) => [...prev, created]);
      return created;
    },
    [contacts.length]
  );

  const removeContact = useCallback(async (contactId) => {
    await deleteEmergencyContact(contactId);
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
  }, []);

  const getBestCoordsForSharing = useCallback(
    async (explicitCoords = null) => {
      if (explicitCoords?.latitude && explicitCoords?.longitude) {
        return explicitCoords;
      }
      if (currentCoords?.latitude && currentCoords?.longitude) {
        return currentCoords;
      }
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const last = await Location.getLastKnownPositionAsync({}).catch(
            () => null
          );
          if (last?.coords?.latitude && last?.coords?.longitude) {
            return {
              latitude: last.coords.latitude,
              longitude: last.coords.longitude,
            };
          }
          const pos = await Promise.race([
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            }),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("timeout")), 3500)
            ),
          ]).catch(() => null);
          if (pos?.coords?.latitude && pos?.coords?.longitude) {
            return {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            };
          }
        }
      } catch (e) {
        // fall through to saved user location
      }
      return user?.location || null;
    },
    [currentCoords, user?.location]
  );

  const sendSMSToTrustedContacts = useCallback(
    async ({ emergencyType = "general", message = "", coords = null } = {}) => {
      const targetCoords = await getBestCoordsForSharing(coords);
      return sendEmergencySMSToContacts({
        contacts,
        userName: user?.name || "Nirbhaya Member",
        latitude: targetCoords?.latitude,
        longitude: targetCoords?.longitude,
        emergencyType,
        message,
      });
    },
    [contacts, getBestCoordsForSharing, user?.name]
  );

  const sendWhatsAppToTrustedContact = useCallback(
    async ({
      contact,
      emergencyType = null,
      message = "",
      isEmergency = true,
      coords = null,
    } = {}) => {
      const targetCoords = await getBestCoordsForSharing(coords);
      const liveTrackUrl =
        process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN && user?.id
          ? `${process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN}/location?userId=${user.id}`
          : null;

      return sendWhatsAppLocationToContact({
        contact,
        userName: user?.name || "Nirbhaya Member",
        latitude: targetCoords?.latitude,
        longitude: targetCoords?.longitude,
        emergencyType,
        message,
        isEmergency,
        liveTrackUrl,
      });
    },
    [getBestCoordsForSharing, user?.id, user?.name]
  );

  const shareLocationOnWhatsApp = useCallback(
    async ({
      emergencyType = null,
      message = "",
      isEmergency = true,
      coords = null,
    } = {}) => {
      const targetCoords = await getBestCoordsForSharing(coords);
      const liveTrackUrl =
        process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN && user?.id
          ? `${process.env.EXPO_PUBLIC_WEBPAGE_DOMAIN}/location?userId=${user.id}`
          : null;

      return shareWhatsAppLocationToFamily({
        userName: user?.name || "Nirbhaya Member",
        latitude: targetCoords?.latitude,
        longitude: targetCoords?.longitude,
        emergencyType,
        message,
        isEmergency,
        liveTrackUrl,
      });
    },
    [getBestCoordsForSharing, user?.id, user?.name]
  );

  // ============================================================================
  // Feature 1: Silent / Discreet SOS (Shake-to-SOS + Fake Incoming Call)
  // ============================================================================
  const triggerSilentSOS = useCallback(
    async (sourceLabel = "Silent Discreet SOS Trigger") => {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(
          () => {}
        );
        const rideTag = buildRideSOSNote(activeRide);
        const fullMessage = rideTag ? `${sourceLabel} • ${rideTag}` : sourceLabel;
        const result = await activateSOS({
          emergencyType: activeRide ? "unsafe_transport" : "general",
          message: fullMessage,
          radiusKm: 5,
        });
        if (autoRecordOnSOS && !isRecordingEvidence) {
          startEvidenceCapture();
        }
        return result;
      } catch (err) {
        console.log("Silent SOS failed:", err?.message);
        throw err;
      }
    },
    [
      activeRide,
      activateSOS,
      autoRecordOnSOS,
      isRecordingEvidence,
      startEvidenceCapture,
    ]
  );

  // ============================================================================
  // Unique Feature A: Duress PIN ("Fake Cancel" Mode)
  // ============================================================================
  const updateSecurityPins = useCallback(
    async ({ nextSafetyPin, nextDuressPin }) => {
      const sPin = (nextSafetyPin || "").trim();
      const dPin = (nextDuressPin || "").trim();
      if (sPin.length < 4 || dPin.length < 4) {
        throw new Error("Both Safety PIN and Duress PIN must be at least 4 digits.");
      }
      if (sPin === dPin) {
        throw new Error("Safety PIN and Duress PIN must be different.");
      }
      setSafetyPinState(sPin);
      setDuressPinState(dPin);
      await savePrefs({ safetyPin: sPin, duressPin: dPin });
    },
    [savePrefs]
  );

  const triggerDuressMode = useCallback(
    async (reason = "DURESS CODE ENTERED — Forced to cancel alarm! Send urgent help discreetly.") => {
      setIsDuressActive(true);
      try {
        const rideTag = buildRideSOSNote(activeRide);
        const message = rideTag ? `${reason} • ${rideTag}` : reason;
        await activateSOS({
          emergencyType: "general",
          message,
          radiusKm: 5,
        });
        if (!isRecordingEvidence) {
          startEvidenceCapture();
        }
      } catch (err) {
        console.log("Duress SOS dispatch note:", err?.message);
      }
    },
    [activeRide, activateSOS, isRecordingEvidence, startEvidenceCapture]
  );

  const exitDuressMode = useCallback(
    (enteredPin = "") => {
      if (safetyPin && enteredPin.trim() !== safetyPin) {
        return { ok: false, error: "Enter your normal Safety PIN to exit Duress Mode." };
      }
      setIsDuressActive(false);
      return { ok: true };
    },
    [safetyPin]
  );

  // ============================================================================
  // Unique Feature B: Safe Ride Shield (Cab / Auto Plate Capture)
  // ============================================================================
  const startSafeRide = useCallback(
    async ({ vehiclePlate, rideType = "Auto", driverName = "", destination = "", photoUri = null }) => {
      const cleanPlate = normalizeVehiclePlate(vehiclePlate);
      if (!cleanPlate) {
        throw new Error("Please enter the vehicle registration number.");
      }
      const coords = await getBestCoordsForSharing();
      const record = await createSafeRide({
        vehiclePlate: cleanPlate,
        rideType,
        driverName,
        destination,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      });

      const rideObj = {
        id: record.id,
        vehiclePlate: cleanPlate,
        rideType,
        driverName: driverName?.trim() || "",
        destination: destination?.trim() || "",
        photoUri,
        startedAt: record.started_at || new Date().toISOString(),
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      };
      setActiveRide(rideObj);
      return rideObj;
    },
    [getBestCoordsForSharing]
  );

  const endSafeRide = useCallback(async () => {
    if (!activeRide) return;
    const id = activeRide.id;
    setActiveRide(null);
    await completeSafeRide(id, "completed");
  }, [activeRide]);

  const shareActiveRideOnWhatsApp = useCallback(
    async (contact = null, rideOverride = null) => {
      const ride = rideOverride || activeRide;
      if (!ride) return { sent: false, reason: "No active ride" };
      const coords = await getBestCoordsForSharing();
      const text = buildSafeRideWhatsAppMessage({
        userName: user?.name || "Nirbhaya Member",
        vehiclePlate: ride.vehiclePlate,
        rideType: ride.rideType,
        driverName: ride.driverName,
        destination: ride.destination,
        latitude: coords?.latitude ?? ride.latitude,
        longitude: coords?.longitude ?? ride.longitude,
      });
      const encoded = encodeURIComponent(text);

      let url = `whatsapp://send?text=${encoded}`;
      let fallback = `https://wa.me/?text=${encoded}`;
      if (contact?.phone) {
        const { normalizeWhatsAppPhone } = require("../utils/whatsappShare");
        const phone = normalizeWhatsAppPhone(contact.phone);
        if (phone) {
          url = `whatsapp://send?phone=${phone}&text=${encoded}`;
          fallback = `https://wa.me/${phone}?text=${encoded}`;
        }
      }

      try {
        const supported = await Linking.canOpenURL(url);
        await Linking.openURL(supported ? url : fallback);
        return { sent: true };
      } catch (err) {
        await Linking.openURL(fallback).catch(() => {});
        return { sent: true, fallback: true };
      }
    },
    [activeRide, getBestCoordsForSharing, user?.name]
  );

  // ============================================================================
  // Unique Feature C: Low-Battery Last-Gasp Auto-Alert
  // ============================================================================
  const toggleLowBatteryAlert = useCallback(
    async (enabled) => {
      setLowBatteryAlertEnabled(enabled);
      await savePrefs({ lowBatteryAlertEnabled: enabled });
    },
    [savePrefs]
  );

  useEffect(() => {
    if (!lowBatteryAlertEnabled || !user?.id) return;

    const unsubscribe = startBatteryWatcher({
      thresholdPercent: 8,
      onBatteryUpdate: (info) => {
        setBatteryInfo(info);
      },
      onLowBattery: async (percent) => {
        const isProtectedSession = Boolean(
          activeCheckin || activeRide || myActiveAlert
        );
        if (!isProtectedSession) return;

        const rideTag = buildRideSOSNote(activeRide);
        const note = `LOW BATTERY LAST-GASP (${percent}%) — Phone about to shut off!${
          rideTag ? ` • ${rideTag}` : ""
        }`;

        try {
          await activateSOS({
            emergencyType: "general",
            message: note,
            radiusKm: 5,
          });
          Alert.alert(
            `Low Battery (${percent}%) — Last Location Sent`,
            "Nirbhaya pinned your final GPS location for nearby helpers before your phone dies. Share on WhatsApp to family too?",
            [
              { text: "Dismiss", style: "cancel" },
              {
                text: "WhatsApp Family",
                onPress: () =>
                  shareLocationOnWhatsApp({
                    isEmergency: true,
                    emergencyType: "general",
                    message: note,
                  }),
              },
            ]
          );
        } catch (err) {
          console.log("Low-battery last-gasp note:", err?.message);
        }
      },
    });

    return unsubscribe;
  }, [
    lowBatteryAlertEnabled,
    user?.id,
    activeCheckin,
    activeRide,
    myActiveAlert,
    activateSOS,
    shareLocationOnWhatsApp,
  ]);

  // ============================================================================
  // Unique Feature D: Stealth Calculator Disguise Mode
  // ============================================================================
  const openStealthMode = useCallback(() => setStealthModeVisible(true), []);
  const closeStealthMode = useCallback(() => setStealthModeVisible(false), []);

  const toggleShakeSOS = useCallback(
    async (enabled) => {
      if (enabled) {
        const available = await isShakeSensorAvailableAsync();
        setShakeSensorAvailable(available);
        if (!available) {
          Alert.alert(
            "Sensor Unavailable",
            "Accelerometer is not available on this device."
          );
          return;
        }
      }
      setShakeSOSEnabled(enabled);
      setShakeProgress(0);
      await savePrefs({ shakeSOSEnabled: enabled });
    },
    [savePrefs]
  );

  const setShakeSensitivity = useCallback(
    async (level) => {
      const next =
        level === "ultra" ? "ultra" : level === "normal" ? "normal" : "high";
      setShakeSensitivityState(next);
      await savePrefs({ shakeSensitivity: next });
    },
    [savePrefs]
  );

  const toggleAutoRecordOnSOS = useCallback(
    async (enabled) => {
      setAutoRecordOnSOS(enabled);
      await savePrefs({ autoRecordOnSOS: enabled });
    },
    [savePrefs]
  );

  useEffect(() => {
    if (!shakeSOSEnabled || !user?.id) {
      setShakeProgress(0);
      setLiveAccelG(null);
      return;
    }

    const unsubscribe = startShakeListener(
      async () => {
        setShakeProgress(0);
        Vibration.vibrate([0, 140, 80, 140]);

        if (myActiveAlert) {
          Alert.alert(
            "SOS Already Active",
            "Your live Nirbhaya SOS broadcast is already running."
          );
          return;
        }

        try {
          await triggerSilentSOS("Silent Shake-to-SOS triggered");
          Alert.alert(
            "Silent SOS Activated",
            "Shake detected! Nearby Nirbhaya members have been alerted with your live GPS."
          );
        } catch (err) {
          Alert.alert(
            "Shake SOS Could Not Send",
            err?.message ||
              "Please ensure location permission is granted for Nirbhaya."
          );
        }
      },
      {
        sensitivity: shakeSensitivity,
        onSample: (mag) => {
          setLiveAccelG(mag);
        },
        onProgress: (count) => {
          setShakeProgress(count);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {}
          );
          if (shakeResetTimeoutRef.current) {
            clearTimeout(shakeResetTimeoutRef.current);
          }
          shakeResetTimeoutRef.current = setTimeout(() => {
            setShakeProgress(0);
          }, 3200);
        },
      }
    );

    return () => {
      unsubscribe();
      if (shakeResetTimeoutRef.current) {
        clearTimeout(shakeResetTimeoutRef.current);
      }
    };
  }, [
    shakeSOSEnabled,
    shakeSensitivity,
    user?.id,
    myActiveAlert,
    triggerSilentSOS,
  ]);

  const triggerFakeCall = useCallback(
    ({
      callerName = "Mom",
      callerNumber = "",
      callerLabel = "Mobile • India",
      delaySeconds = 0,
    } = {}) => {
      if (fakeCallTimeoutRef.current) {
        clearTimeout(fakeCallTimeoutRef.current);
      }
      setFakeCallConfig({ callerName, callerNumber, callerLabel });

      if (delaySeconds > 0) {
        fakeCallTimeoutRef.current = setTimeout(() => {
          setFakeCallVisible(true);
        }, delaySeconds * 1000);
      } else {
        setFakeCallVisible(true);
      }
    },
    []
  );

  const closeFakeCall = useCallback(() => {
    if (fakeCallTimeoutRef.current) {
      clearTimeout(fakeCallTimeoutRef.current);
      fakeCallTimeoutRef.current = null;
    }
    setFakeCallVisible(false);
  }, []);

  // ============================================================================
  // Feature 4: Walk-With-Me Safety Check-In Timer
  // ============================================================================
  const startWalkTimer = useCallback(
    async ({ destination = "", durationMinutes = 15, pin = "" }) => {
      const clampedMins = Math.max(1, Math.min(240, Number(durationMinutes) || 15));
      const expiresAtMs = Date.now() + clampedMins * 60 * 1000;
      const expiresAtIso = new Date(expiresAtMs).toISOString();

      const record = await createSafetyCheckin({
        destination,
        durationMinutes: clampedMins,
        expiresAt: expiresAtIso,
      });

      checkinWarnedRef.current = false;
      checkinEscalatingRef.current = false;

      setActiveCheckin({
        id: record.id,
        destination: destination?.trim() || "Safe destination",
        durationMinutes: clampedMins,
        expiresAtMs,
        pin: pin?.trim() || "",
      });
      setRemainingSeconds(clampedMins * 60);
      return record;
    },
    []
  );

  const extendWalkTimer = useCallback((extraMinutes = 5) => {
    setActiveCheckin((prev) => {
      if (!prev) return null;
      const nextExpires = prev.expiresAtMs + extraMinutes * 60 * 1000;
      checkinWarnedRef.current = false;
      setRemainingSeconds(Math.max(1, Math.ceil((nextExpires - Date.now()) / 1000)));
      return { ...prev, expiresAtMs: nextExpires };
    });
  }, []);

  const completeWalkTimer = useCallback(
    async (enteredPin = "") => {
      if (!activeCheckin) return { ok: true };
      const cleaned = enteredPin.trim();

      // Duress PIN ("Fake Cancel"): looks completely cancelled to onlookers
      // while silently escalating to a covert Nearby SOS + audio evidence!
      if (duressPin && cleaned === duressPin && cleaned !== activeCheckin.pin) {
        const dest = activeCheckin.destination;
        const id = activeCheckin.id;
        setActiveCheckin(null);
        setRemainingSeconds(0);
        await completeSafetyCheckin(id, "escalated_sos");
        await triggerDuressMode(
          `DURESS CODE ENTERED during Walk-With-Me (to: ${dest}) — User was forced to cancel!`
        );
        return { ok: true, duress: true };
      }

      if (activeCheckin.pin && cleaned !== activeCheckin.pin) {
        return { ok: false, error: "Incorrect safety PIN. Try again." };
      }

      const id = activeCheckin.id;
      setActiveCheckin(null);
      setRemainingSeconds(0);
      await completeSafetyCheckin(id, "checked_in");
      return { ok: true };
    },
    [activeCheckin, duressPin, triggerDuressMode]
  );

  // Tick Walk-With-Me timer every second & auto-escalate on timeout
  useEffect(() => {
    if (!activeCheckin) return;

    const interval = setInterval(async () => {
      const secsLeft = Math.max(
        0,
        Math.ceil((activeCheckin.expiresAtMs - Date.now()) / 1000)
      );
      setRemainingSeconds(secsLeft);

      if (secsLeft <= 60 && secsLeft > 0 && !checkinWarnedRef.current) {
        checkinWarnedRef.current = true;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => {}
        );
      }

      if (secsLeft === 0 && !checkinEscalatingRef.current) {
        checkinEscalatingRef.current = true;
        clearInterval(interval);

        const missed = activeCheckin;
        setActiveCheckin(null);
        await completeSafetyCheckin(missed.id, "escalated_sos");

        const note = `Missed Walk-With-Me check-in (heading to: ${missed.destination})`;
        try {
          await activateSOS({
            emergencyType: "general",
            message: note,
            radiusKm: 5,
          });
          if (contacts.length > 0) {
            await sendSMSToTrustedContacts({
              emergencyType: "general",
              message: note,
            });
          }
          Alert.alert(
            "Check-In Missed — SOS Activated",
            "Your Walk-With-Me timer expired without check-in. Nearby Nirbhaya members have been alerted with your live location."
          );
        } catch (err) {
          Alert.alert(
            "Check-In Timer Expired",
            err?.message || "Please press SOS or contact help immediately."
          );
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeCheckin, activateSOS, contacts.length, sendSMSToTrustedContacts]);

  // ============================================================================
  // Feature 6: Loud Emergency Siren & Flashlight Strobe
  // ============================================================================
  const startSirenAndStrobe = useCallback(async () => {
    setSirenActive(true);
    await startEmergencySiren();
  }, []);

  const stopSirenAndStrobe = useCallback(async () => {
    setSirenActive(false);
    await stopEmergencySiren();
  }, []);

  useEffect(() => {
    return () => {
      stopEmergencySiren();
      if (fakeCallTimeoutRef.current) {
        clearTimeout(fakeCallTimeoutRef.current);
      }
    };
  }, []);

  return (
    <SafetyContext.Provider
      value={{
        // Feature 1: Discreet SOS
        shakeSOSEnabled,
        toggleShakeSOS,
        shakeSensitivity,
        setShakeSensitivity,
        shakeProgress,
        liveAccelG,
        shakeSensorAvailable,
        triggerSilentSOS,
        fakeCallVisible,
        fakeCallConfig,
        triggerFakeCall,
        closeFakeCall,
        // Feature 2: Auto-Evidence Recording
        autoRecordOnSOS,
        toggleAutoRecordOnSOS,
        isRecordingEvidence,
        recordingSeconds,
        evidenceClips,
        startEvidenceCapture,
        stopAndSaveEvidence,
        // Feature 3: Trusted Contacts, SMS & WhatsApp Location Sharing
        contacts,
        addContact,
        removeContact,
        sendSMSToTrustedContacts,
        sendWhatsAppToTrustedContact,
        shareLocationOnWhatsApp,
        // Feature 4: Walk-With-Me Timer
        activeCheckin,
        remainingSeconds,
        startWalkTimer,
        extendWalkTimer,
        completeWalkTimer,
        // Feature 6: Siren & Strobe
        sirenActive,
        startSirenAndStrobe,
        stopSirenAndStrobe,
        // Unique Feature A: Duress PIN ("Fake Cancel")
        safetyPin,
        duressPin,
        isDuressActive,
        updateSecurityPins,
        triggerDuressMode,
        exitDuressMode,
        // Unique Feature B: Safe Ride Shield
        activeRide,
        startSafeRide,
        endSafeRide,
        shareActiveRideOnWhatsApp,
        // Unique Feature C: Low-Battery Last-Gasp Auto-Alert
        lowBatteryAlertEnabled,
        toggleLowBatteryAlert,
        batteryInfo,
        // Unique Feature D: Stealth Calculator Disguise Mode
        stealthModeVisible,
        openStealthMode,
        closeStealthMode,
      }}
    >
      {children}
    </SafetyContext.Provider>
  );
};
