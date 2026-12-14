import { Platform } from "react-native";

let Accelerometer = null;
try {
  Accelerometer = require("expo-sensors").Accelerometer;
} catch (error) {
  Accelerometer = null;
}

export const SHAKE_SENSITIVITY_PRESETS = {
  normal: {
    thresholdG: 1.45,
    deltaThresholdG: 0.45,
    jerkThresholdG: 0.7,
    requiredShakes: 3,
    minGapMs: 120,
    windowMs: 3000,
    cooldownMs: 8000,
  },
  high: {
    thresholdG: 1.3,
    deltaThresholdG: 0.3,
    jerkThresholdG: 0.5,
    requiredShakes: 3,
    minGapMs: 110,
    windowMs: 3200,
    cooldownMs: 8000,
  },
  ultra: {
    thresholdG: 1.2,
    deltaThresholdG: 0.2,
    jerkThresholdG: 0.35,
    requiredShakes: 2,
    minGapMs: 100,
    windowMs: 3500,
    cooldownMs: 8000,
  },
};

/**
 * Pure shake-detection state machine (unit-testable without native sensors).
 * Detects shakes using both gravity-adjusted acceleration magnitude and
 * sudden sample-to-sample jerk so Android & iOS phones trigger reliably.
 */
export const createShakeTracker = ({
  thresholdG = 1.3,
  deltaThresholdG,
  jerkThresholdG,
  requiredShakes = 3,
  minGapMs = 110,
  windowMs = 3200,
  cooldownMs = 8000,
  onProgress,
} = {}) => {
  const effectiveDelta =
    deltaThresholdG !== undefined
      ? deltaThresholdG
      : Math.max(0.2, thresholdG - 1.0);
  const effectiveJerk =
    jerkThresholdG !== undefined
      ? jerkThresholdG
      : Math.max(0.35, effectiveDelta * 1.5);

  let shakeTimestamps = [];
  let lastSpikeAt = 0;
  let lastTriggeredAt = 0;
  let prevSample = null;

  return {
    pushSample({ x = 0, y = 0, z = 0 }, now = Date.now()) {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const deltaFromGravity = Math.abs(magnitude - 1.0);

      let jerk = 0;
      if (prevSample) {
        const dx = x - prevSample.x;
        const dy = y - prevSample.y;
        const dz = z - prevSample.z;
        jerk = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      prevSample = { x, y, z };

      const isShakeSpike =
        magnitude >= thresholdG ||
        deltaFromGravity >= effectiveDelta ||
        jerk >= effectiveJerk;

      if (!isShakeSpike) {
        return false;
      }

      if (now - lastSpikeAt < minGapMs) {
        return false;
      }

      if (lastTriggeredAt > 0 && now - lastTriggeredAt < cooldownMs) {
        return false;
      }

      lastSpikeAt = now;
      shakeTimestamps = [
        ...shakeTimestamps.filter((ts) => now - ts <= windowMs),
        now,
      ];

      onProgress?.(shakeTimestamps.length, requiredShakes);

      if (shakeTimestamps.length >= requiredShakes) {
        shakeTimestamps = [];
        lastTriggeredAt = now;
        return true;
      }

      return false;
    },
    reset() {
      shakeTimestamps = [];
      lastSpikeAt = 0;
      prevSample = null;
    },
  };
};

/**
 * Checks if the device accelerometer is available.
 */
export const isShakeSensorAvailableAsync = async () => {
  if (!Accelerometer || Platform.OS === "web") return false;
  try {
    if (Accelerometer.isAvailableAsync) {
      return await Accelerometer.isAvailableAsync();
    }
    return true;
  } catch (e) {
    return false;
  }
};

/**
 * Subscribes to the device accelerometer at 25Hz (40ms) and calls
 * `onShakeDetected` when shakes exceed the selected sensitivity threshold.
 * Returns an unsubscribe function.
 */
export const startShakeListener = (onShakeDetected, options = {}) => {
  if (!Accelerometer || Platform.OS === "web") {
    return () => {};
  }

  const preset =
    SHAKE_SENSITIVITY_PRESETS[options.sensitivity] ||
    SHAKE_SENSITIVITY_PRESETS.high;

  const tracker = createShakeTracker({
    ...preset,
    ...options,
  });

  let lastSampleEmit = 0;

  try {
    Accelerometer.setUpdateInterval(40);
    const subscription = Accelerometer.addListener((data) => {
      const now = Date.now();
      if (options.onSample && now - lastSampleEmit >= 250) {
        lastSampleEmit = now;
        const mag = Math.sqrt(
          (data.x || 0) ** 2 + (data.y || 0) ** 2 + (data.z || 0) ** 2
        );
        options.onSample(mag);
      }

      if (tracker.pushSample(data, now)) {
        onShakeDetected?.();
      }
    });

    return () => {
      subscription?.remove?.();
      tracker.reset();
    };
  } catch (error) {
    console.log("Shake detector unavailable:", error?.message);
    return () => {};
  }
};
