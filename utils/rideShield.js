export const RIDE_TYPES = ["Auto", "Uber", "Ola", "Rapido", "Cab", "Bus"];

/**
 * Cleans and uppercases a vehicle registration plate (e.g., "ts 09 ab 1234" -> "TS 09 AB 1234").
 */
export const normalizeVehiclePlate = (plate) => {
  if (!plate) return "";
  return String(plate).trim().replace(/\s+/g, " ").toUpperCase();
};

/**
 * Formats a compact ride summary that automatically attaches to Nearby SOS
 * alerts whenever SOS triggers mid-ride.
 */
export const buildRideSOSNote = (ride) => {
  if (!ride?.vehiclePlate) return "";
  const parts = [`${ride.rideType || "Ride"} [${ride.vehiclePlate}]`];
  if (ride.driverName?.trim()) {
    parts.push(`Driver: ${ride.driverName.trim()}`);
  }
  if (ride.destination?.trim()) {
    parts.push(`To: ${ride.destination.trim()}`);
  }
  return parts.join(" • ");
};

/**
 * Formats a detailed Safe Ride Shield message for WhatsApp sharing with
 * Father, Mother, Brother, or a Family Group.
 */
export const buildSafeRideWhatsAppMessage = ({
  userName = "Nirbhaya Member",
  vehiclePlate,
  rideType = "Cab",
  driverName = "",
  destination = "",
  latitude,
  longitude,
}) => {
  const plate = normalizeVehiclePlate(vehiclePlate) || "Not specified";
  const hasCoords =
    latitude !== null &&
    latitude !== undefined &&
    longitude !== null &&
    longitude !== undefined &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  const lines = [
    `🚕 *Safe Ride Shield — ${userName}*`,
    `Vehicle: *${rideType} (${plate})*`,
  ];

  if (driverName?.trim()) {
    lines.push(`Driver: ${driverName.trim()}`);
  }
  if (destination?.trim()) {
    lines.push(`Destination: ${destination.trim()}`);
  }
  if (hasCoords) {
    lines.push(
      `Boarding GPS: https://maps.google.com/?q=${Number(latitude).toFixed(
        6
      )},${Number(longitude).toFixed(6)}`
    );
  }
  lines.push("Tracked via Nirbhaya Safety App");
  return lines.join("\n");
};
