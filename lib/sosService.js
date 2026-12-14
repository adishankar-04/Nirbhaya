import { supabase } from "./supabase";
import { calculateDistanceKm } from "../utils/locationUtils";

export const SOS_EMERGENCY_TYPES = [
  { id: "general", label: "Need Help Now", icon: "alert-circle" },
  { id: "followed", label: "Being Followed", icon: "walk" },
  { id: "unsafe_transport", label: "Unsafe Ride", icon: "car" },
  { id: "harassment", label: "Harassment", icon: "hand-left" },
  { id: "medical", label: "Medical Help", icon: "medkit" },
];

export const getEmergencyTypeLabel = (type) => {
  const found = SOS_EMERGENCY_TYPES.find((item) => item.id === type);
  return found ? found.label : "Need Help Now";
};

const requireSession = async () => {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session) {
    throw new Error("Authentication error", {
      cause: error?.message || "No active session found",
    });
  }
  return session;
};

/**
 * Creates an active SOS alert in Supabase and invokes the Edge Function
 * to push-notify all verified Nirbhaya users within `radiusKm`.
 */
export const triggerSOSAlert = async ({
  latitude,
  longitude,
  radiusKm = 5.0,
  emergencyType = "general",
  message = "",
}) => {
  const session = await requireSession();

  // Resolve any previously dangling active alerts by the same user
  await supabase
    .from("sos_alerts")
    .update({
      status: "resolved",
      resolved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", session.user.id)
    .eq("status", "active");

  const { data: alert, error } = await supabase
    .from("sos_alerts")
    .insert({
      user_id: session.user.id,
      latitude,
      longitude,
      radius_km: radiusKm,
      emergency_type: emergencyType,
      message: message?.trim() || null,
      status: "active",
    })
    .select("*")
    .single();

  if (error) {
    throw new Error("Failed to broadcast SOS alert", { cause: error });
  }

  // Trigger background Expo Push Notifications via Supabase Edge Function
  // Non-blocking so in-app realtime alerts still work even if the Edge Function
  // has not been deployed yet.
  let pushSummary = null;
  try {
    const { data: fnData } = await supabase.functions.invoke("broadcast-sos", {
      body: { alertId: alert.id },
    });
    pushSummary = fnData;
  } catch (fnError) {
    console.log("Push broadcast function skipped:", fnError?.message);
  }

  return { alert, pushSummary };
};

/**
 * Updates live coordinates of an active SOS alert as the help seeker moves.
 */
export const updateSOSAlertLocation = async (alertId, latitude, longitude) => {
  const session = await requireSession();

  const { data, error } = await supabase
    .from("sos_alerts")
    .update({
      latitude,
      longitude,
      updated_at: new Date().toISOString(),
    })
    .eq("id", alertId)
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .select("*")
    .single();

  if (error) {
    throw new Error("Failed to update SOS location", { cause: error });
  }
  return data;
};

/**
 * Resolves or cancels the user's active SOS alert ("I'm Safe").
 */
export const resolveSOSAlert = async (alertId, status = "resolved") => {
  const session = await requireSession();

  const { data, error } = await supabase
    .from("sos_alerts")
    .update({
      status,
      resolved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", alertId)
    .eq("user_id", session.user.id)
    .select("*")
    .single();

  if (error) {
    throw new Error("Failed to resolve SOS alert", { cause: error });
  }
  return data;
};

/**
 * Returns the current user's active SOS alert, if one exists.
 */
export const getMyActiveSOSAlert = async () => {
  const session = await requireSession();

  const { data, error } = await supabase
    .from("sos_alerts")
    .select("*")
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Failed to check active SOS alert", { cause: error });
  }
  return data || null;
};

/**
 * Fetches active SOS alerts near the user's location.
 * Uses the server-side `get_nearby_sos_alerts` RPC first, with a client-side
 * Haversine fallback if the RPC hasn't been installed yet.
 */
export const getNearbyActiveSOSAlerts = async (
  latitude,
  longitude,
  radiusKm = 5.0
) => {
  const session = await requireSession();

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    "get_nearby_sos_alerts",
    {
      p_lat: latitude,
      p_lon: longitude,
      p_radius_km: radiusKm,
    }
  );

  if (!rpcError && Array.isArray(rpcData)) {
    return rpcData;
  }

  // Fallback query when RPC is unavailable
  const { data: rows, error } = await supabase
    .from("sos_alerts")
    .select(
      `
      *,
      seeker:users!sos_alerts_user_id_fkey (
        name,
        avatar,
        phone_number
      )
    `
    )
    .eq("status", "active")
    .neq("user_id", session.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error("Failed to load nearby SOS alerts", { cause: error });
  }

  return (rows || [])
    .map((row) => {
      const distanceKm = calculateDistanceKm(
        latitude,
        longitude,
        row.latitude,
        row.longitude
      );
      return {
        ...row,
        seeker_name: row.seeker?.name || "Nirbhaya Member",
        seeker_avatar: row.seeker?.avatar || null,
        seeker_phone: row.seeker?.phone_number || null,
        distance_km: distanceKm,
        responder_count: 0,
      };
    })
    .filter((row) => {
      const maxRadius = Math.min(radiusKm, row.radius_km || radiusKm);
      return row.distance_km !== null && row.distance_km <= maxRadius;
    })
    .sort((a, b) => a.distance_km - b.distance_km);
};

/**
 * Enriches a raw realtime `sos_alerts` row with seeker info & distance.
 */
export const enrichSOSAlert = async (alertRow, userCoords) => {
  const { data: seeker } = await supabase
    .from("users")
    .select("name, avatar, phone_number")
    .eq("user_id", alertRow.user_id)
    .maybeSingle();

  const distanceKm = userCoords
    ? calculateDistanceKm(
        userCoords.latitude,
        userCoords.longitude,
        alertRow.latitude,
        alertRow.longitude
      )
    : null;

  return {
    ...alertRow,
    seeker_name: seeker?.name || "Nirbhaya Member",
    seeker_avatar: seeker?.avatar || null,
    seeker_phone: seeker?.phone_number || null,
    distance_km: distanceKm,
    responder_count: alertRow.responder_count || 0,
  };
};

/**
 * Marks the current user as responding ("en_route", "arrived", or "cancelled")
 * to a nearby SOS alert so the help seeker sees help is on the way.
 */
export const respondToSOSAlert = async (
  alertId,
  { latitude = null, longitude = null, status = "en_route" } = {}
) => {
  const session = await requireSession();

  const { data, error } = await supabase
    .from("sos_responders")
    .upsert(
      {
        alert_id: alertId,
        responder_id: session.user.id,
        status,
        latitude,
        longitude,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "alert_id,responder_id" }
    )
    .select("*")
    .single();

  if (error) {
    throw new Error("Failed to update responder status", { cause: error });
  }
  return data;
};

/**
 * Fetches all active responders for a given SOS alert (used by the help seeker
 * to see nearby community members heading to help).
 */
export const getAlertResponders = async (alertId) => {
  const { data, error } = await supabase
    .from("sos_responders")
    .select(
      `
      *,
      responder:users!sos_responders_responder_id_fkey (
        name,
        avatar,
        phone_number
      )
    `
    )
    .eq("alert_id", alertId)
    .in("status", ["en_route", "arrived"])
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error("Failed to fetch responders", { cause: error });
  }

  return (data || []).map((row) => ({
    ...row,
    responder_name: row.responder?.name || "Nearby Helper",
    responder_avatar: row.responder?.avatar || null,
    responder_phone: row.responder?.phone_number || null,
  }));
};

/**
 * Persists the user's Expo Push Token for background SOS notifications.
 */
export const saveUserPushToken = async (token) => {
  if (!token) return null;
  const session = await requireSession();

  const { error } = await supabase
    .from("users")
    .update({ expo_push_token: token })
    .eq("user_id", session.user.id);

  if (error) {
    console.log("Failed to save push token:", error.message);
  }
  return token;
};

/**
 * Updates the user's Nearby SOS alert preferences.
 */
export const updateSOSSettings = async ({ sosAlertsEnabled, sosAlertRadiusKm }) => {
  const session = await requireSession();

  const updates = {};
  if (typeof sosAlertsEnabled === "boolean") {
    updates.sos_alerts_enabled = sosAlertsEnabled;
  }
  if (typeof sosAlertRadiusKm === "number") {
    updates.sos_alert_radius_km = sosAlertRadiusKm;
  }

  const { data, error } = await supabase
    .from("users")
    .update(updates)
    .eq("user_id", session.user.id)
    .select("sos_alerts_enabled, sos_alert_radius_km")
    .single();

  if (error) {
    throw new Error("Failed to save SOS preferences", { cause: error });
  }
  return data;
};

/**
 * Subscribes to real-time INSERT and UPDATE events on `sos_alerts`.
 */
export const subscribeToSOSAlerts = (onEvent) => {
  return supabase
    .channel("public:sos_alerts:live")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "sos_alerts",
      },
      (payload) => {
        onEvent(payload);
      }
    )
    .subscribe();
};

/**
 * Subscribes to responder check-ins for a specific SOS alert.
 */
export const subscribeToAlertResponders = (alertId, onChange) => {
  return supabase
    .channel(`public:sos_responders:alert_id=eq.${alertId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "sos_responders",
        filter: `alert_id=eq.${alertId}`,
      },
      (payload) => {
        onChange(payload);
      }
    )
    .subscribe();
};
