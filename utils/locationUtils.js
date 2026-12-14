import { Linking, Platform } from "react-native";

const toNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

/**
 * Calculates great-circle distance in kilometers using the Haversine formula.
 * Returns null if any coordinate is missing or invalid.
 */
const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  const la1 = toNumber(lat1);
  const lo1 = toNumber(lon1);
  const la2 = toNumber(lat2);
  const lo2 = toNumber(lon2);

  if (la1 === null || lo1 === null || la2 === null || lo2 === null) {
    return null;
  }

  const R = 6371; // Earth's radius in km
  const dLat = (la2 - la1) * (Math.PI / 180);
  const dLon = (lo2 - lo1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(la1 * (Math.PI / 180)) *
      Math.cos(la2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/**
 * Formats a kilometer distance for display (e.g., "350m" or "1.4 km").
 */
const formatDistance = (distanceKm) => {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return "Nearby";
  }
  if (distanceKm < 1) {
    return `${Math.max(10, Math.round(distanceKm * 1000))}m`;
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`;
  }
  return `${Math.round(distanceKm)} km`;
};

/**
 * Backwards-compatible distance formatter used across existing Nirbhaya screens.
 */
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const distance = calculateDistanceKm(lat1, lon1, lat2, lon2);
  if (distance === null) return "";
  if (distance < 1) return `${Math.round(distance * 1000)}m`;
  return `${Math.round(distance)} km`;
};

/**
 * Returns true if target coordinate is within radiusKm of origin coordinate.
 */
const isWithinRadius = (origin, target, radiusKm = 5) => {
  if (!origin || !target) return false;
  const dist = calculateDistanceKm(
    origin.latitude,
    origin.longitude,
    target.latitude,
    target.longitude
  );
  return dist !== null && dist <= radiusKm;
};

/**
 * Opens native turn-by-turn maps directions to the help seeker's coordinates.
 */
const openDirectionsInMaps = async (latitude, longitude, label = "SOS Location") => {
  const lat = toNumber(latitude);
  const lon = toNumber(longitude);
  if (lat === null || lon === null) return false;

  const encodedLabel = encodeURIComponent(label);
  const url = Platform.select({
    ios: `maps://app?daddr=${lat},${lon}&q=${encodedLabel}`,
    android: `google.navigation:q=${lat},${lon}`,
    default: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`,
  });

  const fallbackUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

  try {
    const supported = await Linking.canOpenURL(url);
    await Linking.openURL(supported ? url : fallbackUrl);
    return true;
  } catch (error) {
    await Linking.openURL(fallbackUrl);
    return true;
  }
};

export {
  calculateDistance,
  calculateDistanceKm,
  formatDistance,
  isWithinRadius,
  openDirectionsInMaps,
};
