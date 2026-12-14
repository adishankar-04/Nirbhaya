import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";
import { calculateDistanceKm } from "../utils/locationUtils";

const CONTACTS_CACHE_KEY = "nirbhaya_emergency_contacts_v1";

export const SAFETY_PIN_CATEGORIES = [
  {
    id: "safe_zone",
    label: "Safe Spot",
    safetyType: "safe",
    icon: "shield-checkmark",
    color: "#059669",
  },
  {
    id: "police_booth",
    label: "Police Booth",
    safetyType: "safe",
    icon: "shield",
    color: "#2563EB",
  },
  {
    id: "pharmacy_24x7",
    label: "24/7 Pharmacy / Cafe",
    safetyType: "safe",
    icon: "medkit",
    color: "#0D9488",
  },
  {
    id: "well_lit",
    label: "Well-Lit Area",
    safetyType: "safe",
    icon: "sunny",
    color: "#16A34A",
  },
  {
    id: "poor_lighting",
    label: "Poor Lighting",
    safetyType: "caution",
    icon: "moon",
    color: "#D97706",
  },
  {
    id: "unsafe_area",
    label: "Unsafe / Deserted",
    safetyType: "caution",
    icon: "warning",
    color: "#EA580C",
  },
  {
    id: "harassment_spot",
    label: "Harassment Reported",
    safetyType: "caution",
    icon: "alert-circle",
    color: "#DC2626",
  },
];

export const getPinCategoryMeta = (categoryId) =>
  SAFETY_PIN_CATEGORIES.find((c) => c.id === categoryId) ||
  SAFETY_PIN_CATEGORIES[0];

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

// ============================================================================
// 1. Trusted Emergency Contacts (Supabase + Offline AsyncStorage cache)
// ============================================================================

export const getCachedEmergencyContacts = async () => {
  try {
    const raw = await AsyncStorage.getItem(CONTACTS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    return [];
  }
};

const cacheEmergencyContacts = async (contacts) => {
  try {
    await AsyncStorage.setItem(CONTACTS_CACHE_KEY, JSON.stringify(contacts));
  } catch (err) {
    // ignore storage errors
  }
};

export const getEmergencyContacts = async () => {
  try {
    const session = await requireSession();
    const { data, error } = await supabase
      .from("emergency_contacts")
      .select("*")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: true });

    if (error) throw error;
    const list = data || [];
    await cacheEmergencyContacts(list);
    return list;
  } catch (error) {
    // Fall back to offline cache so SMS fallback still works with poor signal
    return getCachedEmergencyContacts();
  }
};

export const addEmergencyContact = async ({
  name,
  phone,
  relationship = "Trusted Contact",
}) => {
  const cleanName = name?.trim();
  const cleanPhone = phone?.trim();
  if (!cleanName || !cleanPhone) {
    throw new Error("Name and phone number are required");
  }

  try {
    const session = await requireSession();
    const { data, error } = await supabase
      .from("emergency_contacts")
      .insert({
        user_id: session.user.id,
        name: cleanName,
        phone: cleanPhone,
        relationship: relationship?.trim() || "Trusted Contact",
      })
      .select("*")
      .single();

    if (error) throw error;

    const cached = await getCachedEmergencyContacts();
    await cacheEmergencyContacts([...cached, data]);
    return data;
  } catch (error) {
    // Offline/table-not-migrated fallback: persist locally so user is never blocked
    const localContact = {
      id: `local-${Date.now()}`,
      name: cleanName,
      phone: cleanPhone,
      relationship: relationship?.trim() || "Trusted Contact",
      localOnly: true,
    };
    const cached = await getCachedEmergencyContacts();
    await cacheEmergencyContacts([...cached, localContact]);
    return localContact;
  }
};

export const deleteEmergencyContact = async (contactId) => {
  const cached = await getCachedEmergencyContacts();
  await cacheEmergencyContacts(cached.filter((c) => c.id !== contactId));

  if (String(contactId).startsWith("local-")) {
    return true;
  }

  try {
    const session = await requireSession();
    const { error } = await supabase
      .from("emergency_contacts")
      .delete()
      .eq("id", contactId)
      .eq("user_id", session.user.id);
    if (error) throw error;
  } catch (err) {
    console.log("Remote contact delete skipped:", err?.message);
  }
  return true;
};

// ============================================================================
// 2. Auto-Evidence Audio Clips
// ============================================================================

export const uploadEvidenceClip = async ({
  uri,
  alertId = null,
  durationSeconds = 0,
  latitude = null,
  longitude = null,
}) => {
  const session = await requireSession();
  const timestamp = Date.now();
  const storagePath = `${session.user.id}/sos-${timestamp}.m4a`;

  let uploaded = false;
  try {
    const response = await fetch(uri);
    const arrayBuffer = await response.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from("sos-evidence")
      .upload(storagePath, arrayBuffer, {
        contentType: "audio/mp4",
        upsert: false,
      });

    if (uploadError) throw uploadError;
    uploaded = true;
  } catch (uploadErr) {
    console.log("Evidence storage upload skipped:", uploadErr?.message);
  }

  if (!uploaded) {
    return {
      id: `local-clip-${timestamp}`,
      storage_path: storagePath,
      local_uri: uri,
      duration_seconds: durationSeconds,
      latitude,
      longitude,
      created_at: new Date().toISOString(),
      localOnly: true,
    };
  }

  const { data, error } = await supabase
    .from("sos_evidence_clips")
    .insert({
      user_id: session.user.id,
      alert_id: alertId,
      storage_path: storagePath,
      duration_seconds: durationSeconds,
      latitude,
      longitude,
    })
    .select("*")
    .single();

  if (error) {
    throw new Error("Uploaded clip but failed to save metadata", { cause: error });
  }

  return { ...data, local_uri: uri };
};

export const getEvidenceClips = async () => {
  try {
    const session = await requireSession();
    const { data, error } = await supabase
      .from("sos_evidence_clips")
      .select("*")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) throw error;
    return data || [];
  } catch (error) {
    return [];
  }
};

export const getSignedEvidenceUrl = async (storagePath) => {
  const { data, error } = await supabase.storage
    .from("sos-evidence")
    .createSignedUrl(storagePath, 3600);
  if (error) throw error;
  return data?.signedUrl || null;
};

// ============================================================================
// 3. Safe Zones & Crowdsourced Street Safety Heatmap
// ============================================================================

export const getSafetyPins = async () => {
  const { data, error } = await supabase
    .from("safety_pins")
    .select(
      `
      *,
      author:users!safety_pins_user_id_fkey (
        name
      )
    `
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    throw new Error("Failed to fetch safety map pins", { cause: error });
  }

  return (data || []).map((pin) => ({
    ...pin,
    author_name: pin.author?.name || "Verified Member",
  }));
};

export const createSafetyPin = async ({
  title,
  description = "",
  category = "safe_zone",
  latitude,
  longitude,
}) => {
  const session = await requireSession();
  const meta = getPinCategoryMeta(category);

  const { data, error } = await supabase
    .from("safety_pins")
    .insert({
      user_id: session.user.id,
      title: title.trim(),
      description: description?.trim() || null,
      category: meta.id,
      safety_type: meta.safetyType,
      latitude,
      longitude,
      upvotes: 1,
      upvoted_by: [session.user.id],
    })
    .select("*")
    .single();

  if (error) {
    throw new Error("Failed to save safety pin", { cause: error });
  }
  return data;
};

export const toggleSafetyPinUpvote = async (pinId) => {
  const { data, error } = await supabase.rpc("toggle_safety_pin_upvote", {
    p_pin_id: pinId,
  });

  if (error) {
    throw new Error("Failed to verify safety pin", { cause: error });
  }
  return Array.isArray(data) ? data[0] : data;
};

export const subscribeToSafetyPins = (onChange) => {
  return supabase
    .channel("public:safety_pins:live")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "safety_pins",
      },
      (payload) => onChange(payload)
    )
    .subscribe();
};

/**
 * Finds the closest verified Safe Zone pin relative to `userCoords`.
 */
export const findNearestSafeZone = (userCoords, pins = []) => {
  if (!userCoords || !Array.isArray(pins) || pins.length === 0) return null;

  let nearest = null;
  let minDistance = Infinity;

  for (const pin of pins) {
    if (pin.safety_type !== "safe") continue;
    const dist = calculateDistanceKm(
      userCoords.latitude,
      userCoords.longitude,
      pin.latitude,
      pin.longitude
    );
    if (dist !== null && dist < minDistance) {
      minDistance = dist;
      nearest = { ...pin, distance_km: dist };
    }
  }

  return nearest;
};

// ============================================================================
// 4. Walk-With-Me Safety Check-Ins
// ============================================================================

export const createSafetyCheckin = async ({
  destination = "",
  durationMinutes = 15,
  expiresAt,
}) => {
  try {
    const session = await requireSession();
    const { data, error } = await supabase
      .from("safety_checkins")
      .insert({
        user_id: session.user.id,
        destination: destination?.trim() || null,
        duration_minutes: durationMinutes,
        expires_at: expiresAt,
        status: "active",
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  } catch (err) {
    // Allow timer to function seamlessly offline
    return {
      id: `local-checkin-${Date.now()}`,
      destination,
      duration_minutes: durationMinutes,
      expires_at: expiresAt,
      status: "active",
      localOnly: true,
    };
  }
};

export const completeSafetyCheckin = async (checkinId, status = "checked_in") => {
  if (!checkinId || String(checkinId).startsWith("local-")) return null;
  try {
    const session = await requireSession();
    const { data } = await supabase
      .from("safety_checkins")
      .update({
        status,
        completed_at: new Date().toISOString(),
      })
      .eq("id", checkinId)
      .eq("user_id", session.user.id)
      .select("*")
      .single();
    return data;
  } catch (err) {
    return null;
  }
};

// ============================================================================
// 5. Safe Ride Shield (Cab / Auto Plate Logging)
// ============================================================================

export const createSafeRide = async ({
  vehiclePlate,
  rideType = "Cab",
  driverName = "",
  destination = "",
  latitude = null,
  longitude = null,
}) => {
  try {
    const session = await requireSession();
    const { data, error } = await supabase
      .from("safe_rides")
      .insert({
        user_id: session.user.id,
        vehicle_plate: vehiclePlate,
        ride_type: rideType,
        driver_name: driverName?.trim() || null,
        destination: destination?.trim() || null,
        start_latitude: latitude,
        start_longitude: longitude,
        status: "active",
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  } catch (err) {
    return {
      id: `local-ride-${Date.now()}`,
      vehicle_plate: vehiclePlate,
      ride_type: rideType,
      driver_name: driverName?.trim() || null,
      destination: destination?.trim() || null,
      start_latitude: latitude,
      start_longitude: longitude,
      status: "active",
      started_at: new Date().toISOString(),
      localOnly: true,
    };
  }
};

export const completeSafeRide = async (rideId, status = "completed") => {
  if (!rideId || String(rideId).startsWith("local-")) return null;
  try {
    const session = await requireSession();
    const { data } = await supabase
      .from("safe_rides")
      .update({
        status,
        ended_at: new Date().toISOString(),
      })
      .eq("id", rideId)
      .eq("user_id", session.user.id)
      .select("*")
      .single();
    return data;
  } catch (err) {
    return null;
  }
};
