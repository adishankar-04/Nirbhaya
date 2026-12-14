import { Platform } from "react-native";
import Constants from "expo-constants";
import { formatDistance } from "./locationUtils";

let Notifications = null;
try {
  // Optional dependency: works seamlessly once `expo-notifications` is installed,
  // and safely falls back to in-app real-time alerts if running without it.
  Notifications = require("expo-notifications");
} catch (error) {
  Notifications = null;
}

const SOS_CHANNEL_ID = "sos-emergency";

if (Notifications?.setNotificationHandler) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Configures the Android high-priority SOS channel and requests permissions.
 * Returns the device's Expo Push Token when available, or null otherwise.
 */
export const registerForSOSNotificationsAsync = async () => {
  if (!Notifications || Platform.OS === "web") {
    return null;
  }

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(SOS_CHANNEL_ID, {
        name: "Nearby SOS Emergency Alerts",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 200, 500, 200, 500],
        lightColor: "#DC2626",
        lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC,
        bypassDnd: true,
        sound: "default",
      });
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ||
      Constants?.easConfig?.projectId;

    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );

    return tokenResponse?.data || null;
  } catch (error) {
    // Simulators or environments without push credentials gracefully return null
    console.log("Push notification token registration skipped:", error?.message);
    return null;
  }
};

/**
 * Fires an immediate high-priority local OS notification when a nearby SOS
 * arrives via Supabase Realtime.
 */
export const triggerLocalSOSNotification = async (alert, distanceKm) => {
  if (!Notifications || Platform.OS === "web" || !alert) {
    return;
  }

  try {
    const distanceLabel = formatDistance(distanceKm);
    const seekerName = alert.seeker_name || alert.seeker?.name || "A Nirbhaya user";

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `SOS Nearby (${distanceLabel} away)`,
        body: `${seekerName} needs immediate help!${
          alert.message ? ` "${alert.message}"` : ""
        } Tap to see their live location.`,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority?.MAX,
        data: {
          type: "NEARBY_SOS",
          alertId: alert.id,
          latitude: alert.latitude,
          longitude: alert.longitude,
        },
      },
      trigger: null,
    });
  } catch (error) {
    console.log("Local SOS notification failed:", error?.message);
  }
};

/**
 * Subscribes to user taps on SOS push/local notifications.
 * Returns an unsubscribe function.
 */
export const addSOSNotificationResponseListener = (onOpenAlert) => {
  if (!Notifications?.addNotificationResponseReceivedListener) {
    return () => {};
  }

  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const data = response?.notification?.request?.content?.data;
      if (data?.type === "NEARBY_SOS" && onOpenAlert) {
        onOpenAlert(data);
      }
    }
  );

  return () => {
    subscription?.remove?.();
  };
};
