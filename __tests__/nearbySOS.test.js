import {
  calculateDistance,
  calculateDistanceKm,
  formatDistance,
  isWithinRadius,
} from "../utils/locationUtils";

describe("Nearby SOS Location Utilities", () => {
  test("calculates accurate Haversine distance in kilometers", () => {
    // Connaught Place to India Gate, New Delhi (~2.3 km)
    const dist = calculateDistanceKm(28.6315, 77.2167, 28.6129, 77.2295);
    expect(dist).toBeGreaterThan(2.0);
    expect(dist).toBeLessThan(2.8);
  });

  test("handles missing or invalid coordinates safely", () => {
    expect(calculateDistanceKm(null, 77.2, 28.6, 77.2)).toBeNull();
    expect(calculateDistanceKm(undefined, undefined, 28.6, 77.2)).toBeNull();
    expect(isWithinRadius(null, { latitude: 28.6, longitude: 77.2 }, 5)).toBe(
      false
    );
  });

  test("formats sub-kilometer and kilometer distances clearly", () => {
    expect(formatDistance(0.35)).toBe("350m");
    expect(formatDistance(0.002)).toBe("10m");
    expect(formatDistance(2.46)).toBe("2.5 km");
    expect(formatDistance(12.4)).toBe("12 km");
    expect(formatDistance(null)).toBe("Nearby");
  });

  test("filters nearby users strictly within the SOS radius", () => {
    const seeker = { latitude: 28.6315, longitude: 77.2167 };
    const nearbyHelper = { latitude: 28.635, longitude: 77.219 }; // ~0.45 km
    const midHelper = { latitude: 28.6129, longitude: 77.2295 }; // ~2.4 km
    const farUser = { latitude: 28.5355, longitude: 77.391 }; // ~20 km

    expect(isWithinRadius(seeker, nearbyHelper, 1)).toBe(true);
    expect(isWithinRadius(seeker, midHelper, 2)).toBe(false);
    expect(isWithinRadius(seeker, midHelper, 5)).toBe(true);
    expect(isWithinRadius(seeker, farUser, 5)).toBe(false);
  });

  test("preserves backwards-compatible calculateDistance output", () => {
    expect(calculateDistance(28.6315, 77.2167, 28.635, 77.219)).toMatch(/m$/);
    expect(calculateDistance(28.6315, 77.2167, 28.6129, 77.2295)).toMatch(
      /km$/
    );
  });
});
