import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { useUserContext } from "./userContextProvider";
import { updateUserLocation } from "../lib/supabase";
import {
  enrichSOSAlert,
  getAlertResponders,
  getMyActiveSOSAlert,
  getNearbyActiveSOSAlerts,
  resolveSOSAlert,
  respondToSOSAlert,
  saveUserPushToken,
  subscribeToAlertResponders,
  subscribeToSOSAlerts,
  triggerSOSAlert,
  updateSOSAlertLocation,
  updateSOSSettings,
} from "../lib/sosService";
import { calculateDistanceKm } from "../utils/locationUtils";
import {
  registerForSOSNotificationsAsync,
  triggerLocalSOSNotification,
} from "../utils/notifications";

const SOSContext = createContext(undefined);

export const useSOSContext = () => {
  const ctx = useContext(SOSContext);
  if (ctx === undefined) {
    throw new Error("useSOSContext must be used within an SOSProvider");
  }
  return ctx;
};

const getFreshCoordinates = async (fallbackCoords = null) => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      if (fallbackCoords?.latitude && fallbackCoords?.longitude) {
        return fallbackCoords;
      }
      throw new Error("Location permission is required for SOS alerts");
    }

    // Grab last known position quickly as a safety net for indoor GPS delays
    const lastKnown = await Location.getLastKnownPositionAsync({}).catch(
      () => null
    );
    const bestFallback =
      lastKnown?.coords?.latitude && lastKnown?.coords?.longitude
        ? {
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude,
          }
        : fallbackCoords;

    // Race fresh GPS fix against a 4-second timeout so Shake/Instant SOS never stalls indoors
    const freshPosition = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("GPS_TIMEOUT")), 4000)
      ),
    ]).catch(() => null);

    if (freshPosition?.coords?.latitude && freshPosition?.coords?.longitude) {
      return {
        latitude: freshPosition.coords.latitude,
        longitude: freshPosition.coords.longitude,
      };
    }

    if (bestFallback?.latitude && bestFallback?.longitude) {
      return bestFallback;
    }

    const pos = await Location.getCurrentPositionAsync({});
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    };
  } catch (error) {
    if (fallbackCoords?.latitude && fallbackCoords?.longitude) {
      return fallbackCoords;
    }
    throw error;
  }
};

export const SOSProvider = ({ children }) => {
  const { user } = useUserContext();
  const [myActiveAlert, setMyActiveAlert] = useState(null);
  const [myResponders, setMyResponders] = useState([]);
  const [nearbyAlerts, setNearbyAlerts] = useState([]);
  const [incomingAlert, setIncomingAlert] = useState(null);
  const [myResponses, setMyResponses] = useState({});
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [alertRadiusKm, setAlertRadiusKm] = useState(5);
  const [currentCoords, setCurrentCoords] = useState(null);

  const coordsRef = useRef(null);
  const alertsEnabledRef = useRef(true);
  const alertRadiusRef = useRef(5);
  const sosTrackerIntervalRef = useRef(null);
  const seenAlertIdsRef = useRef(new Set());

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    alertRadiusRef.current = alertRadiusKm;
  }, [alertRadiusKm]);

  useEffect(() => {
    if (user?.location?.latitude && user?.location?.longitude) {
      coordsRef.current = user.location;
      setCurrentCoords(user.location);
    }
  }, [user?.location]);

  const stopLiveSOSTracking = useCallback(() => {
    if (sosTrackerIntervalRef.current) {
      clearInterval(sosTrackerIntervalRef.current);
      sosTrackerIntervalRef.current = null;
    }
  }, []);

  const startLiveSOSTracking = useCallback(
    (alertId) => {
      stopLiveSOSTracking();
      sosTrackerIntervalRef.current = setInterval(async () => {
        try {
          const coords = await getFreshCoordinates(coordsRef.current);
          if (coords) {
            coordsRef.current = coords;
            setCurrentCoords(coords);
            await Promise.allSettled([
              updateSOSAlertLocation(alertId, coords.latitude, coords.longitude),
              updateUserLocation(coords.latitude, coords.longitude),
            ]);
          }
        } catch (err) {
          console.log("SOS live location update skipped:", err?.message);
        }
      }, 5000);
    },
    [stopLiveSOSTracking]
  );

  const refreshNearbyAlerts = useCallback(async () => {
    if (!user?.id || !user?.isVerified) return;

    try {
      const coords = await getFreshCoordinates(coordsRef.current);
      coordsRef.current = coords;
      setCurrentCoords(coords);

      const alerts = await getNearbyActiveSOSAlerts(
        coords.latitude,
        coords.longitude,
        alertRadiusRef.current
      );
      setNearbyAlerts(alerts);
    } catch (error) {
      console.log("Could not load nearby SOS alerts:", error?.message);
    }
  }, [user?.id, user?.isVerified]);

  // Register push token, restore active SOS, and load nearby alerts on login
  useEffect(() => {
    if (!user?.id || !user?.isVerified) {
      setMyActiveAlert(null);
      setMyResponders([]);
      setNearbyAlerts([]);
      setIncomingAlert(null);
      stopLiveSOSTracking();
      return;
    }

    let isMounted = true;

    const bootstrapSOS = async () => {
      // 1. Register push token for background notifications
      const token = await registerForSOSNotificationsAsync();
      if (token && isMounted) {
        await saveUserPushToken(token);
      }

      // 2. Restore user's own active SOS if one is still live
      try {
        const active = await getMyActiveSOSAlert();
        if (active && isMounted) {
          setMyActiveAlert(active);
          startLiveSOSTracking(active.id);
          const responders = await getAlertResponders(active.id);
          if (isMounted) setMyResponders(responders);
        }
      } catch (err) {
        console.log("Active SOS check skipped:", err?.message);
      }

      // 3. Load any currently active nearby SOS alerts
      if (isMounted) {
        await refreshNearbyAlerts();
      }
    };

    bootstrapSOS();

    return () => {
      isMounted = false;
    };
  }, [
    user?.id,
    user?.isVerified,
    refreshNearbyAlerts,
    startLiveSOSTracking,
    stopLiveSOSTracking,
  ]);

  // Subscribe to real-time nearby SOS alerts across the app
  useEffect(() => {
    if (!user?.id || !user?.isVerified) return;

    const channel = subscribeToSOSAlerts(async (payload) => {
      const row = payload.new;
      if (!row) return;

      // Keep own active alert in sync
      if (row.user_id === user.id) {
        if (row.status === "active") {
          setMyActiveAlert(row);
        } else {
          setMyActiveAlert(null);
          setMyResponders([]);
          stopLiveSOSTracking();
        }
        return;
      }

      // If another user resolved/cancelled their SOS, remove it immediately
      if (row.status !== "active") {
        setNearbyAlerts((prev) => prev.filter((item) => item.id !== row.id));
        setIncomingAlert((prev) => (prev?.id === row.id ? null : prev));
        return;
      }

      if (!alertsEnabledRef.current) return;

      const userCoords = coordsRef.current;
      if (!userCoords) return;

      const distanceKm = calculateDistanceKm(
        userCoords.latitude,
        userCoords.longitude,
        row.latitude,
        row.longitude
      );

      const effectiveRadius = Math.min(
        alertRadiusRef.current,
        row.radius_km || alertRadiusRef.current
      );

      if (distanceKm === null || distanceKm > effectiveRadius) {
        // Moved out of radius
        setNearbyAlerts((prev) => prev.filter((item) => item.id !== row.id));
        return;
      }

      const enriched = await enrichSOSAlert(row, userCoords);

      setNearbyAlerts((prev) => {
        const exists = prev.some((item) => item.id === enriched.id);
        const updated = exists
          ? prev.map((item) =>
              item.id === enriched.id
                ? { ...item, ...enriched, distance_km: distanceKm }
                : item
            )
          : [{ ...enriched, distance_km: distanceKm }, ...prev];

        return updated.sort(
          (a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999)
        );
      });

      // Notify on brand-new nearby SOS alerts
      if (
        payload.eventType === "INSERT" &&
        !seenAlertIdsRef.current.has(enriched.id)
      ) {
        seenAlertIdsRef.current.add(enriched.id);
        setIncomingAlert({ ...enriched, distance_km: distanceKm });

        try {
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Error
          );
        } catch (e) {
          // Haptics unavailable on web/simulator
        }

        await triggerLocalSOSNotification(enriched, distanceKm);
      } else {
        // Keep currently open incoming alert coordinates live
        setIncomingAlert((prev) =>
          prev?.id === enriched.id
            ? { ...prev, ...enriched, distance_km: distanceKm }
            : prev
        );
      }
    });

    return () => {
      channel?.unsubscribe?.();
    };
  }, [user?.id, user?.isVerified, stopLiveSOSTracking]);

  // Subscribe to responders heading to our own active SOS alert
  useEffect(() => {
    if (!myActiveAlert?.id) {
      setMyResponders([]);
      return;
    }

    let isMounted = true;

    const loadResponders = async () => {
      try {
        const list = await getAlertResponders(myActiveAlert.id);
        if (isMounted) setMyResponders(list);
      } catch (err) {
        console.log("Failed loading responders:", err?.message);
      }
    };

    loadResponders();

    const responderChannel = subscribeToAlertResponders(
      myActiveAlert.id,
      async () => {
        await loadResponders();
        try {
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          );
        } catch (e) {
          // ignore
        }
      }
    );

    return () => {
      isMounted = false;
      responderChannel?.unsubscribe?.();
    };
  }, [myActiveAlert?.id]);

  // Cleanup interval on unmount
  useEffect(() => stopLiveSOSTracking, [stopLiveSOSTracking]);

  const activateSOS = useCallback(
    async ({ emergencyType = "general", message = "", radiusKm = 5 } = {}) => {
      setIsBroadcasting(true);
      try {
        const coords = await getFreshCoordinates(coordsRef.current);
        coordsRef.current = coords;
        setCurrentCoords(coords);

        await updateUserLocation(coords.latitude, coords.longitude).catch(
          () => {}
        );

        const { alert, pushSummary } = await triggerSOSAlert({
          latitude: coords.latitude,
          longitude: coords.longitude,
          radiusKm,
          emergencyType,
          message,
        });

        setMyActiveAlert(alert);
        startLiveSOSTracking(alert.id);

        try {
          await Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning
          );
        } catch (e) {
          // ignore
        }

        return { alert, pushSummary };
      } finally {
        setIsBroadcasting(false);
      }
    },
    [startLiveSOSTracking]
  );

  const deactivateSOS = useCallback(
    async (status = "resolved") => {
      if (!myActiveAlert?.id) return;
      stopLiveSOSTracking();
      await resolveSOSAlert(myActiveAlert.id, status);
      setMyActiveAlert(null);
      setMyResponders([]);
    },
    [myActiveAlert?.id, stopLiveSOSTracking]
  );

  const respondToAlert = useCallback(async (alertId, status = "en_route") => {
    let coords = coordsRef.current;
    try {
      coords = await getFreshCoordinates(coordsRef.current);
      coordsRef.current = coords;
      setCurrentCoords(coords);
    } catch (e) {
      // Allow responding even if fresh GPS fix is temporarily unavailable
    }

    const res = await respondToSOSAlert(alertId, {
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      status,
    });

    setMyResponses((prev) => ({
      ...prev,
      [alertId]: status,
    }));

    return res;
  }, []);

  const updatePreferences = useCallback(
    async ({ enabled, radiusKm }) => {
      if (typeof enabled === "boolean") setAlertsEnabled(enabled);
      if (typeof radiusKm === "number") setAlertRadiusKm(radiusKm);

      try {
        await updateSOSSettings({
          sosAlertsEnabled: enabled,
          sosAlertRadiusKm: radiusKm,
        });
      } catch (err) {
        console.log("Preferences stored locally (DB sync skipped):", err?.message);
      }

      if (enabled !== false) {
        setTimeout(() => {
          refreshNearbyAlerts();
        }, 150);
      } else {
        setNearbyAlerts([]);
        setIncomingAlert(null);
      }
    },
    [refreshNearbyAlerts]
  );

  const dismissIncomingAlert = useCallback(() => {
    setIncomingAlert(null);
  }, []);

  return (
    <SOSContext.Provider
      value={{
        myActiveAlert,
        myResponders,
        nearbyAlerts,
        incomingAlert,
        myResponses,
        isBroadcasting,
        alertsEnabled,
        alertRadiusKm,
        currentCoords,
        activateSOS,
        deactivateSOS,
        respondToAlert,
        refreshNearbyAlerts,
        updatePreferences,
        dismissIncomingAlert,
      }}
    >
      {children}
    </SOSContext.Provider>
  );
};
