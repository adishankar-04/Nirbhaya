import { Platform } from "react-native";

let Battery = null;
try {
  Battery = require("expo-battery");
} catch (error) {
  Battery = null;
}

/**
 * Pure decision helper (unit-testable):
 * Returns true when battery is at or below `thresholdPercent`, device is NOT
 * charging, and a last-gasp alert has not already been fired in this session.
 */
export const shouldTriggerLowBatteryAlert = ({
  level,
  isCharging = false,
  thresholdPercent = 8,
  alreadyTriggered = false,
}) => {
  if (alreadyTriggered || isCharging) return false;
  if (typeof level !== "number" || !Number.isFinite(level) || level < 0) {
    return false;
  }
  const percent = level <= 1 ? Math.round(level * 100) : Math.round(level);
  return percent > 0 && percent <= thresholdPercent;
};

export const getBatteryStatusAsync = async () => {
  if (!Battery || Platform.OS === "web") {
    return { percent: null, isCharging: false, supported: false };
  }

  try {
    const [level, state] = await Promise.all([
      Battery.getBatteryLevelAsync(),
      Battery.getBatteryStateAsync(),
    ]);

    const percent =
      typeof level === "number" && level >= 0 ? Math.round(level * 100) : null;
    const isCharging =
      state === Battery.BatteryState?.CHARGING ||
      state === Battery.BatteryState?.FULL;

    return { percent, isCharging, supported: percent !== null };
  } catch (err) {
    return { percent: null, isCharging: false, supported: false };
  }
};

/**
 * Monitors battery level and triggers `onLowBattery(percent)` once if battery
 * drops to or below `thresholdPercent` while unplugged.
 */
export const startBatteryWatcher = ({
  thresholdPercent = 8,
  onBatteryUpdate,
  onLowBattery,
} = {}) => {
  if (!Battery || Platform.OS === "web") {
    return () => {};
  }

  let alreadyTriggered = false;
  let currentCharging = false;

  const evaluate = (level, isCharging) => {
    const percent =
      typeof level === "number" && level >= 0 ? Math.round(level * 100) : null;
    if (percent !== null) {
      onBatteryUpdate?.({ percent, isCharging });
    }
    if (
      shouldTriggerLowBatteryAlert({
        level,
        isCharging,
        thresholdPercent,
        alreadyTriggered,
      })
    ) {
      alreadyTriggered = true;
      onLowBattery?.(percent);
    } else if (isCharging || (percent !== null && percent > thresholdPercent + 5)) {
      alreadyTriggered = false;
    }
  };

  getBatteryStatusAsync().then(({ percent, isCharging }) => {
    currentCharging = isCharging;
    if (percent !== null) {
      evaluate(percent / 100, isCharging);
    }
  });

  const levelSub = Battery.addBatteryLevelListener?.(({ batteryLevel }) => {
    evaluate(batteryLevel, currentCharging);
  });

  const stateSub = Battery.addBatteryStateListener?.(({ batteryState }) => {
    currentCharging =
      batteryState === Battery.BatteryState?.CHARGING ||
      batteryState === Battery.BatteryState?.FULL;
  });

  return () => {
    levelSub?.remove?.();
    stateSub?.remove?.();
  };
};
